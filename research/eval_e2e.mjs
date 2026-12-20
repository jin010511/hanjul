// End-to-end evaluation: runs the real browser modules in Node over (notice × profile) pairs
// and compares verdicts with manually adjudicated gold labels in e2e_gold.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, '..');
const { SentenceClassifier } = await import(path.join(REPO, 'src/classifier.js'));
const { buildSegments } = await import(path.join(REPO, 'src/segment.js'));
const { buildRules } = await import(path.join(REPO, 'src/predicate.js'));
const { runChallenger } = await import(path.join(REPO, 'src/challenger.js'));
const { evaluateRules, decide, expiryInfo } = await import(path.join(REPO, 'src/engine.js'));

const model = JSON.parse(fs.readFileSync(path.join(REPO, 'data/model.json'), 'utf8'));
const notices = JSON.parse(fs.readFileSync(path.join(REPO, 'data/notices.json'), 'utf8'));
const profiles = JSON.parse(fs.readFileSync(path.join(REPO, 'data/profiles.json'), 'utf8')).presets;
const gold = JSON.parse(fs.readFileSync(path.join(HERE, 'e2e_gold.json'), 'utf8'));
const clf = new SentenceClassifier(model);
const now = new Date('2026-12-21T02:10:00+09:00');

const out = [];
for (const notice of notices) {
  const segs = buildSegments(notice.text);
  const base = buildRules(segs, clf);
  runChallenger(base.rules, base.classified);
  for (const p of profiles) {
    const evaluated = evaluateRules(base.rules, p.profile);
    const decided = decide(evaluated, base.rules, p.profile);
    const g = gold.find((x) => x.notice_id === notice.id && x.profile_id === p.id) || {};
    out.push({
      notice_id: notice.id, profile_id: p.id,
      verdict: decided.verdict, count: decided.count,
      checks: evaluated.filter((e) => e.status === 'CHECK').map((e) => e.rule.id),
      fails: evaluated.filter((e) => e.status === 'FAIL').map((e) => ({ id: e.rule.id, summary: e.rule.summary, calc: e.calcs[0] })),
      gold: g.gold || 'UNLABELLED', gold_note: g.note || '',
    });
  }
}

if (process.argv.includes('--table')) {
  for (const r of out) console.log(`${r.notice_id.padEnd(24)} ${r.profile_id.padEnd(13)} ${r.verdict.padEnd(15)} n=${r.count} | gold=${r.gold} ${r.gold_note ? '| ' + r.gold_note : ''} | fails=${r.fails.map((f) => f.id).join(',')} checks=${r.checks.join(',')}`);
}

const labelled = out.filter((r) => r.gold !== 'UNLABELLED');
const agree = labelled.filter((r) => r.verdict === r.gold);
const falseGreen = out.filter((r) => r.verdict === 'MEETS' && (r.gold === 'CHECK' || r.gold === 'DOES_NOT_MEET'));
const falseFail = out.filter((r) => r.verdict === 'DOES_NOT_MEET' && r.gold === 'MEETS');
const counts = out.reduce((a, r) => { a[r.verdict] = (a[r.verdict] || 0) + 1; return a; }, {});
const summary = {
  total_pairs: out.length,
  labelled_pairs: labelled.length,
  agree: agree.length,
  agreement: labelled.length ? +(agree.length / labelled.length).toFixed(4) : null,
  verdict_distribution: counts,
  false_green: falseGreen.length,
  false_green_cases: falseGreen.map((r) => `${r.notice_id}×${r.profile_id}`),
  false_negative_meets: falseFail.length,
  mismatches: labelled.filter((r) => r.verdict !== r.gold).map((r) => ({ pair: `${r.notice_id}×${r.profile_id}`, predicted: r.verdict, gold: r.gold, note: r.gold_note })),
  cases: out,
};
fs.writeFileSync(path.join(HERE, 'results', 'e2e_results.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, cases: undefined, mismatches: summary.mismatches.slice(0, 20) }, null, 2));
