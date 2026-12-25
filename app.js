/* سودوكو — واجهة اللعبة (بدون أي مكتبات) */
(function () {
  'use strict';

  var LEVEL_LABEL = { easy: 'سهل', medium: 'متوسط', hard: 'صعب', expert: 'خبير' };
  var LEVELS = ['easy', 'medium', 'hard', 'expert'];
  var HINTS_MAX = 3;
  var KEEP_STATES = 12;

  // ⚑ مفتاح الإعلان المكافئ.
  // false = «فرصة تانية» ببلاش. true = نفس الزرار بالظبط، بس بيعرض إعلان مكافئ
  // والنص بيتغير لوحده لـ«شاهد إعلان». الشكل ما بيتغيرش خالص.
  var REWARDED_ADS_ENABLED = false;
  var MISTAKE_LIMIT = 3;

  var el = {
    board: document.getElementById('board'),
    pad: document.getElementById('pad'),
    timer: document.getElementById('timer'),
    mistakes: document.getElementById('mistakes'),
    hintsLeft: document.getElementById('hintsLeft'),
    hudHints: document.getElementById('hudHints'),
    subtitle: document.getElementById('subtitle'),
    levels: document.getElementById('levels'),
    btnNotes: document.getElementById('btnNotes'),
    btnErase: document.getElementById('btnErase'),
    btnUndo: document.getElementById('btnUndo'),
    btnHint: document.getElementById('btnHint'),
    btnNew: document.getElementById('btnNew'),
    btnShare: document.getElementById('btnShare'),
    btnDigits: document.getElementById('btnDigits'),
    btnInstall: document.getElementById('btnInstall'),
    win: document.getElementById('win'),
    winTitle: document.getElementById('winTitle'),
    winSub: document.getElementById('winSub'),
    winTime: document.getElementById('winTime'),
    winMistakes: document.getElementById('winMistakes'),
    winHints: document.getElementById('winHints'),
    winShare: document.getElementById('winShare'),
    winNew: document.getElementById('winNew'),
    lose: document.getElementById('lose'),
    loseTime: document.getElementById('loseTime'),
    loseMistakes: document.getElementById('loseMistakes'),
    loseRetries: document.getElementById('loseRetries'),
    loseRetry: document.getElementById('loseRetry'),
    loseNew: document.getElementById('loseNew'),
    loseNote: document.getElementById('loseNote'),
    hudMistakes: document.getElementById('hudMistakes'),
    sheet: document.getElementById('installSheet'),
    sheetSteps: document.getElementById('installSteps'),
    sheetHint: document.getElementById('installHint'),
    sheetClose: document.getElementById('installClose'),
    toast: document.getElementById('toast')
  };

  var AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

  var state = {
    digits: 'ar',
    level: 'easy',
    game: null,
    selected: -1,
    notesMode: false,
    undo: [],
    tickTimer: null,
    lastTick: 0,
    saveTimer: null,
    deferredPrompt: null
  };

  /* ---------- تخزين ---------- */
  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (e) { /* التخزين ممنوع؟ نكمل بدون حفظ */ }
    return null;
  }

  function pruneStates(keepKey) {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('sudoku:state:') === 0) keys.push(k);
      }
      if (keys.length <= KEEP_STATES) return;
      var meta = [];
      for (var j = 0; j < keys.length; j++) {
        if (keys[j] === keepKey) continue;
        var t = 0;
        try { t = (JSON.parse(localStorage.getItem(keys[j])) || {}).savedAt || 0; } catch (e) {}
        meta.push({ k: keys[j], t: t });
      }
      meta.sort(function (a, b) { return a.t - b.t; });
      var extra = keys.length - KEEP_STATES;
      for (var m = 0; m < extra && m < meta.length; m++) localStorage.removeItem(meta[m].k);
    } catch (e) {}
  }

  function saveState() {
    if (!state.game) return;
    var g = state.game;
    store('sudoku:state:' + g.id, JSON.stringify({
      puzzle: g.puzzle.join(''),
      solution: g.solution.join(''),
      values: g.values.join(''),
      notes: g.notes.join(','),
      hinted: g.hinted,
      mistakes: g.mistakes,
      hintsUsed: g.hintsUsed,
      seconds: g.seconds,
      done: g.done,
      lost: !!g.lost,
      retries: g.retries || 0,
      savedAt: Date.now()
    }));
    pruneStates('sudoku:state:' + g.id);
  }

  function saveStateSoon() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveState, 400);
  }

  function loadState(id) {
    var raw = store('sudoku:state:' + id);
    if (!raw) return null;
    try {
      var s = JSON.parse(raw);
      if (!s || !s.puzzle || s.puzzle.length !== 81) return null;
      return {
        id: id,
        puzzle: s.puzzle.split('').map(Number),
        solution: s.solution.split('').map(Number),
        values: s.values.split('').map(Number),
        notes: s.notes ? s.notes.split(',').map(Number) : new Array(81).fill(0),
        hinted: s.hinted || {},
        mistakes: s.mistakes || 0,
        hintsUsed: s.hintsUsed || 0,
        seconds: s.seconds || 0,
        done: !!s.done,
        lost: !!s.lost,
        retries: s.retries || 0
      };
    } catch (e) { return null; }
  }

  /* ---------- أدوات عرض ---------- */
  function d(n) {
    var s = String(n);
    if (state.digits === 'lat') return s;
    return s.replace(/[0-9]/g, function (c) { return AR[+c]; });
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m >= 60) {
      var h = Math.floor(m / 60);
      return d(h) + ':' + d(pad2(m % 60)) + ':' + d(pad2(s));
    }
    return d(pad2(m)) + ':' + d(pad2(s));
  }

  function todayKey() {
    var now = new Date();
    return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  }

  function dateLabel() {
    try {
      return new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    } catch (e) { return todayKey(); }
  }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  /* ---------- بناء الشبكة ---------- */
  function buildBoard() {
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 81; i++) {
      var b = document.createElement('button');
      b.className = 'cell';
      b.type = 'button';
      b.dataset.i = i;
      b.dataset.r = Math.floor(i / 9);
      b.dataset.c = i % 9;
      b.setAttribute('role', 'gridcell');
      var v = document.createElement('span');
      v.className = 'v';
      var notes = document.createElement('span');
      notes.className = 'notes';
      for (var k = 0; k < 9; k++) notes.appendChild(document.createElement('span'));
      b.appendChild(v);
      b.appendChild(notes);
      frag.appendChild(b);
    }
    el.board.appendChild(frag);
  }

  function buildPad() {
    for (var v = 1; v <= 9; v++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.v = v;
      b.innerHTML = '<span class="n"></span><span class="left"></span>';
      el.pad.appendChild(b);
    }
  }

  function cells() { return el.board.children; }

  /* ---------- رسم الحالة ---------- */
  function paint() {
    var g = state.game;
    if (!g) return;
    var sel = state.selected;
    var selVal = sel >= 0 ? g.values[sel] : 0;
    var selR = sel >= 0 ? Math.floor(sel / 9) : -1;
    var selC = sel >= 0 ? sel % 9 : -1;
    var selB = sel >= 0 ? Math.floor(selR / 3) * 3 + Math.floor(selC / 3) : -1;

    var counts = new Array(10).fill(0);

    for (var i = 0; i < 81; i++) {
      var cell = cells()[i];
      var val = g.values[i];
      var r = Math.floor(i / 9), c = i % 9, b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      if (val) counts[val]++;

      var cls = 'cell';
      if (g.puzzle[i] !== 0) cls += ' given';
      if (g.hinted[i]) cls += ' hinted';
      if (sel >= 0 && i !== sel) {
        if (r === selR || c === selC || b === selB) cls += ' unit';
        if (selVal && val === selVal) cls += ' same';
      }
      if (i === sel) cls += ' sel';
      if (val && val !== g.solution[i]) cls += ' bad';
      cell.className = cls;

      var vEl = cell.firstChild;
      var txt = val ? d(val) : '';
      if (vEl.textContent !== txt) vEl.textContent = txt;

      var nEl = cell.lastChild;
      if (val) {
        if (nEl.dataset.on === '1') { nEl.dataset.on = '0'; nEl.innerHTML = ''; for (var k = 0; k < 9; k++) nEl.appendChild(document.createElement('span')); }
      } else {
        var mask = g.notes[i] || 0;
        if (mask) {
          if (nEl.dataset.on !== '1') {
            nEl.innerHTML = '';
            for (var j = 0; j < 9; j++) nEl.appendChild(document.createElement('span'));
            nEl.dataset.on = '1';
          }
          for (var n = 0; n < 9; n++) {
            var sp = nEl.children[n];
            var t = (mask & (1 << n)) ? d(n + 1) : '';
            if (sp.textContent !== t) sp.textContent = t;
          }
        } else if (nEl.dataset.on === '1') {
          nEl.dataset.on = '0';
          nEl.innerHTML = '';
          for (var q = 0; q < 9; q++) nEl.appendChild(document.createElement('span'));
        }
      }
    }

    // لوحة الأرقام: عدّاد المتبقي وتشطيب الأرقام المكتملة
    for (var p = 0; p < 9; p++) {
      var btn = el.pad.children[p];
      var digit = p + 1;
      btn.querySelector('.n').textContent = d(digit);
      var left = 9 - counts[digit];
      btn.querySelector('.left').textContent = left > 0 ? d(left) : '';
      btn.classList.toggle('done', left <= 0);
    }

    el.timer.textContent = fmtTime(g.seconds);
    el.mistakes.textContent = d(g.mistakes) + '/' + d(MISTAKE_LIMIT);
    el.hudMistakes.classList.toggle('is-bad', g.mistakes >= MISTAKE_LIMIT - 1);
    var leftHints = Math.max(0, HINTS_MAX - g.hintsUsed);
    el.hintsLeft.textContent = d(leftHints);
    el.hudHints.classList.toggle('is-low', leftHints === 0);
    el.btnHint.disabled = leftHints === 0;
    el.btnUndo.disabled = state.undo.length === 0;
    el.btnNotes.classList.toggle('on', state.notesMode);
    el.btnNotes.setAttribute('aria-pressed', state.notesMode ? 'true' : 'false');
    el.btnDigits.textContent = state.digits === 'ar' ? '123' : '١٢٣';
    el.subtitle.textContent = 'لغز اليوم · ' + LEVEL_LABEL[state.level] + ' · ' + dateLabel();

    for (var L = 0; L < 4; L++) {
      var lvl = LEVELS[L];
      el.levels.children[L].setAttribute('aria-selected', lvl === state.level ? 'true' : 'false');
    }
  }

  /* ---------- اللعب ---------- */
  function startGame(id, kind, seed) {
    var saved = loadState(id);
    var g;
    if (saved) {
      g = saved;
    } else {
      var p = Sudoku.generate(state.level, seed);
      g = {
        id: id,
        kind: kind,
        seed: seed,
        puzzle: p.puzzle,
        solution: p.solution,
        values: p.puzzle.slice(),
        notes: new Array(81).fill(0),
        hinted: {},
        mistakes: 0,
        lost: false,
        retries: 0,
        hintsUsed: 0,
        seconds: 0,
        done: false
      };
    }
    g.kind = kind;
    g.seed = seed;
    store('sudoku:last', id);
    state.game = g;
    state.selected = -1;
    state.undo = [];
    state.notesMode = false;
    el.win.hidden = true;
    el.lose.hidden = true;
    setRetryLabel();
    startClock();
    paint();
    if (g.done) showWin(true);
    else if (g.lost) { stopClock(); showLose(true); }
  }

  function dailyGame() {
    var id = 'daily:' + todayKey() + ':' + state.level;
    startGame(id, 'daily', 'daily-' + todayKey() + '-' + state.level);
  }

  function randomGame() {
    var seed = 'r' + Date.now() + '-' + Math.floor(Math.random() * 99999);
    startGame('random:' + seed + ':' + state.level, 'random', seed);
  }

  // عند الفتح: كمّل آخر لعبة لسه مخلصتش، وإلا افتح لغز النهاردة
  function resumeLast() {
    var last = store('sudoku:last');
    if (last) {
      var parts = last.split(':');
      var kind = parts[0];
      var lvl = parts[parts.length - 1];
      var saved = loadState(last);
      if (saved && !saved.done && LEVELS.indexOf(lvl) >= 0) {
        if (kind === 'random') {
          state.level = lvl;
          startGame(last, 'random', last.slice(7, last.lastIndexOf(':')));
          return;
        }
        if (kind === 'daily' && parts[1] === todayKey()) {
          state.level = lvl;
          startGame(last, 'daily', 'daily-' + parts[1] + '-' + lvl);
          return;
        }
      }
    }
    dailyGame();
  }

  function startClock() {
    stopClock();
    state.lastTick = Date.now();
    state.tickTimer = setInterval(function () {
      var g = state.game;
      if (!g || g.done) return;
      var now = Date.now();
      var delta = Math.round((now - state.lastTick) / 1000);
      if (delta <= 0) return;
      state.lastTick = now;
      g.seconds += delta;
      el.timer.textContent = fmtTime(g.seconds);
      if (g.seconds % 10 === 0) saveState();
    }, 1000);
  }

  function stopClock() {
    if (state.tickTimer) clearInterval(state.tickTimer);
    state.tickTimer = null;
  }

  function peers(i) {
    var r = Math.floor(i / 9), c = i % 9;
    var br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
    var out = [];
    for (var k = 0; k < 9; k++) {
      out.push(r * 9 + k);
      out.push(k * 9 + c);
    }
    for (var rr = br; rr < br + 3; rr++) {
      for (var cc = bc; cc < bc + 3; cc++) out.push(rr * 9 + cc);
    }
    return out;
  }

  function pushUndo(i) {
    var g = state.game;
    state.undo.push({ i: i, v: g.values[i], n: g.notes[i], h: !!g.hinted[i] });
    if (state.undo.length > 40) state.undo.shift();
  }

  function selectCell(i) {
    var g = state.game;
    if (!g || g.done || g.lost) return;
    state.selected = i;
    paint();
  }

  function inputDigit(v) {
    var g = state.game;
    if (!g || g.done || g.lost) return;
    var i = state.selected;
    if (i < 0 || g.puzzle[i] !== 0) { toast('اختار خانة فاضية الأول'); return; }

    if (state.notesMode) {
      if (g.values[i] !== 0) return;
      pushUndo(i);
      g.notes[i] = (g.notes[i] || 0) ^ (1 << (v - 1));
      paint(); saveStateSoon();
      return;
    }

    pushUndo(i);
    g.values[i] = v;
    g.notes[i] = 0;
    delete g.hinted[i];

    // الخطأ بيتحسب على الرقم الغلط بس — الملاحظات والتلميح مش أخطاء
    if (v !== g.solution[i]) {
      g.mistakes++;
      paint(); saveStateSoon();
      if (g.mistakes >= MISTAKE_LIMIT) { endWithLoss(); return; }
      checkWin();
      return;
    }

    var ps = peers(i);
    for (var k = 0; k < ps.length; k++) {
      g.notes[ps[k]] &= ~(1 << (v - 1));
    }
    paint(); saveStateSoon();
    checkWin();
  }

  function eraseCell() {
    var g = state.game;
    if (!g || g.done || g.lost) return;
    var i = state.selected;
    if (i < 0 || g.puzzle[i] !== 0) return;
    if (g.values[i] === 0 && !g.notes[i]) return;
    pushUndo(i);
    g.values[i] = 0;
    g.notes[i] = 0;
    delete g.hinted[i];
    paint(); saveStateSoon();
  }

  function undo() {
    var g = state.game;
    if (!g || g.lost || !state.undo.length) return;
    var u = state.undo.pop();
    g.values[u.i] = u.v;
    g.notes[u.i] = u.n;
    if (u.h) g.hinted[u.i] = true; else delete g.hinted[u.i];
    state.selected = u.i;
    paint(); saveStateSoon();
  }

  function hint() {
    var g = state.game;
    if (!g || g.done || g.lost) return;
    if (g.hintsUsed >= HINTS_MAX) { toast('مفيش تلميحات باقية في اللغز ده'); return; }
    var empty = [];
    for (var i = 0; i < 81; i++) {
      if (g.values[i] !== g.solution[i]) empty.push(i);
    }
    if (!empty.length) return;
    var target = (state.selected >= 0 && g.values[state.selected] !== g.solution[state.selected]) ? state.selected : empty[Math.floor(Math.random() * empty.length)];
    g.values[target] = g.solution[target];
    g.notes[target] = 0;
    g.hinted[target] = true;
    g.hintsUsed++;
    state.selected = target;
    paint(); saveStateSoon();
    checkWin();
  }

  function checkWin() {
    var g = state.game;
    for (var i = 0; i < 81; i++) {
      if (g.values[i] !== g.solution[i]) return;
    }
    g.done = true;
    stopClock();
    saveState();
    showWin(false);
  }

  function showWin(silent) {
    var g = state.game;
    el.winTime.textContent = fmtTime(g.seconds);
    el.winMistakes.textContent = d(g.mistakes);
    el.winHints.textContent = d(g.hintsUsed);
    var perfect = g.mistakes === 0 && g.hintsUsed === 0;
    el.winTitle.textContent = perfect ? 'كامل من غير غلطة' : 'خلصت اللغز';
    el.winSub.textContent = perfect
      ? 'شغل نظيف، ولا خطأ ولا تلميح.'
      : (g.mistakes === 0 ? 'ولا خطأ واحد. الوقت ' + fmtTime(g.seconds) : 'المرة الجاية أقل أخطاء.');
    el.win.hidden = false;
  }

  function endWithLoss() {
    var g = state.game;
    if (!g) return;
    g.lost = true;
    stopClock();
    saveState();
    paint();
    showLose(false);
  }

  function showLose() {
    var g = state.game;
    el.loseTime.textContent = fmtTime(g.seconds);
    el.loseMistakes.textContent = d(g.mistakes) + '/' + d(MISTAKE_LIMIT);
    el.loseRetries.textContent = d(g.retries || 0);
    setRetryLabel();
    el.lose.hidden = false;
  }

  function setRetryLabel() {
    el.loseRetry.textContent = REWARDED_ADS_ENABLED ? 'شاهد إعلان' : 'فرصة تانية';
    el.loseNote.textContent = REWARDED_ADS_ENABLED
      ? 'إعلان قصير، وبعدها تكمّل نفس اللغز بـ٣ أخطاء جداد.'
      : 'بترجّعلك ٣ أخطاء جداد وتكمّل نفس اللغز.';
  }

  // نقطة الإعلان المكافئ: لما REWARDED_ADS_ENABLED يبقى true،
  // اربط SDK الإعلانات هنا ورجّع true لو المشاهد خلّص الإعلان.
  function showRewardedAd() {
    return new Promise(function (resolve) { resolve(true); });
  }

  function requestExtraChance() {
    var g = state.game;
    if (!g || !g.lost) return;
    if (!REWARDED_ADS_ENABLED) { grantExtraChance(); return; }
    showRewardedAd().then(function (ok) {
      if (ok) grantExtraChance();
      else toast('الإعلان مكملش — جرّب تاني');
    });
  }

  function grantExtraChance() {
    var g = state.game;
    g.mistakes = 0;
    g.lost = false;
    g.retries = (g.retries || 0) + 1;
    el.lose.hidden = true;
    startClock();
    paint();
    saveState();
    toast('٣ أخطاء جداد — كمّل');
  }

  function shareText() {
    var g = state.game;
    var lines = [
      'سودوكو — لغز ' + dateLabel() + ' (' + LEVEL_LABEL[state.level] + ')',
      (g.done ? 'خلصته في ' : 'وقت لحد دلوقتي ') + fmtTime(g.seconds) + ' · أخطاء ' + d(g.mistakes) + ' · تلميحات ' + d(g.hintsUsed),
      location.origin + location.pathname
    ];
    return lines.join('\n');
  }

  function share() {
    var text = shareText();
    if (navigator.share) {
      navigator.share({ title: 'سودوكو', text: text }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('اتنسخ النص — الصقه في أي مكان'); },
        function () { toast('مش قادر أنسخ، جرّب تاني'); });
      return;
    }
    toast('المشاركة مش متاحة على المتصفح ده');
  }

  /* ---------- التثبيت ---------- */
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  }

  function refreshInstall() {
    el.btnInstall.hidden = isStandalone();
  }

  function installSteps() {
    var ua = navigator.userAgent;
    var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/.test(ua);
    if (isIOS) {
      el.sheetHint.textContent = 'من سفاري على الآيفون أو الآيباد:';
      return [
        'دوس على زرار المشاركة (المربع اللي فيه سهم لفوق).',
        'اختار «إضافة إلى الشاشة الرئيسية».',
        'دوس «إضافة» — هتلاقي الأيقونة على الشاشة.'
      ];
    }
    if (isAndroid) {
      el.sheetHint.textContent = 'من كروم على الأندرويد:';
      return [
        'دوس على النقط الثلاثة (⋮) فوق على اليمين.',
        'اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».',
        'أكّد «تثبيت».'
      ];
    }
    el.sheetHint.textContent = 'من كروم أو إيدج على الكمبيوتر:';
    return [
      'دوس على أيقونة التثبيت (شاشة صغيرة فيها سهم) في شريط العنوان.',
      'أو من القائمة (⋮) اختار «تثبيت سودوكو».',
      'التطبيق هيفتح في نافذة لوحده.'
    ];
  }

  function openInstallSheet() {
    var steps = installSteps();
    el.sheetSteps.innerHTML = '';
    for (var i = 0; i < steps.length; i++) {
      var li = document.createElement('li');
      li.textContent = steps[i];
      el.sheetSteps.appendChild(li);
    }
    el.sheet.hidden = false;
  }

  function doInstall() {
    if (state.deferredPrompt) {
      var prompt = state.deferredPrompt;
      state.deferredPrompt = null;
      prompt.prompt();
      prompt.userChoice.then(function (res) {
        if (res && res.outcome === 'accepted') {
          toast('اتثبّت — دوّر على الأيقونة على الشاشة');
          refreshInstall();
        }
      }).catch(function () {});
      return;
    }
    openInstallSheet();
  }

  /* ---------- ربط الأحداث ---------- */
  function bind() {
    el.board.addEventListener('click', function (e) {
      var cell = e.target.closest ? e.target.closest('.cell') : null;
      if (!cell) return;
      selectCell(+cell.dataset.i);
    });

    el.pad.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-v]') : null;
      if (!b) return;
      inputDigit(+b.dataset.v);
    });

    el.levels.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-level]') : null;
      if (!b) return;
      state.level = b.dataset.level;
      store('sudoku:level', state.level);
      dailyGame();
    });

    el.btnNotes.addEventListener('click', function () {
      state.notesMode = !state.notesMode;
      paint();
    });
    el.btnErase.addEventListener('click', eraseCell);
    el.btnUndo.addEventListener('click', undo);
    el.btnHint.addEventListener('click', hint);
    el.btnNew.addEventListener('click', randomGame);
    el.btnShare.addEventListener('click', share);
    el.winShare.addEventListener('click', share);
    el.winNew.addEventListener('click', randomGame);
    el.loseRetry.addEventListener('click', requestExtraChance);
    el.loseNew.addEventListener('click', randomGame);
    el.btnDigits.addEventListener('click', function () {
      state.digits = state.digits === 'ar' ? 'lat' : 'ar';
      store('sudoku:digits', state.digits);
      paint();
    });

    el.btnInstall.addEventListener('click', doInstall);
    el.sheetClose.addEventListener('click', function () { el.sheet.hidden = true; });
    el.sheet.addEventListener('click', function (e) { if (e.target === el.sheet) el.sheet.hidden = true; });

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      state.deferredPrompt = e;
      refreshInstall();
    });
    window.addEventListener('appinstalled', function () {
      state.deferredPrompt = null;
      refreshInstall();
      toast('اتثبّت — هتلاقيه على الشاشة الرئيسية');
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) saveState();
    });
    window.addEventListener('pagehide', saveState);

    document.addEventListener('keydown', function (e) {
      var g = state.game;
      if (!g || g.done) return;
      if (e.key >= '1' && e.key <= '9') { inputDigit(+e.key); e.preventDefault(); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') { eraseCell(); e.preventDefault(); return; }
      if (e.key === 'n' || e.key === 'N' || e.key === 'م') { state.notesMode = !state.notesMode; paint(); return; }
      if (e.key === 'h' || e.key === 'H') { hint(); return; }
      if (e.key === 'z' && (e.ctrlKey || e.metaKey)) { undo(); return; }
      var i = state.selected;
      if (i < 0) return;
      var r = Math.floor(i / 9), c = i % 9;
      if (e.key === 'ArrowLeft') { selectCell(r * 9 + Math.max(0, c - 1)); e.preventDefault(); }
      if (e.key === 'ArrowRight') { selectCell(r * 9 + Math.min(8, c + 1)); e.preventDefault(); }
      if (e.key === 'ArrowUp') { selectCell(Math.max(0, r - 1) * 9 + c); e.preventDefault(); }
      if (e.key === 'ArrowDown') { selectCell(Math.min(8, r + 1) * 9 + c); e.preventDefault(); }
    });
  }

  /* ---------- التشغيل ---------- */
  function init() {
    state.digits = store('sudoku:digits') || 'ar';
    var savedLevel = store('sudoku:level');
    state.level = LEVELS.indexOf(savedLevel) >= 0 ? savedLevel : 'easy';

    buildBoard();
    buildPad();
    bind();
    refreshInstall();
    resumeLast();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  }

  init();
})();
