#!/usr/bin/env python3
"""Train, cross-validate and export Hanjul's sentence classifier.

Model: multi-label linear classifiers (one binary LogisticRegression per class)
over a FeatureUnion of
  - char_wb 1-3 gram TF-IDF (word-boundary-aware character n-grams)
  - word 1-2 gram TF-IDF (tokens of >=2 word characters)
Evaluated with 5-fold GroupKFold grouped by notice_id so no sentence from a notice
in training appears in its test fold. The exact fitted vectorizer + weights are
exported to repo/data/model.json and re-implemented in pure JavaScript
(repo/src/classifier.js); research/parity_fixtures.json holds the Python
probabilities that the Node parity test compares against.

Usage:
  python3 train_export.py            # CV + export model.json + fixtures
  python3 train_export.py --no-export
"""
import csv, json, os, re, sys
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
REPO = os.path.join(ROOT, "repo")
CSV_PATH = os.path.join(HERE, "annotations.csv")
RESULTS = os.path.join(HERE, "results")
MODEL_OUT = os.path.join(REPO, "data", "model.json")
FIXTURES_OUT = os.path.join(HERE, "parity_fixtures.json")

CLASSES = ["eligibility", "exclusion", "deadline", "document", "amount", "process"]
ALL_CLASSES = CLASSES + ["other"]

# Keyword baseline: a conventional single-keyword-list filter (multi-label OR).
BASELINE_KEYWORDS = {
    "eligibility": ["대상", "자격", "필요", "학점", "평점", "평균평점", "학년", "분위", "구간", "재학생", "복학", "신입생",
                    "편입", "휴학", "전공", "계열", "국적", "GPA", "credit", "enrolled", "eligible", "TOPIK", "TOEFL", "IELTS",
                    "must be", "at least", "or higher", "Eligib"],
    "exclusion": ["제외", "불가", "불가능", "취소", "박탈", "미선발", "탈락", "not eligible", "ineligible", "excluded",
                  "exclude", "disqualified", "not accepted", "not be accepted", "not reviewed", "loss of", "not awarded",
                  "denial", "revoked"],
    "deadline": ["기간", "까지", "마감", "신청기간", "접수", "제출기한", "deadline", "Deadline", "by ", "due "],
    "document": ["서류", "증명서", "동의서", "서약서", "신청서", "양식", "붙임", "첨부", "통지서", "self-intro", "document",
                 "transcript", "certificate", "form", "Appendix", "statement"],
    "amount": ["금액", "원", "등록금", "감면", "장학금액", "tuition", "KRW", "waiver", "stipend", "%"],
    "process": ["방법", "절차", "문의", "발표", "홈페이지", "로그인", "제출처", "연락처", "이메일", "심의", "추천",
                "process", "contact", "apply", "application", "submit", "email", "notification", "location", "Link"],
}


def keyword_predict(text):
    out = [c for c, kws in BASELINE_KEYWORDS.items() if any(k in text for k in kws)]
    return out if out else ["other"]


def load_data():
    rows = list(csv.DictReader(open(CSV_PATH, encoding="utf-8")))
    texts = [r["text"] for r in rows]
    groups = [r["notice_id"] for r in rows]
    y = np.zeros((len(rows), len(CLASSES)), dtype=int)
    for i, r in enumerate(rows):
        labs = r["labels"].split(";")
        for j, c in enumerate(CLASSES):
            y[i, j] = 1 if c in labs else 0
    return rows, texts, groups, y


def normalize_text(s: str) -> str:
    """Lowercase and collapse digit runs to '0' so numeric tables generalize across notices."""
    return re.sub(r"\d+", "0", s.lower())


def make_vectorizers(char_max=8000, word_max=5000):
    vc = TfidfVectorizer(analyzer="char_wb", ngram_range=(1, 4), min_df=2, max_features=char_max,
                         sublinear_tf=True, norm="l2", lowercase=False, preprocessor=normalize_text)
    vw = TfidfVectorizer(analyzer="word", ngram_range=(1, 2), min_df=2, max_features=word_max,
                         token_pattern=r"(?u)\b\w\w+\b", sublinear_tf=True, norm="l2", lowercase=False,
                         preprocessor=normalize_text)
    return vc, vw


def fit_union(texts, char_max=8000, word_max=5000):
    vc, vw = make_vectorizers(char_max, word_max)
    Xc = vc.fit_transform(texts)
    Xw = vw.fit_transform(texts)
    from scipy.sparse import hstack
    return vc, vw, hstack([Xc, Xw]).tocsr()


def transform_union(vc, vw, texts):
    from scipy.sparse import hstack
    return hstack([vc.transform(texts), vw.transform(texts)]).tocsr()


def train_classifiers(X, y, C=4.0):
    clfs = []
    for j, c in enumerate(CLASSES):
        clf = LogisticRegression(alpha=1.0 / C, max_iter=3000, solver="lbfgs", class_weight="balanced")
        clf.fit(X, y[:, j])
        clfs.append(clf)
    return clfs


def predict_proba_binary(clf, X):
    return clf.predict_proba(X)[:, 1]


def expand_labels(pred_sets):
    """multi-label prediction -> 7-class label sets (adds 'other' when empty)."""
    out = []
    for p in pred_sets:
        if p:
            out.append(set(p))
        else:
            out.append({"other"})
    return out


def prf(gold_sets, pred_sets):
    res = {}
    for c in ALL_CLASSES:
        tp = sum(1 for g, p in zip(gold_sets, pred_sets) if c in g and c in p)
        fp = sum(1 for g, p in zip(gold_sets, pred_sets) if c not in g and c in p)
        fn = sum(1 for g, p in zip(gold_sets, pred_sets) if c in g and c not in p)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
        res[c] = {"precision": round(prec, 4), "recall": round(rec, 4), "f1": round(f1, 4),
                  "support": tp + fn, "tp": tp, "fp": fp, "fn": fn}
    res["macro_f1"] = round(float(np.mean([res[c]["f1"] for c in ALL_CLASSES])), 4)
    res["content_macro_f1"] = round(float(np.mean([res[c]["f1"] for c in CLASSES])), 4)
    return res


def run_cv(rows, texts, groups, y, C=4.0, char_max=8000, word_max=5000, seed=0):
    gold = [set(r["labels"].split(";")) for r in rows]
    gkf = GroupKFold(n_splits=5)
    oof_preds = [None] * len(rows)
    fold_info = []
    for k, (tr, te) in enumerate(gkf.split(texts, y, groups)):
        tr_texts = [texts[i] for i in tr]
        te_texts = [texts[i] for i in te]
        vc, vw, Xtr = fit_union(tr_texts, char_max, word_max)
        Xte = transform_union(vc, vw, te_texts)
        clfs = train_classifiers(Xtr, y[tr], C=C)
        fold_preds = []
        for j, c in enumerate(CLASSES):
            prob = predict_proba_binary(clfs[j], Xte)
            fold_preds.append(prob >= 0.5)
        for i_local, idx in enumerate(te):
            labs = [CLASSES[j] for j in range(len(CLASSES)) if fold_preds[j][i_local]]
            oof_preds[idx] = labs
        fold_info.append({
            "fold": k,
            "test_notices": sorted(set(groups[i] for i in te)),
            "n_train": int(len(tr)), "n_test": int(len(te)),
            "char_features": len(vc.vocabulary_), "word_features": len(vw.vocabulary_),
            "macro_f1": prf([gold[i] for i in te], expand_labels([oof_preds[i] for i in te]))["macro_f1"],
        })
    cv_res = prf(gold, expand_labels(oof_preds))
    baseline_preds = [keyword_predict(t) for t in texts]
    base_res = prf(gold, baseline_preds)
    return {"model": "logreg char_wb(1-4)+word(1-2) tfidf", "C": C, "char_max": char_max, "word_max": word_max,
            "cv": cv_res, "folds": fold_info, "keyword_baseline": base_res,
            "n_sentences": len(rows), "n_notices": len(set(groups))}, oof_preds


def export_model(vc, vw, clfs):
    def pack_vec(v):
        vocab = v.vocabulary_
        # index-order arrays make the JS loader simple
        terms = [None] * len(vocab)
        for t, i in vocab.items():
            terms[i] = t
        return {
            "ngram_range": list(v.ngram_range),
            "analyzer": v.analyzer,
            "terms": terms,
            "idf": [round(float(x), 6) for x in v.idf_],
        }

    coef = {}
    intercept = {}
    for j, c in enumerate(CLASSES):
        w = clfs[j].coef_[0]
        coef[c] = [round(float(x), 6) for x in w]
        intercept[c] = round(float(clfs[j].intercept_[0]), 6)
    model = {
        "name": "hanjul-sentence-classifier",
        "version": "1.0.0",
        "trained_at": "2026-12-21",
        "classes": CLASSES,
        "threshold": 0.5,
        "preprocess": "lowercase; collapse digit runs to 0",
        "vectorizer": {"char": pack_vec(vc), "word": pack_vec(vw)},
        "clf": {"coef": coef, "intercept": intercept},
        "training": {"n_sentences": None, "n_notices": None, "labeler": "single annotator (cue guideline + sentence review)"},
    }
    return model


def python_proba(model, text):
    """Reference implementation reading the exported model dict (used for parity fixtures)."""
    def tfidf(vec, terms_split):
        counts = {}
        for t in terms_split:
            i = vec["_index"].get(t)
            if i is not None:
                counts[i] = counts.get(i, 0) + 1
        x = np.zeros(len(vec["terms"]), dtype=float)
        for i, c in counts.items():
            x[i] = (1.0 + np.log(c)) * vec["idf"][i]  # sublinear_tf
        n = np.linalg.norm(x)
        return x / n if n > 0 else x

    def char_wb_terms(text_low, ng):
        text_low = re.sub(r"\s\s+", " ", text_low)
        out = []
        lo, hi = ng
        for w in text_low.split():
            w = " " + w + " "
            wl = len(w)
            for n in range(lo, hi + 1):
                off = 0
                out.append(w[off:off + n])
                while off + n < wl:
                    off += 1
                    out.append(w[off:off + n])
                if off == 0:
                    break
        return out

    def word_terms(text_low, ng):
        tokens = re.findall(r"(?u)\b\w\w+\b", text_low)
        out = list(tokens)
        if ng[1] >= 2:
            for n in range(max(2, ng[0]), min(ng[1] + 1, len(tokens) + 1)):
                for i in range(len(tokens) - n + 1):
                    out.append(" ".join(tokens[i:i + n]))
        return out

    low = normalize_text(text)
    vc = model["vectorizer"]["char"]
    vw = model["vectorizer"]["word"]
    xc = tfidf(vc, char_wb_terms(low, vc["ngram_range"]))
    xw = tfidf(vw, word_terms(low, vw["ngram_range"]))
    x = np.concatenate([xc, xw])
    probs = {}
    for c in model["classes"]:
        z = float(np.dot(np.array(model["clf"]["coef"][c]), x) + model["clf"]["intercept"][c])
        probs[c] = float(1.0 / (1.0 + np.exp(-z)))
    return probs


def main():
    do_export = "--no-export" not in sys.argv
    rows, texts, groups, y = load_data()
    os.makedirs(RESULTS, exist_ok=True)
    report, oof = run_cv(rows, texts, groups, y, C=4.0, char_max=8000, word_max=5000)
    print(json.dumps({"cv": report["cv"], "keyword_baseline_macro_f1": report["keyword_baseline"]["macro_f1"]}, ensure_ascii=False, indent=1))
    json.dump(report, open(os.path.join(RESULTS, "classifier_cv.json"), "w"), ensure_ascii=False, indent=2)

    # per-sentence out-of-fold predictions for error analysis
    with open(os.path.join(RESULTS, "oof_predictions.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["notice_id", "sent_id", "text", "gold", "predicted"])
        for r, p in zip(rows, oof):
            w.writerow([r["notice_id"], r["sent_id"], r["text"], r["labels"], ";".join(p) if p else "other"])

    if do_export:
        vc, vw, X = fit_union(texts, 8000, 5000)
        clfs = train_classifiers(X, y, C=4.0)
        model = export_model(vc, vw, clfs)
        model["training"]["n_sentences"] = len(rows)
        model["training"]["n_notices"] = len(set(groups))
        # index map for the reference proba implementation
        model_for_py = json.loads(json.dumps(model))
        model_for_py["vectorizer"]["char"]["_index"] = {t: i for i, t in enumerate(model["vectorizer"]["char"]["terms"])}
        model_for_py["vectorizer"]["word"]["_index"] = {t: i for i, t in enumerate(model["vectorizer"]["word"]["terms"])}
        json.dump(model, open(MODEL_OUT, "w"), ensure_ascii=False)
        print("wrote", MODEL_OUT, os.path.getsize(MODEL_OUT), "bytes;",
              len(model["vectorizer"]["char"]["terms"]), "char terms,", len(model["vectorizer"]["word"]["terms"]), "word terms")

        # parity fixtures: 16 sentences spread over notices + edge cases
        idxs = [0, 3, 15, 25, 40, 60, 85, 100, 140, 180, 220, 260, 300, 340, 380, 410]
        fixtures = []
        for i in idxs:
            if i < len(texts):
                fixtures.append({"text": texts[i], "probs": {c: round(v, 8) for c, v in python_proba(model_for_py, texts[i]).items()}})
        for extra in ["짧음", "", "GPA 3.7 or higher", "2027. 1. 8.(금) 14:00까지"]:
            fixtures.append({"text": extra, "probs": {c: round(v, 8) for c, v in python_proba(model_for_py, extra).items()}})
        json.dump({"model_version": model["version"], "fixtures": fixtures}, open(FIXTURES_OUT, "w"), ensure_ascii=False, indent=1)
        print("wrote", FIXTURES_OUT, len(fixtures), "fixtures")


if __name__ == "__main__":
    main()
