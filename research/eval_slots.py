#!/usr/bin/env python3
"""Slot extraction evaluation: production JS extractor (repo/src/extract.js) vs the
gold slots stored in research/annotations.csv.

For each sentence and each field we compare the set of extracted values with the gold
set and report micro precision / recall / F1. Fields: date, gpa, gpa_min, credits,
percentile, income_max, income_band, income_range, age_max, birth_from, year_range,
year_max, phone, doc.
"""
import csv, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
NODE = os.environ.get("NODE_BIN", "node")
ANNOT = os.path.join(HERE, "annotations.csv")
RESULTS = os.path.join(HERE, "results")

FIELDS = ["date", "gpa", "gpa_min", "credits", "percentile", "income_max", "income_band",
          "income_range", "age_max", "birth_from", "year_range", "year_max", "phone", "doc"]


def parse_gold(slots_str):
    out = {f: set() for f in FIELDS}
    if not slots_str:
        return out
    for part in slots_str.split(";"):
        if ":" not in part:
            continue
        k, v = part.split(":", 1)
        if k in out:
            out[k].add(v)
    return out


def parse_js(s):
    out = {f: set() for f in FIELDS}
    out["date"] = {d["iso"] for d in s.get("dates", [])}
    out["gpa"] = {f'{float(g["min"]):.1f}/{g["scale"]}' for g in s.get("gpaScales", [])}
    out["gpa_min"] = {f'{float(x):.1f}' for x in s.get("gpaMins", [])}
    out["credits"] = {str(x) for x in s.get("credits", [])}
    out["percentile"] = {str(x) for x in s.get("percentiles", [])}
    out["income_max"] = {str(x) for x in s.get("incomeMax", [])}
    out["income_band"] = set(s.get("incomeBands", []))
    out["income_range"] = {f'{r["from"]}~{r["to"]}' for r in s.get("incomeRanges", [])}
    out["age_max"] = {str(x) for x in s.get("ageMax", [])}
    out["birth_from"] = set(s.get("birthFrom", []))
    out["year_range"] = {f'{r["min"]}-{r["max"]}' for r in s.get("yearRanges", [])}
    out["year_max"] = {str(x) for x in s.get("yearMax", [])}
    out["phone"] = set(s.get("phones", []))
    out["doc"] = set(s.get("docs", []))
    return out


def main():
    rows = list(csv.DictReader(open(ANNOT, encoding="utf-8")))
    texts = [r["text"] for r in rows]
    os.makedirs(RESULTS, exist_ok=True)
    tmp_in = os.path.join(RESULTS, "_slot_texts.json")
    tmp_out = os.path.join(RESULTS, "_slot_js.json")
    json.dump(texts, open(tmp_in, "w"), ensure_ascii=False)
    subprocess.run([NODE, os.path.join(HERE, "extract_dump.mjs"), tmp_in, tmp_out], check=True)
    js = json.load(open(tmp_out, encoding="utf-8"))

    stats = {f: {"tp": 0, "fp": 0, "fn": 0} for f in FIELDS}
    total_sent = 0
    for r, s in zip(rows, js):
        gold = parse_gold(r["slots"])
        pred = parse_js(s)
        for f in FIELDS:
            tp = len(gold[f] & pred[f])
            fp = len(pred[f] - gold[f])
            fn = len(gold[f] - pred[f])
            stats[f]["tp"] += tp; stats[f]["fp"] += fp; stats[f]["fn"] += fn
        total_sent += 1

    out = {"sentences": total_sent, "fields": {}}
    for f in FIELDS:
        st = stats[f]
        p = st["tp"] / (st["tp"] + st["fp"]) if st["tp"] + st["fp"] else 1.0
        rc = st["tp"] / (st["tp"] + st["fn"]) if st["tp"] + st["fn"] else 1.0
        f1 = 2 * p * rc / (p + rc) if p + rc else 0.0
        out["fields"][f] = {"precision": round(p, 4), "recall": round(rc, 4), "f1": round(f1, 4),
                            "gold": st["tp"] + st["fn"], "pred": st["tp"] + st["fp"], **st}
    tp = sum(v["tp"] for v in stats.values()); fp = sum(v["fp"] for v in stats.values()); fn = sum(v["fn"] for v in stats.values())
    out["micro"] = {"precision": round(tp / (tp + fp), 4) if tp + fp else 1.0,
                    "recall": round(tp / (tp + fn), 4) if tp + fn else 1.0,
                    "f1": round(2 * tp / (2 * tp + fp + fn), 4) if (2 * tp + fp + fn) else 0.0, "tp": tp, "fp": fp, "fn": fn}
    json.dump(out, open(os.path.join(RESULTS, "slots_eval.json"), "w"), indent=2, ensure_ascii=False)
    for k, v in out["fields"].items():
        print(f"{k:12s} P={v['precision']:.3f} R={v['recall']:.3f} F1={v['f1']:.3f} (gold {v['gold']}, pred {v['pred']})")
    print("micro", out["micro"])


if __name__ == "__main__":
    main()
