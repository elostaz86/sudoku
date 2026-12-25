/* سودوكو — مولّد وحالّل مكتوب من الصفر.
   كل لغز يخرج بحل واحد فقط (يُتحقق منه بعدّ الحلول). */
(function (global) {
  'use strict';

  var DIFFS = {
    easy:   { min: 40, max: 46 },
    medium: { min: 34, max: 39 },
    hard:   { min: 30, max: 33 },
    expert: { min: 25, max: 29 }
  };

  function hashString(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rnd) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  // هل يمكن وضع v في الخانة i؟
  function canPlace(g, i, v) {
    var r = (i / 9) | 0, c = i % 9;
    var br = r - (r % 3), bc = c - (c % 3);
    for (var k = 0; k < 9; k++) {
      if (g[r * 9 + k] === v) return false;
      if (g[k * 9 + c] === v) return false;
    }
    for (var rr = br; rr < br + 3; rr++) {
      for (var cc = bc; cc < bc + 3; cc++) {
        if (g[rr * 9 + cc] === v) return false;
      }
    }
    return true;
  }

  // ملء شبكة كاملة بالتراجع (مع خلط الأرقام ليختلف كل حل)
  function fillGrid(g, rnd) {
    var idx = -1;
    for (var i = 0; i < 81; i++) { if (g[i] === 0) { idx = i; break; } }
    if (idx === -1) return true;
    var digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rnd);
    for (var d = 0; d < 9; d++) {
      if (canPlace(g, idx, digits[d])) {
        g[idx] = digits[d];
        if (fillGrid(g, rnd)) return true;
        g[idx] = 0;
      }
    }
    return false;
  }

  // عدّ الحلول (يتوقف عند الحد) — يختار الخانة الأقل مرشحين
  function countSolutions(g, limit) {
    var best = -1, bestCands = null, bestCount = 10;
    for (var i = 0; i < 81; i++) {
      if (g[i] !== 0) continue;
      var cands = [], c = 0;
      for (var v = 1; v <= 9; v++) {
        if (canPlace(g, i, v)) { cands.push(v); c++; }
      }
      if (c === 0) return 0;
      if (c < bestCount) { bestCount = c; best = i; bestCands = cands; if (c === 1) break; }
    }
    if (best === -1) return 1; // مكتملة
    var count = 0;
    for (var k = 0; k < bestCands.length; k++) {
      g[best] = bestCands[k];
      count += countSolutions(g, limit - count);
      g[best] = 0;
      if (count >= limit) break;
    }
    return count;
  }

  // حل كامل (يفترض وجود حل واحد)
  function solve(g) {
    var idx = -1;
    for (var i = 0; i < 81; i++) { if (g[i] === 0) { idx = i; break; } }
    if (idx === -1) return true;
    for (var v = 1; v <= 9; v++) {
      if (canPlace(g, idx, v)) {
        g[idx] = v;
        if (solve(g)) return true;
        g[idx] = 0;
      }
    }
    return false;
  }

  // هل تُحل الشبكة بالمنطق البسيط فقط (خانة واحدة مرشحة)؟
  function singlesOnly(puzzle) {
    var g = puzzle.slice();
    var progress = true;
    while (progress) {
      progress = false;
      for (var i = 0; i < 81; i++) {
        if (g[i] !== 0) continue;
        var found = 0, last = 0;
        for (var v = 1; v <= 9; v++) {
          if (canPlace(g, i, v)) { found++; last = v; }
        }
        if (found === 0) return false;
        if (found === 1) { g[i] = last; progress = true; }
      }
    }
    for (var j = 0; j < 81; j++) if (g[j] === 0) return false;
    return true;
  }

  // نزع الخانات مع الحفاظ على حل واحد
  function dig(solution, rnd, targetGivens, passLimit) {
    var puzzle = solution.slice();
    var givens = 81;
    var order = [];
    for (var i = 0; i < 81; i++) order.push(i);

    for (var pass = 0; pass < passLimit && givens > targetGivens; pass++) {
      shuffle(order, rnd);
      var removed = 0;
      for (var k = 0; k < 81; k++) {
        if (givens <= targetGivens) break;
        var pos = order[k];
        if (puzzle[pos] === 0) continue;
        var saved = puzzle[pos];
        puzzle[pos] = 0;
        if (countSolutions(puzzle.slice(), 2) === 1) {
          givens--;
          removed++;
        } else {
          puzzle[pos] = saved;
        }
      }
      if (removed === 0) break; // مفيش تقدم — خلاص
    }
    return { puzzle: puzzle, givens: givens };
  }

  function generate(difficulty, seedString) {
    var spec = DIFFS[difficulty] || DIFFS.medium;
    var rnd = mulberry32(hashString(String(seedString) + '|' + difficulty));
    var solution = new Array(81).fill(0);
    fillGrid(solution, rnd);

    var target = spec.min + Math.floor(rnd() * (spec.max - spec.min + 1));
    var out = dig(solution, rnd, target, 6);

    // لو النتيجة سهلّة زيادة أو مش سهلة كفاية، جرّب مرة تانية بالهدف المطلوب
    if (difficulty === 'easy' && !singlesOnly(out.puzzle)) {
      var retry = dig(solution, rnd, Math.min(spec.max, out.givens + 4), 4);
      if (singlesOnly(retry.puzzle)) out = retry;
    }
    if (difficulty === 'expert' && out.givens > spec.max + 2) {
      var again = dig(solution, rnd, spec.max, 8);
      if (again.givens < out.givens) out = again;
    }

    return {
      difficulty: difficulty,
      puzzle: out.puzzle,
      solution: solution,
      givens: out.givens,
      singles: singlesOnly(out.puzzle)
    };
  }

  var api = {
    DIFFS: DIFFS,
    generate: generate,
    countSolutions: countSolutions,
    solve: solve,
    singlesOnly: singlesOnly,
    hashString: hashString,
    mulberry32: mulberry32
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Sudoku = api;
})(typeof window !== 'undefined' ? window : globalThis);
