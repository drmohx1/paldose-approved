#!/usr/bin/env node
// Copies the approved images into this repo so paldose-approved is the single
// source of image links for PALDOSE:
//   PD-xxxxxx.jpg         <- the approved bytes at the repo root (the same
//                            direct pattern paldose-packs uses), frozen at the
//                            first copy
//   thumbs/PD-xxxxxx.jpg  <- the 300x300 thumbnail from paldose-thumbs
// Then points data.json at the copies: image_url and thumb_url.
// Idempotent: a file already in the repo is never downloaded again, so an
// approved image stays byte-identical even if the source repo replaces it.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, rmSync } from 'node:fs';

const BASE = 'https://drmohx1.github.io/paldose-approved';
const THUMB_SRC = 'https://raw.githubusercontent.com/drmohx1/paldose-thumbs/b4f92aff69c423459b913f73012d34d6160313a2'; // TEMP restore pin
const DATA = new URL('./data.json', import.meta.url);
const root = new URL('.', import.meta.url).pathname;
const IMG_DIR = root;
const THUMB_DIR = root + 'thumbs/';

await mkdir(IMG_DIR, { recursive: true });
await mkdir(THUMB_DIR, { recursive: true });

// Codes listed in refresh-codes.json get their frozen copies re-downloaded
// (the source published a better photo). The list is emptied after the run.
const REFRESH = new URL('./refresh-codes.json', import.meta.url);
let refresh = [];
try { refresh = JSON.parse(await readFile(REFRESH, 'utf8')); } catch {}
const refreshSet = new Set(Array.isArray(refresh) ? refresh : []);

const d = JSON.parse(await readFile(DATA, 'utf8'));
const failed = [];
let copied = 0, thumbOk = 0, kept = 0;

function extOf(url) {
  const m = String(url || '').match(/\.(jpe?g|png|webp)(?:\?|$)/i);
  const e = m ? m[1].toLowerCase() : 'jpg';
  return e === 'jpeg' ? 'jpg' : e;
}

// GitHub Pages keeps serving a cached copy for minutes after a commit, so read
// the source repos through raw.githubusercontent.com instead.
function rawUrl(url) {
  const m = String(url).match(/^https:\/\/drmohx1\.github\.io\/(paldose-packs|paldose-thumbs)\/(.+)$/);
  return m ? `https://raw.githubusercontent.com/drmohx1/${m[1]}/main/${m[2]}` : url;
}

// TEMP restore: put these approved images back to their pre-change bytes.
const PIN = {
  'PD-001483': 'https://raw.githubusercontent.com/drmohx1/paldose-approved/8d6166f880fd7c7ec43260201d98f5f31e0c29b6/PD-001483.jpg',
  'PD-001725': 'https://raw.githubusercontent.com/drmohx1/paldose-approved/8d6166f880fd7c7ec43260201d98f5f31e0c29b6/PD-001725.jpg',
  'PD-000418': 'https://raw.githubusercontent.com/drmohx1/paldose-approved/f4d385341c09ab241dd581105e0c544f04d5b408/PD-000418.jpg',
  'PD-000573': 'https://raw.githubusercontent.com/drmohx1/paldose-approved/daf3836f23c9881534cb8f7eaf6fe4f745ab863f/PD-000573.jpg',
  'PD-000651': 'https://raw.githubusercontent.com/drmohx1/paldose-approved/278523b85a701b0b05a5225e237f1482760ed72a/PD-000651.jpg',
};

async function grab(url, dest) {
  url = rawUrl(url);
  // cache-buster: GitHub Pages keeps serving an old copy for a while after a
  // commit, which would freeze a stale image here
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now());
  if (!r.ok) return false;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 1000) return false;
  await writeFile(dest, buf);
  return true;
}

for (const it of d.items) {
  const src = it.src || it.img;
  if (!src) { failed.push(it.c + ' (no source url)'); continue; }
  const ext = extOf(src);
  const imgName = `${it.c}.${ext}`;
  const imgPath = IMG_DIR + imgName;

  const force = refreshSet.has(it.c);
  if (force && existsSync(imgPath)) rmSync(imgPath);
  const sourceUrl = (force && PIN[it.c]) ? PIN[it.c] : src;
  if (existsSync(imgPath)) kept++;
  else if (await grab(sourceUrl, imgPath)) copied++;
  else { failed.push(it.c + ' (image)'); continue; }

  const thumbPath = THUMB_DIR + `${it.c}.jpg`;
  if (force && existsSync(thumbPath)) rmSync(thumbPath);
  if (!existsSync(thumbPath)) {
    if (await grab(`${THUMB_SRC}/${it.c}.jpg`, thumbPath)) thumbOk++;
  } else thumbOk++;

  it.src = src;                       // where the bytes came from, for reference
  it.img = `${BASE}/${imgName}`;       // the link PALDOSE uses
  it.image_url = it.img;
  it.thumb_url = existsSync(thumbPath) ? `${BASE}/thumbs/${it.c}.jpg` : it.image_url;
}

await writeFile(DATA, JSON.stringify(d) + '\n');
if (refreshSet.size) await writeFile(REFRESH, '[]\n');
console.log(`images: ${d.items.length} approved, ${copied} copied now, ${kept} already present, ${thumbOk} with a thumbnail, ${failed.length} failed`);
if (failed.length) console.log('::warning::failed: ' + failed.join(', '));
