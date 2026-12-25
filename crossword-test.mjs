/* اختبار ألغاز الكلمات المتقاطعة — بيفحص crossword-data.js لوحده من غير ما يستخدم المولّد.
   كل الفحوصات لازم تنجح، وإلا السكربت بيخرج بكود 1.

   الفحوصات:
   ١) الشكل: كل كلمة جوه الشبكة، مفيش تعارض في نفس الاتجاه، كل تقاطع حروفه متطابقة.
   ٢) كل سلسلة حروف متجاورة (٢ أو أكتر) في صف أو عمود لازم تكون كلمة معلنة، والعكس.
   ٣) الشبكة متصلة، ومفيش كلمة مكررة في نفس اللغز، ومفيش سؤال مكرر.
   ٤) كل إجابة موجودة في بنك الكلمات بنفس السؤال بالظبط، ومفيش كلمة في البنك ليها أكتر من سؤال
      ولا سؤال ليه أكتر من إجابة (يعني كل سؤال له إجابة واحدة بس).
   ٥) الترقيم: الأرقام متسلسلة من فوق لتحت وجوه السطر من اليمين للشمال، ورقم واحد لكل خانة بداية.
   ٦) الحل واحد: مفيش ترتيب تاني لكلمات نفس اللغز يطلع شبكة صحيحة (بحث كامل على كلمات اللغز).
*/
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BANK = require('./crossword-wordbank.js');
const DATA_FILE = path.join(path.dirname(new URL(import.meta.url).pathname), 'crossword-data.js');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(DATA_FILE, 'utf8'), sandbox);
const PUZZLES = sandbox.window.CW_PUZZLES;

let fails = 0, checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) { fails++; console.log('✗ ' + msg); }
}

/* ---------- البنك ---------- */
const bankAnswer = new Map();
const bankClue = new Map();
for (const [w, q] of BANK) {
  ok(!bankAnswer.has(w), 'كلمة مكررة في البنك: ' + w);
  ok(!bankClue.has(q), 'سؤال مكرر في البنك: ' + q);
  bankAnswer.set(w, q);
  bankClue.set(q, w);
  ok(/^[\u0621-\u064A]{3,8}$/.test(w), 'كلمة مش سليمة في البنك: ' + w);
}

/* ---------- أدوات ---------- */
const cellsOf = (dir, r, c, len) => {
  const out = [];
  for (let i = 0; i < len; i++) out.push(dir === 'A' ? [r, c - i] : [r + i, c]);
  return out;
};

/* عدد الحلول باستخدام كلمات اللغز بس (بحث مستقل عن المولّد) */
function countSolutions(slots, pool) {
  const n = slots.length;
  const slotCells = slots.map(s => s.cells);
  const used = new Set();
  const grid = new Map();
  let found = 0;
  const byLen = new Map();
  for (const w of pool) {
    if (!byLen.has(w.length)) byLen.set(w.length, []);
    byLen.get(w.length).push(w);
  }
  function fit(i, w) {
    for (let j = 0; j < slotCells[i].length; j++) {
      const k = slotCells[i][j].join(',');
      const L = grid.get(k);
      if (L && L !== w[j]) return false;
    }
    return true;
  }
  function go(done) {
    if (found > 1) return;
    if (done === n) { found++; return; }
    let pick = -1, best = null;
    for (let i = 0; i < n; i++) {
      if (slots[i].answer) continue;
      const opts = (byLen.get(slots[i].len) || []).filter(w => !used.has(w) && fit(i, w));
      if (!opts.length) return;
      if (!best || opts.length < best.length) { best = opts; pick = i; if (opts.length === 1) break; }
    }
    const cells = slotCells[pick];
    for (const w of best) {
      const put = [];
      for (let j = 0; j < cells.length; j++) {
        const k = cells[j].join(',');
        if (!grid.has(k)) { grid.set(k, w[j]); put.push(k); }
      }
      used.add(w); slots[pick].answer = w;
      go(done + 1);
      slots[pick].answer = null; used.delete(w);
      for (const k of put) grid.delete(k);
      if (found > 1) return;
    }
  }
  go(0);
  return found;
}

/* ---------- فحص كل لغز ---------- */
console.log('عدد الألغاز: ' + PUZZLES.length);
ok(PUZZLES.length >= 20, 'عدد الألغاز أقل من ٢٠');

for (const p of PUZZLES) {
  const tag = 'لغز ' + p.n;
  const size = p.s;
  const grid = Array.from({ length: size }, () => new Array(size).fill(null));
  const slots = [];
  const seenWords = new Set(), seenClues = new Set();

  for (const [dir, r, c, a, q, num] of p.w) {
    ok(dir === 'A' || dir === 'D', tag + ': اتجاه غير معروف ' + dir);
    ok(!seenWords.has(a), tag + ': كلمة مكررة في اللغز: ' + a);
    ok(!seenClues.has(q), tag + ': سؤال مكرر في اللغز: ' + q);
    seenWords.add(a); seenClues.add(q);
    // ٤) البنك
    ok(bankAnswer.has(a), tag + ': كلمة مش موجودة في البنك: ' + a);
    ok(bankAnswer.get(a) === q, tag + ': السؤال مش مطابق للبنك: ' + a + ' → ' + q);
    ok(bankClue.get(q) === a, tag + ': السؤال بيتقبل إجابة تانية في البنك: ' + q);

    const cells = cellsOf(dir, r, c, a.length);
    // ١) الحدود والتقاطعات
    for (let i = 0; i < cells.length; i++) {
      const [rr, cc] = cells[i];
      ok(rr >= 0 && cc >= 0 && rr < size && cc < size, tag + ': كلمة خارج الشبكة: ' + a);
      const cur = grid[rr][cc];
      if (!cur) grid[rr][cc] = { ch: a[i], dirs: new Set([dir]) };
      else {
        ok(cur.ch === a[i], tag + ': تقاطع مش متطابق في ' + a + ' عند ' + rr + ',' + cc);
        ok(!cur.dirs.has(dir), tag + ': كلمتين في نفس الاتجاه متراكبين: ' + a);
        cur.dirs.add(dir);
      }
    }
    slots.push({ dir, r, c, len: a.length, word: a, clue: q, cells, answer: null, num });
  }

  // ٢) كل سلسلة متجاورة لازم تكون كلمة معلنة
  const declared = new Set(slots.map(s => {
    const [r0, c0] = s.cells[0];
    const [r1, c1] = s.cells[s.cells.length - 1];
    return s.dir + ':' + r0 + ':' + Math.min(c0, c1) + ':' + Math.abs(r1 - r0 + c1 - c0) + ':' + s.len;
  }));
  const runs = new Set();
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!grid[r][c]) { c++; continue; }
      const s = c; while (c < size && grid[r][c]) c++;
      if (c - s >= 2) runs.add('A:' + r + ':' + s + ':' + (c - 1 - s) + ':' + (c - s));
    }
  }
  for (let c = 0; c < size; c++) {
    let r = 0;
    while (r < size) {
      if (!grid[r][c]) { r++; continue; }
      const s = r; while (r < size && grid[r][c]) r++;
      if (r - s >= 2) runs.add('D:' + s + ':' + c + ':' + (r - 1 - s) + ':' + (r - s));
    }
  }
  for (const run of runs) ok(declared.has(run), tag + ': سلسلة حروف مش مسجلة ككلمة: ' + run);
  for (const d of declared) ok(runs.has(d), tag + ': كلمة معلنة ومش على الشبكة: ' + d);

  // ٣) الاتصال
  const all = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (grid[r][c]) all.push(r + ',' + c);
  if (all.length) {
    const seen = new Set([all[0]]), stack = [all[0]];
    while (stack.length) {
      const [r, c] = stack.pop().split(',').map(Number);
      for (const [nr, nc] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
        const k = nr + ',' + nc;
        if (grid[nr] && grid[nr][nc] && !seen.has(k)) { seen.add(k); stack.push(k); }
      }
    }
    ok(seen.size === all.length, tag + ': الشبكة مش متصلة');
  }
  const dirs = slots.reduce((acc, s) => (acc[s.dir]++, acc), { A: 0, D: 0 });
  ok(dirs.A >= 5 && dirs.D >= 5, tag + ': عدد الكلمات في اتجاه قليل (' + dirs.A + ' أفقي / ' + dirs.D + ' رأسي)');
  ok(all.length >= 45, tag + ': الشبكة فاضية أكتر من اللازم');

  // ٥) الترقيم: من فوق لتحت، وجوه السطر من اليمين للشمال، والأرقام متسلسلة
  const starts = new Map();
  for (const s of slots) {
    const k = s.r + ',' + s.c;
    if (!starts.has(k)) starts.set(k, []);
    starts.get(k).push(s);
  }
  const ordered = [...starts.keys()].map(k => k.split(',').map(Number))
    .sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const expectedNum = new Map(ordered.map(([r, c], i) => [r + ',' + c, i + 1]));
  ok(new Set([...expectedNum.values()]).size === ordered.length, tag + ': ترقيم مكرر');
  for (const s of slots) {
    ok(s.num === expectedNum.get(s.r + ',' + s.c), tag + ': رقم الخانة غلط عند ' + s.r + ',' + s.c + ' (متوقع ' + expectedNum.get(s.r + ',' + s.c) + '، موجود ' + s.num + ')');
  }
  ok(ordered.length === new Set(slots.map(s => s.r + ',' + s.c)).size, tag + ': خانة بداية مكررة');

  // ٦) الحل واحد
  const pool = p.w.map(x => x[3]);
  const found = countSolutions(slots, pool);
  ok(found === 1, tag + ': عدد حلول الشبكة = ' + found + ' (المطلوب ١)');
}

console.log('\nعدد الفحوصات: ' + checks + ' · فشل: ' + fails);
if (fails) { console.log('الاختبار فشل'); process.exit(1); }
console.log('كل الفحوصات نجحت ✓');
