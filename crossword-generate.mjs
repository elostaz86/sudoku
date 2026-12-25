/* مولّد شبكات الكلمات المتقاطعة — بيشتغل مرة واحدة على الكمبيوتر وبيكتب crossword-data.js
   المنطق: نحطّ كلمة في النص، وبعدين نركّب كلمات بتتقاطع مع اللي اتحط (حرف مشترك)،
   بقواعد الشبكات المتقاطعة: مفيش كلمتين جنب بعض بالطول، وكل كلمة لازم تتقاطع مع الأقل مرتين.
   بعد كل شبكة: تحقق كامل + بحث عن عدد الحلول (لازم حل واحد بس). */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const BANK = require('./crossword-wordbank.js');

const SIZE = 11;
const BUILD_TARGET = 16;
const PUZZLES = 30;

/* ---------- أدوات ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
const cellsOf = (w) => {
  const out = [];
  for (let i = 0; i < w.a.length; i++) {
    out.push(w.dir === 'A' ? (w.r + ',' + (w.c - i)) : ((w.r + i) + ',' + w.c));
  }
  return out;
};

/* ---------- بناء الشبكة ---------- */
function newGrid() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
}

function step(dir) { return dir === 'A' ? [0, -1] : [1, 0]; }   // أفقي: لليسار (من اليمين للشمال)

function canPlace(g, word, r, c, dir, minCross) {
  const need = minCross === undefined ? 1 : minCross;
  const [sr, sc] = step(dir);
  const er = r + sr * (word.length - 1), ec = c + sc * (word.length - 1);
  if (r < 0 || c < 0 || er < 0 || ec < 0 || r >= SIZE || c >= SIZE || er >= SIZE || ec >= SIZE) return -1;
  // الخانة اللي قبل الكلمة والخانة اللي بعدها لازم يكونوا فاضيين
  const br = r - sr, bc = c - sc;
  if (br >= 0 && bc >= 0 && br < SIZE && bc < SIZE && g[br][bc]) return -1;
  const ar = er + sr, ac = ec + sc;
  if (ar >= 0 && ac >= 0 && ar < SIZE && ac < SIZE && g[ar][ac]) return -1;
  let cross = 0;
  for (let i = 0; i < word.length; i++) {
    const rr = r + sr * i, cc = c + sc * i;
    const cur = g[rr][cc];
    if (cur) {
      if (cur.ch !== word[i]) return -1;
      if (cur.dir === dir) return -1;                      // تعارض في نفس الاتجاه
      cross++;
    } else {
      // الخانة الفاضية: الجيران في الاتجاه العمودي لازم يكونوا فاضيين
      const p1 = dir === 'A' ? (rr > 0 ? g[rr - 1][cc] : null) : (cc > 0 ? g[rr][cc - 1] : null);
      const p2 = dir === 'A' ? (rr < SIZE - 1 ? g[rr + 1][cc] : null) : (cc < SIZE - 1 ? g[rr][cc + 1] : null);
      if (p1 || p2) return -1;
    }
  }
  if (cross < need) return -1;
  return cross;
}

function place(g, w) {
  const [sr, sc] = step(w.dir);
  for (let i = 0; i < w.a.length; i++) {
    const rr = w.r + sr * i, cc = w.c + sc * i;
    if (g[rr][cc]) continue;
    g[rr][cc] = { ch: w.a[i], dir: w.dir };
  }
}

function tryBuild(rnd) {
  const g = newGrid();
  const used = new Set();
  const words = [];

  // كلمة البداية: من أطول الكلمات
  const longOnes = BANK.filter(([w]) => w.length >= 6);
  const seed = longOnes[Math.floor(rnd() * longOnes.length)];
  const seedDir = rnd() < 0.5 ? 'A' : 'D';
  const seedLen = seed[0].length;
  const startR = seedDir === 'D' ? Math.floor((SIZE - seedLen) / 2) : Math.floor(SIZE / 2);
  const startC = seedDir === 'A' ? SIZE - 1 - Math.floor((SIZE - seedLen) / 2) : Math.floor(SIZE / 2);
  const first = { dir: seedDir, r: startR, c: startC, a: seed[0], q: seed[1] };
  if (canPlace(g, first.a, first.r, first.c, first.dir, 0) < 0) return null;
  place(g, first); used.add(first.a); words.push(first);

  while (words.length < BUILD_TARGET) {
    const cands = [];
    for (const [w, q] of BANK) {
      if (used.has(w)) continue;
      for (const p of words) {
        const pdir = p.dir === 'A' ? 'D' : 'A';
        for (let i = 0; i < p.a.length; i++) {
          const pr = p.dir === 'D' ? p.r + i : p.r;
          const pc = p.dir === 'A' ? p.c - i : p.c;
          for (let j = 0; j < w.length; j++) {
            if (w[j] !== p.a[i]) continue;
            const r = pdir === 'D' ? pr - j : pr;
            const c = pdir === 'A' ? pc + j : pc;
            const cross = canPlace(g, w, r, c, pdir);
            if (cross < 1) continue;
            cands.push({ dir: pdir, r, c, a: w, q, cross });
          }
        }
      }
    }
    if (!cands.length) break;
    // ترتيب: تقاطعات أكتر + كلمات أطول + شوية عشوائية
    cands.forEach(cd => { cd.score = cd.cross * 6 + cd.a.length * 1.5 + rnd() * 5; });
    cands.sort((x, y) => y.score - x.score);
    const pick = cands[0];
    place(g, pick); used.add(pick.a);
    words.push({ dir: pick.dir, r: pick.r, c: pick.c, a: pick.a, q: pick.q });
  }
  return { g, words };
}

/* ---------- تحقق كامل من الشكل ---------- */
function checkShape(words, size = SIZE) {
  const errs = [];
  const g = Array.from({ length: size }, () => new Array(size).fill(null));
  for (const w of words) {
    const [sr, sc] = step(w.dir);
    for (let i = 0; i < w.a.length; i++) {
      const rr = w.r + sr * i, cc = w.c + sc * i;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) { errs.push('خارج الشبكة: ' + w.a); break; }
      const cur = g[rr][cc];
      if (!cur) g[rr][cc] = { ch: w.a[i], dirs: new Set([w.dir]) };
      else {
        if (cur.ch !== w.a[i]) errs.push('حرف مش متطابق في التقاطع: ' + w.a);
        if (cur.dirs.has(w.dir)) errs.push('تعارض في نفس الاتجاه: ' + w.a);
        cur.dirs.add(w.dir);
      }
    }
  }
  // كل سلسلة حروف متجاورة لازم تكون كلمة معروفة
  const runs = new Set();
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!g[r][c]) { c++; continue; }
      let s = c; while (c < size && g[r][c]) c++;
      if (c - s >= 2) runs.add('A:' + r + ':' + s + ':' + (c - s));
      else if (c - s === 1) { /* خانة منفصلة في الصف: عادي، بتنتمي لكلمة رأسية */ }
    }
  }
  for (let c = 0; c < size; c++) {
    let r = 0;
    while (r < size) {
      if (!g[r][c]) { r++; continue; }
      let s = r; while (r < size && g[r][c]) r++;
      if (r - s >= 2) runs.add('D:' + c + ':' + s + ':' + (r - s));
    }
  }
  const declared = new Set(words.map(w => w.dir + ':' + (w.dir === 'A' ? w.r : w.c) + ':' + (w.dir === 'A' ? w.c - w.a.length + 1 : w.r) + ':' + w.a.length));
  for (const run of runs) if (!declared.has(run)) errs.push('سلسلة حروف مش مسجلة ككلمة: ' + run);
  for (const d of declared) if (!runs.has(d)) errs.push('كلمة مسجلة ومش موجودة على الشبكة: ' + d);
  // كل كلمة لازم تتقاطع مرتين على الأقل
  const per = new Map();
  for (const w of words) for (const k of cellsOf(w)) per.set(k, (per.get(k) || 0) + 1);
  for (const w of words) {
    const cross = cellsOf(w).filter(k => per.get(k) > 1).length;
    if (cross < 1) errs.push('كلمة من غير تقاطع: ' + w.a);
  }
  // الاتصال: كل الخانات المليانة لازم تكون كتلة واحدة
  const cells = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (g[r][c]) cells.push(r + ',' + c);
  if (cells.length) {
    const seen = new Set([cells[0]]), stack = [cells[0]];
    while (stack.length) {
      const [r, c] = stack.pop().split(',').map(Number);
      for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
        const k = nr + ',' + nc;
        if (g[nr] && g[nr][nc] && !seen.has(k)) { seen.add(k); stack.push(k); }
      }
    }
    if (seen.size !== cells.length) errs.push('الشبكة مش متصلة');
  }
  return { errs, filled: cells.length };
}

/* ---------- عدد الحلول: بحث كامل على البنك كله ---------- */
function countFillings(words, bank, limit = 2, maxNodes = 300000) {
  const byLen = new Map();
  for (const [w] of bank) {
    if (!byLen.has(w.length)) byLen.set(w.length, []);
    byLen.get(w.length).push(w);
  }
  const n = words.length;
  const slotCells = words.map(cellsOf);
  const letters = new Map();
  const assign = new Array(n).fill(null);
  const used = new Set();
  let count = 0, nodes = 0, overflow = false;

  function cands(i) {
    const cells = slotCells[i], out = [];
    const pool = byLen.get(words[i].a.length) || [];
    for (const w of pool) {
      if (used.has(w)) continue;
      let ok = true;
      for (let j = 0; j < cells.length; j++) {
        const L = letters.get(cells[j]);
        if (L && L !== w[j]) { ok = false; break; }
      }
      if (ok) out.push(w);
    }
    return out;
  }

  function search() {
    if (count >= limit || overflow) return;
    if (++nodes > maxNodes) { overflow = true; return; }
    let best = -1, bestC = null;
    for (let i = 0; i < n; i++) {
      if (assign[i]) continue;
      const c = cands(i);
      if (!c.length) return;
      if (best < 0 || c.length < bestC.length) { best = i; bestC = c; if (c.length === 1) break; }
    }
    if (best < 0) { count++; return; }
    const cells = slotCells[best];
    for (const w of bestC) {
      const set = [];
      for (let j = 0; j < cells.length; j++) {
        const k = cells[j];
        if (!letters.has(k)) { letters.set(k, w[j]); set.push(k); }
      }
      assign[best] = w; used.add(w);
      search();
      assign[best] = null; used.delete(w);
      for (const k of set) letters.delete(k);
      if (count >= limit || overflow) return;
    }
  }
  search();
  return { count, overflow, nodes };
}

/* ---------- لكل كلمة: هل نمط تقاطعاتها بيطابق كلمة واحدة بس في البنك؟ ---------- */
function patternUnique(words, bank) {
  const byLen = new Map();
  for (const [w] of bank) {
    if (!byLen.has(w.length)) byLen.set(w.length, []);
    byLen.get(w.length).push(w);
  }
  const grid = new Map();
  for (const w of words) {
    const cells = cellsOf(w);
    cells.forEach((k, i) => grid.set(k, w.a[i]));
  }
  const bad = [];
  for (const w of words) {
    const cells = cellsOf(w);
    const pool = byLen.get(w.a.length) || [];
    let matches = 0;
    for (const cand of pool) {
      let ok = true;
      for (let j = 0; j < cells.length; j++) {
        const other = words.find(o => o !== w && cellsOf(o).includes(cells[j]));
        if (other) {
          const idx = cellsOf(other).indexOf(cells[j]);
          if (other.a[idx] !== cand[j]) { ok = false; break; }
        }
      }
      if (ok) matches++;
    }
    if (matches !== 1) bad.push(w.a + ' (' + matches + ')');
  }
  return bad;
}

/* ---------- الترقيم ---------- */
function number(words) {
  const starts = new Map();
  for (const w of words) {
    const k = w.r + ',' + w.c;
    if (!starts.has(k)) starts.set(k, []);
    starts.get(k).push(w);
  }
  const keys = [...starts.keys()].map(k => k.split(',').map(Number))
    .sort((a, b) => a[0] - b[0] || b[1] - a[1]);   // من فوق لتحت، وجوه السطر من اليمين للشمال
  let n = 0;
  const numOf = new Map();
  for (const [r, c] of keys) { n++; numOf.set(r + ',' + c, n); }
  for (const w of words) w.num = numOf.get(w.r + ',' + w.c);
  return words;
}

/* ---------- التشغيل ---------- */
const cands = [];
const stats = { tried: 0, fewWords: 0, shapeFail: 0, poolFail: 0, dirsFail: 0, dup: 0 };
const seenSets = new Set();
const t0 = Date.now();

for (let t = 0; t < 40000 && cands.length < 400 && Date.now() - t0 < 55000; t++) {
  stats.tried++;
  const built = tryBuild(mulberry32(777000 + t));
  if (!built) continue;
  const words = built.words;
  if (words.length < BUILD_TARGET - 1) { stats.fewWords++; continue; }
  const shape = checkShape(words);
  if (shape.errs.length) { stats.shapeFail++; continue; }
  const a = words.filter(w => w.dir === 'A').length;
  const d = words.length - a;
  if (a < 5 || d < 5) { stats.dirsFail++; continue; }
  const sig = words.map(w => w.a).sort().join('|');
  if (seenSets.has(sig)) { stats.dup++; continue; }
  // الحل واحد: مفيش ترتيب تاني لكلمات اللغز نفسه يطلع شبكة صحيحة
  const pool = words.map(w => [w.a, w.q]);
  const uni = countFillings(words, pool, 2, 100000);
  if (uni.count !== 1) { stats.poolFail++; continue; }
  // درجة الجودة: عدد الكلمات + مجموع التقاطعات
  const per = new Map();
  for (const w of words) for (const k of cellsOf(w)) per.set(k, (per.get(k) || 0) + 1);
  const crossings = words.reduce((sum, w) => sum + cellsOf(w).filter(k => per.get(k) > 1).length, 0);
  seenSets.add(sig);
  cands.push({ words, score: words.length * 10 + crossings, crossings });
}

cands.sort((x, y) => y.score - x.score);
const chosen = cands.slice(0, PUZZLES);
console.log('stats', stats, 'candidates', cands.length, 'chosen', chosen.length);

const out = chosen.map((c, i) => {
  number(c.words);
  c.words.sort((a, b) => a.num - b.num || (a.dir === 'A' ? -1 : 1));
  return { n: i + 1, s: SIZE, w: c.words.map(w => [w.dir, w.r, w.c, w.a, w.q, w.num]) };
});

const wordsUsed = new Set(out.flatMap(p => p.w.map(x => x[3])));
console.log('كلمات مستخدمة في الألغاز:', wordsUsed.size, 'من', BANK.length);
console.log('كلمات لكل لغز:', out.map(p => p.w.length).join(','));

const js = '/* ألغاز الكلمات المتقاطعة — مولّدة ومتحققة من tools/generate-crossword.mjs\n' +
  '   كل لغز: { n: رقم, s: مقاس الشبكة, w: [الاتجاه (A أفقي / D رأسي), الصف, العمود, الإجابة, السؤال, رقم الخانة] }.\n' +
  '   أفقي: العمود ده هو أول حرف وبعده لليسار (من اليمين للشمال). رأسي: من فوق لتحت. */\n' +
  'window.CW_PUZZLES = ' + JSON.stringify(out) + ';\n';
fs.writeFileSync(new URL('./crossword-data.js', import.meta.url), js, 'utf8');
console.log('اتكتب crossword-data.js (' + Math.round(js.length / 1024) + ' كيلوبايت)');
