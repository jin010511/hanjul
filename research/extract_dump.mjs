// Dumps production JS slot extraction results for eval_slots.py.
// Usage: node extract_dump.mjs <texts.json> <out.json>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { extractSlots } = await import(path.join(HERE, '..', 'src', 'extract.js'));
const texts = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const out = texts.map((t) => extractSlots(t));
fs.writeFileSync(process.argv[3], JSON.stringify(out));
