// Pure-JS inference for the sentence classifier trained in research/train_export.py.
// Mirrors scikit-learn's TfidfVectorizer(analyzer='char_wb' | 'word', sublinear_tf=True)
// + binary LogisticRegression (sigmoid). No dependencies, no network beyond loading
// the bundled data/model.json.

export const CLASS_KEYS = ['eligibility', 'exclusion', 'deadline', 'document', 'amount', 'process'];

export function normalizeForModel(text) {
  return String(text).toLowerCase().replace(/\d+/g, '0');
}

function charWbNgrams(text, [lo, hi]) {
  const norm = text.replace(/\s\s+/g, ' ');
  const out = [];
  for (const raw of norm.split(/\s+/)) {
    if (!raw) continue;
    const w = ' ' + raw + ' ';
    const wl = w.length;
    for (let n = lo; n <= hi; n++) {
      let offset = 0;
      out.push(w.slice(offset, offset + n));
      while (offset + n < wl) {
        offset += 1;
        out.push(w.slice(offset, offset + n));
      }
      if (offset === 0) break;
    }
  }
  return out;
}

function wordNgrams(text, [lo, hi]) {
  const tokens = (text.match(/[\p{L}\p{N}_]+/gu) || []).filter((t) => t.length >= 2);
  const out = tokens.slice();
  if (hi >= 2) {
    const minN = Math.max(2, lo);
    for (let n = minN; n <= Math.min(hi, tokens.length); n++) {
      for (let i = 0; i <= tokens.length - n; i++) out.push(tokens.slice(i, i + n).join(' '));
    }
  }
  return out;
}

function makeVec(v) {
  const index = new Map();
  v.terms.forEach((t, i) => index.set(t, i));
  return { terms: v.terms, idf: v.idf, range: v.ngram_range, index };
}

function tfidf(vec, tokens) {
  const counts = new Map();
  for (const t of tokens) {
    const i = vec.index.get(t);
    if (i !== undefined) counts.set(i, (counts.get(i) || 0) + 1);
  }
  const x = new Float64Array(vec.terms.length);
  let sq = 0;
  for (const [i, c] of counts) {
    const w = (1 + Math.log(c)) * vec.idf[i]; // sublinear_tf=True
    x[i] = w;
    sq += w * w;
  }
  if (sq > 0) {
    const n = Math.sqrt(sq);
    for (const i of counts.keys()) x[i] /= n;
  }
  return x;
}

export class SentenceClassifier {
  constructor(model) {
    this.model = model;
    this.threshold = model.threshold ?? 0.5;
    this.classes = model.classes;
    this.charVec = makeVec(model.vectorizer.char);
    this.wordVec = makeVec(model.vectorizer.word);
    this.coef = {};
    for (const c of this.classes) this.coef[c] = Float64Array.from(model.clf.coef[c]);
    this.intercept = model.clf.intercept;
  }

  /** Returns probabilities for each content class (sigmoid of linear score). */
  predictProbs(text) {
    const norm = normalizeForModel(text);
    const xc = tfidf(this.charVec, charWbNgrams(norm, this.charVec.range));
    const xw = tfidf(this.wordVec, wordNgrams(norm, this.wordVec.range));
    const probs = {};
    for (const c of this.classes) {
      const w = this.coef[c];
      let z = this.intercept[c];
      for (let i = 0; i < xc.length; i++) if (xc[i]) z += w[i] * xc[i];
      const off = xc.length;
      for (let j = 0; j < xw.length; j++) if (xw[j]) z += w[off + j] * xw[j];
      probs[c] = 1 / (1 + Math.exp(-z));
    }
    return probs;
  }

  /** Multi-label classification at the model threshold. Empty -> ["other"]. */
  classify(text) {
    const probs = this.predictProbs(text);
    const labels = this.classes.filter((c) => probs[c] >= this.threshold);
    let top = 'other';
    let topProb = 0;
    for (const c of this.classes) {
      if (probs[c] > topProb) { topProb = probs[c]; top = c; }
    }
    return { probs, labels: labels.length ? labels : ['other'], top, topProb };
  }
}

export async function loadModel(url = './data/model.json') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`model.json ${res.status}`);
  return new SentenceClassifier(await res.json());
}
