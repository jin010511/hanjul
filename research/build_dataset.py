#!/usr/bin/env python3
"""Build the sentence-level annotation CSV for Hanjul from the collected notices.

The dataset is built from real, publicly posted 2027-1 scholarship notices saved
under research/notices/*.txt (see research/sources.json for URLs and collection date).

Segmentation is a deterministic line + sentence splitter that protects dates and
decimals. Labels are multi-label over seven classes:

    eligibility / exclusion / deadline / document / amount / process / other

Labels were drafted with the cue rules in this file (the single annotator's written
labelling guideline) and then reviewed sentence-by-sentence; the reviewed overrides
live in research/label_overrides.json and are applied after the cue pass.

Output: research/annotations.csv with columns
    notice_id, sent_id, text, labels, slots, quote_sha256
"""
import csv, hashlib, json, os, re, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
NOTICE_DIR = os.path.join(HERE, "notices")
OUT_CSV = os.path.join(HERE, "annotations.csv")
OVERRIDES = os.path.join(HERE, "label_overrides.json")

CLASSES = ["eligibility", "exclusion", "deadline", "document", "amount", "process", "other"]


def normalize_ws(s: str) -> str:
    s = unicodedata.normalize("NFC", s)
    return re.sub(r"\s+", " ", s).strip()


def quote_sha256(s: str) -> str:
    return hashlib.sha256(normalize_ws(s).encode("utf-8")).hexdigest()


MARKER_RE = re.compile(r"^(?:\d{1,2}\.|[가-하]\.|\d{1,2}\)|[①-⑳]|[-–•])$")


def segment_text(text: str):
    """Split notice text into sentence-like units, keeping dates/decimals intact.

    A line that is only a list marker ("1.", "가.", "①") is prepended to the next
    line so the marker and its sentence stay one unit.
    """
    out = []
    pending = ""
    for raw in text.split("\n"):
        line = raw.strip()
        if not line:
            continue
        if MARKER_RE.match(line):
            protected = line[:-1] + "\u0002" if line.endswith(".") else line
            pending = (pending + " " + protected).strip()
            continue
        if pending:
            line = pending + " " + line
            pending = ""
        line = re.sub(r"^(\d{1,2}|[가-하])\.\s", lambda m: m.group(1) + "\u0002 ", line)
        prot = re.sub(r"\d{2,4}\.\s?\d{1,2}\.\s?\d{1,2}\.?", lambda m: m.group(0).replace(".", "\u0001"), line)
        prot = re.sub(r"\d+\.\d+", lambda m: m.group(0).replace(".", "\u0001"), prot)
        parts = re.split(r"(?<=[.!?])\s+(?=[^\d\s])", prot)
        for p in parts:
            p = p.replace("\u0001", ".").replace("\u0002", ".").strip()
            if len(p) >= 2:
                out.append(p)
    return out


# ---------------------------------------------------------------------------
# Labelling guideline (cue rules). Order does not matter: multi-label.
# ---------------------------------------------------------------------------

DATE_RE = r"(?:\d{2,4}\.\s?\d{1,2}\.\s?\d{1,2}\.?|\d{1,2}\.\s?\d{1,2}\.\s?\d{1,2}\.?|\d{4}년\s?\d{1,2}월\s?\d{1,2}일|\d{1,2}월\s?\d{1,2}일(?:\([^)]*\))?|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4})"
DEADLINE_KW = re.compile(r"(신청\s*기간|신청기간|접수\s*일정|접수일정|접수\s*기한|제출\s*기간|제출기간|서류\s*제출|마감|까지|Application\s+Deadline|Deadline|Application\s+Period|due\s+by|by\s+[A-Z][a-z]+\s+\d)")
DEADLINE_KW_EN = re.compile(r"(Application\s+Deadline|Deadline|Application\s+Period|by\s+2:00\s*PM|by\s+January|by\s+December|by\s+[A-Z][a-z]+\s+\d{1,2},\s*\d{4})")

ELIG_PATTERNS = [
    r"대상\s*자", r"신청\s*대상", r"신청대상", r"지원\s*대상", r"신청\s*자격", r"지원\s*자격", r"자격\s*요건", r"지급\s*대상",
    r"지원\s*요건", r"선발\s*대상", r"요건을 모두 충족", r"아래 요건", r"학부 재학생", r"재학생 및 복학", r"재학 예정",
    r"\d+\s*~\s*\d+\s*학년", r"(?<!도)\d+학년(?!도)\s*(?:이하|까지)?", r"수혜\s*가능", r"신청\s*가능", r"지원\s*가능", r"(\d+)학년도에 휴학", r"휴학\s*계획이 없는", r"학적\s*상태",
    r"\d+\s*학점\s*(?:이상|이수)", r"학점\s*이상\s*이수", r"평점", r"평균평점", r"평량평균", r"GPA", r"백분위",
    r"\d+\s*분위\s*(?:이하)?", r"[가-힣]\s*구간", r"소득\s*구간", r"소득분위", r"소득분위.*이하",
    r"만\s*\d+\s*세(?:\s*미만)?", r"\d{4}년\s*\d{1,2}월\s*\d{1,2}일\s*이후\s*출생", r"출생자",
    r"이공계", r"이과대학", r"공과대학", r"자연과학대학", r"전공", r"계열", r"국적", r"국적의", r"대한민국 국적", r"전체 학기 평균",
    r"신입생", r"편입생", r"재입학생", r"복학예정자", r"복학생", r"휴학생", r"교환학생", r"초과학기", r"졸업예정자",
    r"TOPIK", r"TOEFL", r"IELTS", r"TEPS", r"학점등록생",
    r"Eligib", r"Eligible Applicants", r"Minimum GPA", r"GPA of", r"GPA\s+\d", r"credits?\s+or\s+more",
    r"at least\s+\d+\s+credits", r"complete\s+\d+\s+credits", r"completed at least", r"currently enrolled",
    r"must be enrolled", r"Must be enrolled", r"must hold", r"International students", r"enrolled undergraduate",
    r"enrolled for the", r"degree program", r"most recent regular semester", r"most recent semester",
    r"maintain a GPA", r"GPA of the previous semester", r"GPA of Previous Semester", r"TOPIK Level", r"TOPIK score",
    r"Renewal criteria", r"renewal criteria", r"students in extended semesters", r"nationality", r"English Track",
    r"Korean Track", r"academic year", r"Year 1 to Year 4", r"recipient per country", r"all conditions must be met",
    r"All conditions must be met", r"Eligible Applicants",
]

EXCL_PATTERNS = [
    r"제외", r"제외함", r"제외됨", r"불가", r"불가능", r"신청\s*불가", r"지급이 불가", r"취소", r"박탈", r"미선발", r"선발되지",
    r"지원이\s*불가", r"수혜\s*불가", r"수혜할 수 없", r"초과자", r"환수", r"반환", r"불참", r"탈락",
    r"되지\s*않", r"아닌 경우", r"해당하지 않", r"인정되지 않", r"지원할 수 없", r"받을 수 없", r"신청할 수 없",
    r"not eligible", r"ineligible", r"excluded", r"excludes", r"exclude", r"disqualified", r"not accepted",
    r"NOT be accepted", r"NOT be reviewed", r"not be reviewed", r"not awarded", r"may not be awarded",
    r"cannot", r"denial", r"revoked", r"Loss of scholarship", r"loss of scholarship", r"refunded", r"NOT PERMITTED",
    r"NOT be permitted", r"not permitted", r"no separate", r"excess", r"overqualif",
]

DOC_PATTERNS = [
    r"제출\s*서류", r"제출서류", r"증명서", r"동의서", r"서약서", r"자기소개서", r"학업계획서", r"추천서", r"신청\s*서", r"신청서",
    r"양식", r"붙임", r"서식", r"통지서", r"등본", r"과세증명서", r"확인서", r"성적표", r"발급", r"원본\s*서류", r"원본서류",
    r"가구원\s*정보\s*제공\s*동의", r"가구원\s*동의", r"가구원동의", r"서류\s*제출", r"서류제출", r"서류는",
    r"Required Documents", r"Certificate", r"Transcript", r"Consent Form", r"Application Form", r"Personal Statement",
    r"TOPIK Score Report", r"documents?", r"Guideline", r"Supporting documents", r"Appendix", r"Appendices",
    r"Academic Transcript", r"application form", r"handwritten signature", r"originals", r"double-sided",
    r"Required Documents", r"Financial Aid Guideline", r"Self[- ]nomination", r"appeal petition",
    r"서류\s*제출\s*대상", r"미제출", r"첨부파일", r"첨부문서", r"첨부\s*문서",
]

AMOUNT_PATTERNS = [
    r"장학금액", r"지원\s*금액", r"지급\s*금액", r"학기당", r"연간\s*\d", r"등록금\s*전액", r"등록금전액",
    r"전액\s*감면", r"감면", r"장학금\s*종류", r"학업장려금", r"지원\s*내용", r"장학\s*혜택", r"장학금\s*혜택",
    r"\d[\d,]*\s*원", r"\d+\s*만\s*원", r"KRW\s*[\d,]+", r"tuition waiver", r"Full tuition", r"tuition fee waiver",
    r"%\s*of tuition", r"\d+%\s*tuition", r"Scholarship Benefits", r"Benefits", r"stipend", r"학업지원비",
    r"지급범위", r"최대\s*\d+학기\s*지원", r"등록금\s*범위", r"학기당\s*\d",
]

PROC_PATTERNS = [
    r"신청\s*방법", r"신청방법", r"신청\s*절차", r"절차", r"방법\s*:", r"로그인", r"홈페이지", r"누리집", r"접속", r"방문",
    r"등기우편", r"제출처", r"운영\s*시간", r"문의", r"연락처", r"이메일", r"콜센터", r"콜센타", r"상담", r"발표",
    r"통보", r"결과", r"선발\s*방식", r"선발\s*절차", r"심의", r"추천", r"지급\s*절차", r"지급절차", r"지급\s*방식",
    r"우선순위", r"순위", r"대상자\s*확정", r"수여식", r"추진\s*일정", r"신청\s*화면", r"학적구분", r"학적\s*구분",
    r"Application Link", r"Selection Process", r"deliberation", r"notification", r"notified", r"Contact", r"Email",
    r"Office Hours", r"Location", r"Submission Location", r"submit via", r"In-person", r"In person", r"review process",
    r"application process", r"download the application", r"website", r"portal", r"Tie-breaking", r"priority",
    r"award ceremony", r"Submitted by email", r"Documents submitted", r"Google Form", r"Scholarship Selection Committee",
    r"Selection Standards", r"personal information", r"Application$", r"Application:", r"신청\s*전\s*준비사항",
    r"준비사항", r"확인\s*후", r"선발\s*인원", r"선정\s*범위", r"모집\s*인원", r"Number of Recipients", r"Number of Awards",
    r"Scope:", r"Successful candidates", r"Results", r"results", r"면접", r"서류\s*심사",
]


def match_any(patterns, text):
    return any(re.search(p, text) for p in patterns)


def label_sentence(text: str):
    labels = []
    if match_any(ELIG_PATTERNS, text):
        labels.append("eligibility")
    if match_any(EXCL_PATTERNS, text):
        labels.append("exclusion")
    if (DEADLINE_KW.search(text) and re.search(DATE_RE, text)) or DEADLINE_KW_EN.search(text) or (
        re.search(r"(신청\s*기간|신청기간|접수\s*일정|접수일정|제출\s*기간|제출기간|서류\s*제출|마감|기한|Deadline|Application\s+Period)", text)
    ) or (re.search(r"까지", text) and re.search(DATE_RE, text)) or re.search(r"^~?\s*12월\s*\d+일", text):
        labels.append("deadline")
    if match_any(DOC_PATTERNS, text):
        labels.append("document")
    if match_any(AMOUNT_PATTERNS, text):
        labels.append("amount")
    if match_any(PROC_PATTERNS, text):
        labels.append("process")
    if not labels:
        labels.append("other")
    return labels


# ---------------------------------------------------------------------------
# Slot extraction (simple, research-side). The production extractor lives in
# repo/src/extract.js; eval_slots.py compares it against these gold slots.
# ---------------------------------------------------------------------------
MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"
DOC_NAMES = [
    "재학증명서", "성적증명서", "전체학기 성적증명서", "학자금지원구간(소득분위) 확인서", "학자금 지원구간 통지서",
    "가족관계증명서", "주민등록등본", "지방세 세목별 과세(납세)증명서", "지방세 세목별 과세증명서",
    "건강, 장기요양보험료 납입 확인서", "장학금 수혜 확인서", "KC미래장학재단 양식", "추천서", "자기소개서",
    "학업계획서", "개인정보 동의서", "서약서", "장학금 신청지원서", "장학금 신청서", "개인정보 수집·이용·제공·조회 동의서",
    "TOPIK 성적표", "가구원 정보제공 동의", "가구원 동의", "재적증명서", "지도교수 추천서", "건강, 장기요양보험료 납입 확인서",
    "Scholarship Application Form", "Personal Statement", "Certificate of Enrollment", "Certificate of student registration",
    "Official Academic Transcript", "TOPIK Score Report", "Consent Form", "Scholarship Guideline", "Financial Aid Guideline",
]


def extract_slots(text: str):
    slots = []
    def add(k, v):
        if v and f"{k}:{v}" not in slots:
            slots.append(f"{k}:{v}")
    # dates (normalized to YYYY-MM-DD where possible)
    for m in re.finditer(r"(\d{2,4})\.\s?(\d{1,2})\.\s?(\d{1,2})\.?", text):
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if y < 100: y += 2000
        if 1 <= mo <= 12 and 1 <= d <= 31:
            add("date", f"{y:04d}-{mo:02d}-{d:02d}")
    for m in re.finditer(r"(\d{4})년\s?(\d{1,2})월\s?(\d{1,2})일", text):
        add("date", f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}")
    for m in re.finditer(r"(%s)\s+(\d{1,2}),?\s+(\d{4})" % MONTHS, text):
        mo = ["January","February","March","April","May","June","July","August","September","October","November","December"].index(m.group(1)) + 1
        add("date", f"{int(m.group(3)):04d}-{mo:02d}-{int(m.group(2)):02d}")
    for m in re.finditer(r"(\d{1,2})\.\s?(\d{1,2})\.\s?(?=[(（]?[월화수목금토일])", text):
        mo, d = int(m.group(1)), int(m.group(2))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            add("date", f"{(2026 if mo >= 9 else 2027):04d}-{mo:02d}-{d:02d}")
    for m in re.finditer(r"(\d{1,2})월\s?(\d{1,2})일", text):
        if m.start() >= 2 and text[max(0, m.start()-2):m.start()].strip().endswith("년"):
            continue
        mo, d = int(m.group(1)), int(m.group(2))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            add("date", f"{(2026 if mo >= 9 else 2027):04d}-{mo:02d}-{d:02d}")
    # GPA on explicit scales
    for m in re.finditer(r"(\d\.\d{1,2})\s*/\s*(4\.[35])", text):
        add("gpa", f"{m.group(1)}/{m.group(2)}")
    # GPA verbal thresholds
    for m in re.finditer(r"(?:평점|평균평점|평량평균|GPA)[^0-9]{0,12}(\d\.\d{1,2})\s*(?:이상|or higher|이상)", text):
        add("gpa_min", m.group(1))
    for m in re.finditer(r"(?:GPA|평점)\s*(?:of\s*)?(\d\.\d{1,2})\s*or\s*higher", text):
        add("gpa_min", m.group(1))
    for m in re.finditer(r"(\d\.\d{1,2})\s*(?:이상|or higher)", text):
        if re.search(r"(평점|평균평점|평량평균|GPA|grade)", text) and "gpa_min:" + m.group(1) not in slots:
            add("gpa_min", m.group(1))
    # credits
    for m in re.finditer(r"(\d+)\s*학점\s*이상", text):
        add("credits", m.group(1))
    for m in re.finditer(r"(?:at least|minimum of)\s+(\d+)\s+credits", text):
        add("credits", m.group(1))
    for m in re.finditer(r"(?:complete|completed)\s+(\d+)\s+credits", text):
        add("credits", m.group(1))
    # percentile score
    for m in re.finditer(r"(?:백분위(?:\s*성적)?|성적)\s*(\d+)\s*점\s*이상", text):
        add("percentile", m.group(1))
    # income bracket
    for m in re.finditer(r"(\d+)\s*(?:분위|구간)\s*(?:이하|까지)", text):
        add("income_max", m.group(1))
    for m in re.finditer(r"['‘’\"]?([가나다라마])['‘’\"]?\s*~\s*['‘’\"]?([가나다라마])['‘’\"]?\s*구간", text):
        add("income_range", f"{m.group(1)}~{m.group(2)}")
    for m in re.finditer(r"['‘’\"]?([가나다라마])['‘’\"]?\s*구간", text):
        if any(f"income_range:{m.group(1)}~" in s or f"~{m.group(1)}" in s for s in slots if s.startswith("income_range:")):
            continue
        add("income_band", m.group(1))
    # age / birth
    for m in re.finditer(r"만\s*(\d+)\s*세\s*미만", text):
        add("age_max", m.group(1))
    for m in re.finditer(r"(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*이후\s*출생", text):
        add("birth_from", f"{int(m.group(1)):04d}-{int(m.group(2)):02d}-{int(m.group(3)):02d}")
    # year
    for m in re.finditer(r"(\d)\s*~\s*(\d)\s*학년", text):
        add("year_range", f"{m.group(1)}-{m.group(2)}")
    for m in re.finditer(r"(\d)학년\s*이하", text):
        add("year_max", m.group(1))
    for m in re.finditer(r"(\d)학년\s*까지", text):
        add("year_max", m.group(1))
    for m in re.finditer(r"Year\s+(\d)\s+to\s+Year\s+(\d)", text, re.I):
        add("year_range", f"{m.group(1)}-{m.group(2)}")
    # amount
    for m in re.finditer(r"(\d[\d,]*)\s*원", text):
        add("amount_krw", m.group(1).replace(",", ""))
    for m in re.finditer(r"(\d+)\s*만\s*원", text):
        add("amount_manwon", m.group(1))
    # phone
    for m in re.finditer(r"(?<!\d)(1[5-8]\d{2}-\d{4}|0\d{1,2}-\d{3,4}-\d{4})(?!\d)", text):
        add("phone", m.group(1))
    # documents: keep maximal matches (longer name wins when it contains a shorter one)
    matched = [d for d in DOC_NAMES if d in text]
    docs = [d for d in matched if not any(o != d and d in o and len(o) > len(d) for o in matched)]
    if re.search(r"가구원.*동의|가구원\s*정보제공\s*동의|가구원\s*동의", text) and not any("가구원" in d for d in docs):
        docs.append("가구원 동의")
    for d in docs:
        add("doc", d)
    return slots


def main():
    overrides = {}
    if os.path.exists(OVERRIDES):
        overrides = json.load(open(OVERRIDES, encoding="utf-8"))
    rows = []
    for fn in sorted(os.listdir(NOTICE_DIR)):
        if not fn.endswith(".txt"):
            continue
        notice_id = fn[:-4]
        text = open(os.path.join(NOTICE_DIR, fn), encoding="utf-8").read().strip()
        sents = segment_text(text)
        for i, s in enumerate(sents, 1):
            key = f"{notice_id}#{i}"
            labels = overrides.get(key, {}).get("labels") or label_sentence(s)
            slots = extract_slots(s)
            rows.append({
                "notice_id": notice_id,
                "sent_id": i,
                "text": s,
                "labels": ";".join(labels),
                "slots": ";".join(slots),
                "quote_sha256": quote_sha256(s),
            })
    with open(OUT_CSV, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["notice_id", "sent_id", "text", "labels", "slots", "quote_sha256"])
        w.writeheader()
        w.writerows(rows)
    # summary
    from collections import Counter
    cls = Counter(); nid = Counter(); nslot = 0
    for r in rows:
        nid[r["notice_id"]] += 1
        for l in r["labels"].split(";"):
            cls[l] += 1
        if r["slots"]:
            nslot += 1
    print(f"sentences: {len(rows)}  with slots: {nslot}")
    for k, v in nid.items():
        print(f"  {k}: {v}")
    print("class counts:", dict(cls))
    print("rows with other-only:", sum(1 for r in rows if r["labels"] == "other"))


if __name__ == "__main__":
    main()
