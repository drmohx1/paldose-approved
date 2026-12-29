#!/usr/bin/env node
// Builds data.json for the PALDOSE "approved 100%" page.
// Sources (all public, read-only):
//   - Firestore verdicts (project paldose-sort)  -> which codes are approved
//   - paldose-packs/paldose.json                 -> trade name, company, image url
//   - paldose-review/drugs-mini.json             -> active ingredient, form, pack size, price
import { writeFile } from 'node:fs/promises';

const FS_KEY = process.env.FS_KEY || 'AIzaSyBZxmiBDquf6XvHRzgGdeEtucSdoi-RCLg';
const FS_BASE = `https://firestore.googleapis.com/v1/projects/paldose-sort/databases/(default)/documents/verdicts`;
const PACK = 'https://drmohx1.github.io/paldose-packs/paldose.json';
const DRUGS = 'https://drmohx1.github.io/paldose-review/drugs-mini.json';
const OUT = new URL('./data.json', import.meta.url);

async function pullVerdicts() {
  const out = [];
  let token = '';
  for (let i = 0; i < 40; i++) {
    const u = `${FS_BASE}?pageSize=300&key=${FS_KEY}` + (token ? `&pageToken=${encodeURIComponent(token)}` : '');
    const r = await fetch(u);
    if (!r.ok) throw new Error('firestore ' + r.status);
    const j = await r.json();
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

const [docs, pack, drugs] = await Promise.all([
  pullVerdicts(),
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
approved.sort((a, b) => a.c.localeCompare(b.c));

const payload = {
  generated_at: new Date().toISOString(),
  source: 'Firestore paldose-sort/verdicts cat=approved',
  count: approved.length,
  items: approved,
};
await writeFile(OUT, JSON.stringify(payload) + '\n');
console.log(`data.json: ${approved.length} approved codes`);
