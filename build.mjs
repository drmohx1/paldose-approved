#!/usr/bin/env node
// Builds data.json for the PALDOSE "approved 100%" page.
// Sources (all public, read-only):
//   - Firestore verdicts (project paldose-sort)  -> which codes are approved
//   - paldose-packs/paldose.json                 -> trade name, company, image url
//   - paldose-review/drugs-mini.json             -> active ingredient, form, pack size, price
import { readFile, writeFile } from 'node:fs/promises';

const FS_KEY = process.env.FS_KEY || 'AIzaSyBZxmiBDquf6XvHRzgGdeEtucSdoi-RCLg';
const FS_BASE = `https://firestore.googleapis.com/v1/projects/paldose-sort/databases/(default)/documents/verdicts`;
const PACK = 'https://drmohx1.github.io/paldose-packs/paldose.json';
const DRUGS = 'https://drmohx1.github.io/paldose-review/drugs-mini.json';
const OUT = new URL('./data.json', import.meta.url);
const MANUAL = new URL('./manual-approved.json', import.meta.url);

const sleep = ms => new Promise(r => setTimeout(r, ms));

// The Firestore project is on the free tier: the daily read quota runs out some
// evenings and comes back at midnight Pacific. Retry a few times, then leave the
// existing data.json untouched instead of failing the run.
async function pullVerdicts() {
  const out = [];
  let token = '';
  for (let i = 0; i < 40; i++) {
    const u = `${FS_BASE}?pageSize=300&key=${FS_KEY}` + (token ? `&pageToken=${encodeURIComponent(token)}` : '');
    let j = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await fetch(u);
      if (r.ok) { j = await r.json(); break; }
      const body = await r.text();
      const quota = r.status === 429 || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(body);
      if (!quota || attempt === 3) {
        if (quota) {
          console.log('::warning::Firestore read quota exhausted - data.json left unchanged');
          return null;
        }
        throw new Error('firestore ' + r.status + ' ' + body.slice(0, 200));
      }
      const wait = 30000 * (attempt + 1);
      console.log(`firestore ${r.status}, retrying in ${wait / 1000}s`);
      await sleep(wait);
    }
    for (const d of j.documents || []) out.push(d);
    token = j.nextPageToken || '';
    if (!token) break;
  }
  return out;
}

function strengthOf(sci) {
  const ing = String(sci || '').split('/')[0];
  const m = ing.match(/(\d[\d.,]*\s*(?:mg\/\d*\s*m[lL]|mg\/m[lL]|mcg|mg|g|ml|m[lL]|iu|%)(?:\s*(?:w\/w|w\/v))?)/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

const docs = await pullVerdicts();
if (!docs) process.exit(0);

const [pack, drugs] = await Promise.all([
  fetch(PACK).then(r => r.json()),
  fetch(DRUGS).then(r => r.json()),
]);

const byCode = new Map(pack.items.map(i => [i.code, i]));
const drugMeta = drugs.items || {};
const approved = [];
for (const d of docs) {
  const cat = d.fields?.cat?.stringValue;
  if (cat !== 'approved') continue;
  const code = (d.name || '').split('/').pop();
  const p = byCode.get(code);
  if (!p || !p.url) continue;                 // an approved code must have a real image
  const m = drugMeta[code] || {};
  approved.push({
    c: code,
    n: p.name || '',
    co: p.company || '',
    sci: m.sci || '',
    st: strengthOf(m.sci || ''),
    form: m.form || '',
    size: m.size || '',
    price: typeof m.price === 'number' ? m.price : null,
    img: p.url,
    fl: Array.isArray(p.flags) ? p.flags : [],
    mk: p.market && p.market !== 'غير محدد' ? p.market : '',
    by: d.fields?.by?.stringValue || '',
    at: d.fields?.at?.timestampValue || '',
  });
}
// Codes Mohammed approved in chat, outside the review app. They stay on the list
// even when Firestore has no verdict for them.
let manual = [];
try { manual = (JSON.parse(await readFile(MANUAL, 'utf8')).codes) || []; } catch {}
const have = new Set(approved.map(r => r.c));
let addedManual = 0;
for (const m of manual) {
  if (!m || !m.code || have.has(m.code)) continue;
  const p = byCode.get(m.code);
  if (!p || !p.url) { console.log(`::warning::manual code ${m.code} has no image, skipped`); continue; }
  const d = drugMeta[m.code] || {};
  approved.push({
    c: m.code, n: p.name || '', co: p.company || '', sci: d.sci || '',
    st: strengthOf(d.sci || ''), form: d.form || '', size: d.size || '',
    price: typeof d.price === 'number' ? d.price : null, img: p.url,
    fl: Array.isArray(p.flags) ? p.flags : [],
    mk: p.market && p.market !== 'غير محدد' ? p.market : '',
    by: m.by || 'محمد', at: m.added_at || '', manual: true,
  });
  have.add(m.code); addedManual++;
}
approved.sort((a, b) => a.c.localeCompare(b.c));

const payload = {
  generated_at: new Date().toISOString(),
  source: 'Firestore paldose-sort/verdicts cat=approved',
  count: approved.length,
  items: approved,
};
await writeFile(OUT, JSON.stringify(payload) + '\n');
console.log(`data.json: ${approved.length} approved codes (${addedManual} from manual-approved.json)`);
