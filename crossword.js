/* كلمات متقاطعة — واجهة اللعبة (بدون أي مكتبات) */
(function () {
  'use strict';

  var AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  var HINTS_MAX = 3;
  var EPOCH = '2026-12-25';               // أول يوم نزل فيه اللغز
  var PUZZLES = (window.CW_PUZZLES || []).slice();

  /* ---------- أدوات صغيرة ---------- */
  function d(n) {
    var s = String(n), o = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      o += (ch >= '0' && ch <= '9') ? AR[+ch] : ch;
    }
    return o;
  }
  function pad2(n) { return ('0' + n).slice(-2); }
  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return d(pad2(m)) + ':' + d(pad2(s));
  }
  // نوحّد شكل الحروف للمقارنة: الهمزات والألف المقصورة والتاء المربوطة
  var NORM = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ة': 'ه', 'ى': 'ي', 'ؤ': 'و', 'ئ': 'ي' };
  function norm(ch) {
    if (!ch) return '';
    ch = ch.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');
    var last = ch.charAt(ch.length - 1);
    return NORM[last] || last;
  }
  function sameLetter(a, b) {
    var x = norm(a), y = norm(b);
    return !!x && x === y;
  }
  function ymd(dt) { return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()); }
  function parseDay(s) {
    var p = String(s).split('-');
    return new Date(+p[0], (+p[1]) - 1, +p[2], 12, 0, 0);
  }
  function dayDiff(a, b) { return Math.round((parseDay(b) - parseDay(a)) / 86400000); }
  function dateLabel(s) {
    var dt = parseDay(s);
    try {
      return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' }).format(dt);
    } catch (e) {
      return d(dt.getDate()) + ' / ' + d(dt.getMonth() + 1);
    }
  }

  /* ---------- اختيار اللغز ---------- */
  var params = new URLSearchParams(location.search);
  var today = ymd(new Date());
  var mode = 'daily';
  var dateStr = today;
  var pracNum = parseInt(params.get('p'), 10);
  var puzzleIndex = 0;

  if (pracNum > 0 && pracNum <= PUZZLES.length) {
    mode = 'practice';
    puzzleIndex = pracNum - 1;
  } else {
    var dayParam = params.get('d');
    if (/^\d{4}-\d{2}-\d{2}$/.test(dayParam || '')) dateStr = dayParam;
    if (dayDiff(EPOCH, dateStr) < 0) dateStr = EPOCH;
    if (dayDiff(dateStr, today) < 0) dateStr = today;
    var diff = dayDiff(EPOCH, dateStr);
    puzzleIndex = ((diff % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
  }

  var P = PUZZLES[puzzleIndex];
  var SIZE = P ? P.s : 11;
  var STORE_KEY = 'cw:' + (mode === 'practice' ? 'p' + puzzleIndex : dateStr);

  /* ---------- الحالة ---------- */
  var state = { letters: {}, hinted: {}, hints: 0, elapsed: 0, done: false };

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return;
      state.letters = s.letters || {};
      state.hinted = s.hinted || {};
      state.hints = s.hints | 0;
      state.elapsed = s.elapsed | 0;
      state.done = !!s.done;
    } catch (e) {}
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function readState(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }

  /* ---------- بناء النموذج ---------- */
  var cells = {};      // 'r,c' → { r, c, ch, num, dirs:{ A:slot, D:slot } }
  var slots = [];      // كل الكلمات مرتّبة بالرقم
  var order = [];      // ترتيب التنقل بين الأسئلة

  function build() {
    for (var i = 0; i < P.w.length; i++) {
      var w = P.w[i];
      var dir = w[0], r = w[1], c = w[2], answer = w[3], clue = w[4], num = w[5];
      var slot = { num: num, dir: dir, r: r, c: c, answer: answer, clue: clue, len: answer.length, cells: [] };
      for (var j = 0; j < answer.length; j++) {
        var rr = dir === 'A' ? r : r + j;
        var cc = dir === 'A' ? c - j : c;
        var k = rr + ',' + cc;
        var cell = cells[k];
        if (!cell) {
          cell = { r: rr, c: cc, ch: answer.charAt(j), num: 0, dirs: {} };
          cells[k] = cell;
        }
        cell.dirs[dir] = slot;
        slot.cells.push(cell);
      }
      slots.push(slot);
    }
    for (var s = 0; s < slots.length; s++) {
      var first = slots[s].cells[0];
      if (!first.num) first.num = slots[s].num;
    }
    slots.sort(function (x, y) { return x.num - y.num || (x.dir === 'A' ? -1 : 1); });
    order = slots.slice();
  }

  /* ---------- عناصر الصفحة ---------- */
  var el = {
    grid: document.getElementById('grid'),
    sub: document.getElementById('sub'),
    timer: document.getElementById('timer'),
    progress: document.getElementById('progress'),
    hintsLeft: document.getElementById('hintsLeft'),
    hudHints: document.getElementById('hudHints'),
    clueTag: document.getElementById('clueTag'),
    clueTxt: document.getElementById('clueTxt'),
    cluebarMain: document.getElementById('cluebarMain'),
    prevClue: document.getElementById('prevClue'),
    nextClue: document.getElementById('nextClue'),
    btnHint: document.getElementById('btnHint'),
    btnErase: document.getElementById('btnErase'),
    btnShare: document.getElementById('btnShare'),
    btnArchive: document.getElementById('btnArchive'),
    btnInstall: document.getElementById('btnInstall'),
    clues: document.getElementById('clues'),
    win: document.getElementById('win'),
    winTime: document.getElementById('winTime'),
    winWords: document.getElementById('winWords'),
    winHints: document.getElementById('winHints'),
    winSub: document.getElementById('winSub'),
    winShare: document.getElementById('winShare'),
    winClose: document.getElementById('winClose'),
    archSheet: document.getElementById('archiveSheet'),
    archList: document.getElementById('archList'),
    archClose: document.getElementById('archClose'),
    installSheet: document.getElementById('installSheet'),
    installSteps: document.getElementById('installSteps'),
    installHint: document.getElementById('installHint'),
    installClose: document.getElementById('installClose'),
    toast: document.getElementById('toast')
  };

  /* ---------- رسم الشبكة ---------- */
  function renderGrid() {
    el.grid.style.setProperty('--n', SIZE);
    var frag = document.createDocumentFragment();
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var cell = cells[r + ',' + c];
        var div = document.createElement('div');
        if (!cell) {
          div.className = 'cell block';
          frag.appendChild(div);
          continue;
        }
        div.className = 'cell';
        div.dataset.k = r + ',' + c;
        if (cell.num) {
          var sp = document.createElement('span');
          sp.className = 'num';
          sp.textContent = d(cell.num);
          div.appendChild(sp);
        }
        var inp = document.createElement('input');
        inp.type = 'text';
        inp.maxLength = 2;
        inp.autocomplete = 'off';
        inp.setAttribute('autocapitalize', 'off');
        inp.setAttribute('autocorrect', 'off');
        inp.setAttribute('spellcheck', 'false');
        inp.setAttribute('enterkeyhint', 'next');
        inp.setAttribute('inputmode', 'text');
        inp.setAttribute('aria-label', 'خانة ' + d(r + 1) + ' ، ' + d(c + 1));
        inp.value = state.letters[r + ',' + c] || '';
        div.appendChild(inp);
        cell.el = div;
        cell.input = inp;
        frag.appendChild(div);
      }
    }
    el.grid.innerHTML = '';
    el.grid.appendChild(frag);
  }

  /* ---------- الاختيار ---------- */
  var sel = { key: null, dir: 'A' };

  function slotOf(cell, dir) { return cell && cell.dirs[dir] ? cell.dirs[dir] : null; }

  function activeSlot() {
    var cell = sel.key ? cells[sel.key] : null;
    return slotOf(cell, sel.dir) || slotOf(cell, sel.dir === 'A' ? 'D' : 'A');
  }

  function paint() {
    var slot = activeSlot();
    for (var k in cells) {
      var cell = cells[k];
      cell.el.classList.remove('hl', 'sel', 'same');
    }
    if (slot) {
      for (var i = 0; i < slot.cells.length; i++) {
        var cc = slot.cells[i];
        if (cc !== cells[sel.key]) cc.el.classList.add('hl');
      }
    }
    if (sel.key && cells[sel.key]) {
      var cur = cells[sel.key];
      cur.el.classList.remove('hl');
      cur.el.classList.add('sel');
      // الخانات المشتركة مع الكلمة التانية بلون أفتح
      var other = slotOf(cur, sel.dir === 'A' ? 'D' : 'A');
      if (other) for (var j = 0; j < other.cells.length; j++) {
        var o = other.cells[j];
        if (!o.el.classList.contains('sel') && !o.el.classList.contains('hl')) o.el.classList.add('same');
      }
    }
    paintClueBar(slot);
    paintClueList(slot);
  }

  function paintClueBar(slot) {
    if (!slot) {
      el.clueTag.textContent = 'اختار خانة';
      el.clueTxt.textContent = 'دوس على أي خانة في الشبكة يظهرلك سؤالها';
      return;
    }
    el.clueTag.textContent = d(slot.num) + (slot.dir === 'A' ? ' أفقي' : ' رأسي') + ' · ' + d(slot.len) + ' حروف';
    el.clueTxt.textContent = slot.clue;
  }

  function paintClueList(slot) {
    var btns = el.clues.querySelectorAll('button[data-slot]');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var s = slots[+b.dataset.slot];
      if (isComplete(s)) b.classList.add('done'); else b.classList.remove('done');
      if (slot && s === slot) b.classList.add('active'); else b.classList.remove('active');
    }
  }

  function select(key, toggle, doFocus) {
    var cell = cells[key];
    if (!cell) return;
    if (sel.key === key && toggle) {
      var other = sel.dir === 'A' ? 'D' : 'A';
      if (cell.dirs[other]) sel.dir = other;
    } else if (sel.key !== key) {
      if (!cell.dirs[sel.dir]) sel.dir = cell.dirs.A ? 'A' : 'D';
    }
    sel.key = key;
    if (!cell.dirs[sel.dir]) sel.dir = cell.dirs.A ? 'A' : 'D';
    paint();
    if (doFocus !== false && cell.input && document.activeElement !== cell.input) {
      try { cell.input.focus({ preventScroll: true }); } catch (e) { cell.input.focus(); }
    }
  }

  function selectSlot(slot, preferEmpty, doFocus) {
    var target = null;
    for (var i = 0; i < slot.cells.length; i++) {
      var c = slot.cells[i];
      var v = state.letters[c.r + ',' + c.c] || '';
      if (!preferEmpty) { target = c; break; }
      if (!v) { target = c; break; }
    }
    if (!target) target = slot.cells[0];
    sel.dir = slot.dir;
    select(target.r + ',' + target.c, false, doFocus);
  }

  /* ---------- الحروف ---------- */
  function letterAt(cell) { return state.letters[cell.r + ',' + cell.c] || ''; }

  function isCorrect(cell) {
    var v = letterAt(cell);
    return !!v && sameLetter(v, cell.ch);
  }

  function isComplete(slot) {
    for (var i = 0; i < slot.cells.length; i++) if (!isCorrect(slot.cells[i])) return false;
    return true;
  }

  function setLetter(cell, letter, hinted) {
    var k = cell.r + ',' + cell.c;
    if (!letter) {
      delete state.letters[k];
      cell.input.value = '';
    } else {
      state.letters[k] = letter;
      cell.input.value = letter;
      if (hinted) state.hinted[k] = 1;
      else delete state.hinted[k];
    }
    refresh();
    save();
  }

  function refresh() {
    var done = 0;
    for (var k in cells) {
      var cell = cells[k];
      var v = state.letters[k] || '';
      cell.el.classList.toggle('bad', !!v && !sameLetter(v, cell.ch));
      cell.el.classList.toggle('hinted', !!state.hinted[k]);
    }
    for (var i = 0; i < slots.length; i++) if (isComplete(slots[i])) done++;
    el.progress.textContent = d(done) + '/' + d(slots.length);
    updateHud();
    paintClueList(activeSlot());
    if (done === slots.length && !state.done) win();
  }

  function updateHud() {
    el.hintsLeft.textContent = d(Math.max(0, HINTS_MAX - state.hints));
    el.hudHints.classList.toggle('is-low', state.hints >= HINTS_MAX);
    el.timer.textContent = fmtTime(state.elapsed);
  }

  function advance(cell) {
    var slot = slotOf(cell, sel.dir);
    if (!slot) return;
    var idx = slot.cells.indexOf(cell);
    for (var i = idx + 1; i < slot.cells.length; i++) {
      var c = slot.cells[i];
      if (!letterAt(c)) { select(c.r + ',' + c.c, false); return; }
    }
    // مفيش خانة فاضية بعده: نروح لأول خانة فاضية في الكلمة، ولو مفيش نقعد مكاننا
    for (var j = 0; j < slot.cells.length; j++) {
      var c2 = slot.cells[j];
      if (!letterAt(c2)) { select(c2.r + ',' + c2.c, false); return; }
    }
  }

  function move(dr, dc) {
    if (!sel.key) return;
    var cell = cells[sel.key];
    var r = cell.r + dr, c = cell.c + dc;
    for (var i = 0; i < SIZE * 2; i++) {
      var k = r + ',' + c;
      if (!cells[k]) {
        if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) return;
        r += dr; c += dc;
        continue;
      }
      if (dr === 0) sel.dir = 'A';
      if (dc === 0) sel.dir = 'D';
      select(k, false);
      return;
    }
  }

  /* ---------- الفوز ---------- */
  function win() {
    state.done = true;
    save();
    el.winTime.textContent = fmtTime(state.elapsed);
    el.winWords.textContent = d(slots.length);
    el.winHints.textContent = d(state.hints);
    el.winSub.textContent = state.hints === 0 ? 'من غير ولا تلميح' : 'خلصتها بـ ' + d(state.hints) + ' تلميح';
    el.win.hidden = false;
  }

  /* ---------- التلميح ---------- */
  function firstWrongCell() {
    for (var i = 0; i < slots.length; i++) {
      var s = slots[i];
      for (var j = 0; j < s.cells.length; j++) {
        if (!isCorrect(s.cells[j])) return s.cells[j];
      }
    }
    return null;
  }

  function useHint() {
    if (state.done) { toast('اللغز خلص خلاص'); return; }
    if (state.hints >= HINTS_MAX) { toast('التلميحات خلصت (' + d(HINTS_MAX) + ' في اللغز)'); return; }
    var cell = sel.key && !isCorrect(cells[sel.key]) ? cells[sel.key] : firstWrongCell();
    if (!cell) { toast('مفيش حاجة ناقصة'); return; }
    var key = cell.r + ',' + cell.c;
    setLetter(cell, cell.ch, true);
    state.hints++;
    updateHud();
    save();
    if (letterAt(cell)) {
      var slot = slotOf(cell, sel.dir) || slotOf(cell, sel.dir === 'A' ? 'D' : 'A');
      if (slot) advance(cell);
    }
    toast('اتكشف حرف — فاضلك ' + d(Math.max(0, HINTS_MAX - state.hints)) + ' تلميح');
  }

  /* ---------- المشاركة ---------- */
  function shareText() {
    var head = mode === 'practice'
      ? 'كلمات متقاطعة — لغز تمرين ' + d(puzzleIndex + 1)
      : 'كلمات متقاطعة — لغز ' + dateLabel(dateStr);
    var done = 0;
    for (var i = 0; i < slots.length; i++) if (isComplete(slots[i])) done++;
    var line = d(done) + '/' + d(slots.length) + ' كلمة · ' + fmtTime(state.elapsed) + ' · تلميحات ' + d(state.hints);
    return [head, line, location.origin + location.pathname].join('\n');
  }

  function share() {
    var text = shareText();
    if (navigator.share) {
      navigator.share({ title: 'كلمات متقاطعة', text: text }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('اتنسخ النص — الصقه في أي مكان'); },
        function () { toast('مش قادر أنسخ، جرّب تاني'); });
      return;
    }
    toast('المشاركة مش متاحة على المتصفح ده');
  }

  /* ---------- قايمة الأسئلة ---------- */
  function renderClues() {
    el.clues.innerHTML = '';
    var groups = [['A', 'أفقي'], ['D', 'رأسي']];
    for (var g = 0; g < groups.length; g++) {
      var dir = groups[g][0];
      var list = slots.filter(function (s) { return s.dir === dir; });
      var sec = document.createElement('section');
      var h = document.createElement('h2');
      h.textContent = groups[g][1] + ' (' + d(list.length) + ')';
      sec.appendChild(h);
      var ol = document.createElement('ol');
      for (var i = 0; i < list.length; i++) {
        var slot = list[i];
        var li = document.createElement('li');
        var b = document.createElement('button');
        b.dataset.slot = slots.indexOf(slot);
        var n = document.createElement('span');
        n.className = 'n';
        n.textContent = d(slot.num);
        var q = document.createElement('span');
        q.className = 'q';
        q.textContent = slot.clue;
        var len = document.createElement('span');
        len.className = 'len';
        len.textContent = d(slot.len);
        b.appendChild(n); b.appendChild(q); b.appendChild(len);
        b.addEventListener('click', function () {
          selectSlot(slots[+this.dataset.slot], true);
          el.grid.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
        li.appendChild(b);
        ol.appendChild(li);
      }
      sec.appendChild(ol);
      el.clues.appendChild(sec);
    }
  }

  /* ---------- الأرشيف ---------- */
  function archRow(opts) {
    var a = document.createElement('a');
    a.className = 'arch-row' + (opts.current ? ' cur' : '');
    a.href = opts.href;
    var lbl = document.createElement('span');
    lbl.className = 'lbl';
    lbl.textContent = opts.label;
    var meta = document.createElement('span');
    meta.className = 'meta';
    var m = document.createElement('span');
    m.textContent = opts.meta;
    meta.appendChild(m);
    if (opts.done) {
      var t = document.createElement('span');
      t.className = 'tick';
      t.textContent = 'تم ✓';
      meta.appendChild(t);
    }
    a.appendChild(lbl);
    a.appendChild(meta);
    return a;
  }

  function openArchive() {
    el.archList.innerHTML = '';

    var head1 = document.createElement('div');
    head1.className = 'arch-head';
    head1.textContent = 'لغز اليوم والأيام اللي فاتت';
    el.archList.appendChild(head1);

    var days = Math.max(0, dayDiff(EPOCH, today));
    for (var i = days; i >= 0; i--) {
      var ds = ymd(new Date(parseDay(EPOCH).getTime() + i * 86400000));
      var idx = i % PUZZLES.length;
      var st = readState('cw:' + ds);
      el.archList.appendChild(archRow({
        href: './crossword.html?d=' + ds,
        label: dateLabel(ds) + (i === days ? ' (النهاردة)' : ''),
        meta: d(PUZZLES[idx].w.length) + ' كلمة',
        done: !!(st && st.done),
        current: mode === 'daily' && ds === dateStr
      }));
    }

    var todayIdx = ((Math.max(0, dayDiff(EPOCH, today))) % PUZZLES.length);
    var head2 = document.createElement('div');
    head2.className = 'arch-head';
    head2.textContent = 'ألغاز جاهزة للتمرين';
    el.archList.appendChild(head2);

    for (var j = 0; j < PUZZLES.length; j++) {
      if (j === todayIdx) continue;
      var st2 = readState('cw:p' + j);
      el.archList.appendChild(archRow({
        href: './crossword.html?p=' + (j + 1),
        label: 'لغز ' + d(j + 1),
        meta: d(PUZZLES[j].w.length) + ' كلمة',
        done: !!(st2 && st2.done),
        current: mode === 'practice' && puzzleIndex === j
      }));
    }

    el.archSheet.hidden = false;
  }

  /* ---------- التثبيت ---------- */
  var deferredPrompt = null;
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  }
  function installSteps() {
    var ua = navigator.userAgent;
    var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/.test(ua);
    if (isIOS) {
      el.installHint.textContent = 'من سفاري على الآيفون أو الآيباد:';
      return ['دوس على زرار المشاركة (المربع اللي فيه سهم لفوق).', 'اختار «إضافة إلى الشاشة الرئيسية».', 'دوس «إضافة» — هتلاقي الأيقونة على الشاشة.'];
    }
    if (isAndroid) {
      el.installHint.textContent = 'من كروم على الأندرويد:';
      return ['دوس على النقط الثلاثة (⋮) فوق على اليمين.', 'اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».', 'أكّد «تثبيت».'];
    }
    el.installHint.textContent = 'من كروم أو إيدج على الكمبيوتر:';
    return ['دوس على أيقونة التثبيت (شاشة صغيرة فيها سهم) في شريط العنوان.', 'أو من القائمة (⋮) اختار «تثبيت».', 'التطبيق هيفتح في نافذة لوحده.'];
  }
  function doInstall() {
    if (deferredPrompt) {
      var p = deferredPrompt;
      deferredPrompt = null;
      p.prompt();
      p.userChoice.then(function (res) {
        if (res && res.outcome === 'accepted') toast('اتثبّت — دوّر على الأيقونة على الشاشة');
      }).catch(function () {});
      return;
    }
    var steps = installSteps();
    el.installSteps.innerHTML = '';
    for (var i = 0; i < steps.length; i++) {
      var li = document.createElement('li');
      li.textContent = steps[i];
      el.installSteps.appendChild(li);
    }
    el.installSheet.hidden = false;
  }

  /* ---------- تنبيه ---------- */
  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 2200);
  }

  /* ---------- ربط الأحداث ---------- */
  function bind() {
    el.grid.addEventListener('click', function (e) {
      var div = e.target.closest ? e.target.closest('.cell') : null;
      if (!div || !div.dataset.k) return;
      select(div.dataset.k, true);
    });

    el.grid.addEventListener('focusin', function (e) {
      var div = e.target.closest ? e.target.closest('.cell') : null;
      if (!div || !div.dataset.k) return;
      if (sel.key !== div.dataset.k) select(div.dataset.k, false);
    });

    el.grid.addEventListener('input', function (e) {
      var inp = e.target;
      if (!inp || inp.tagName !== 'INPUT') return;
      var div = inp.closest('.cell');
      var cell = cells[div.dataset.k];
      if (!cell) return;
      var raw = (inp.value || '').replace(/[^\u0621-\u064A]/g, '');
      if (!raw) { inp.value = letterAt(cell); return; }
      var ch = raw.charAt(raw.length - 1);
      var out = sameLetter(ch, cell.ch) ? cell.ch : ch;   // نعرض الحرف بالشكل الصحيح
      setLetter(cell, out, false);
      advance(cell);
    });

    el.grid.addEventListener('keydown', function (e) {
      var inp = e.target;
      if (!inp || inp.tagName !== 'INPUT') return;
      var div = inp.closest('.cell');
      var cell = cells[div.dataset.k];
      if (!cell) return;
      var k = e.key;
      if (k === 'Backspace') {
        e.preventDefault();
        if (letterAt(cell)) { setLetter(cell, '', false); return; }
        var slot = slotOf(cell, sel.dir);
        if (slot) {
          var idx = slot.cells.indexOf(cell);
          if (idx > 0) {
            var prev = slot.cells[idx - 1];
            select(prev.r + ',' + prev.c, false);
            setLetter(prev, '', false);
          }
        }
        return;
      }
      if (k === 'Delete') { e.preventDefault(); setLetter(cell, '', false); return; }
      if (k === 'ArrowLeft') { e.preventDefault(); move(0, 1); return; }
      if (k === 'ArrowRight') { e.preventDefault(); move(0, -1); return; }
      if (k === 'ArrowUp') { e.preventDefault(); move(-1, 0); return; }
      if (k === 'ArrowDown') { e.preventDefault(); move(1, 0); return; }
      if (k === 'Enter') {
        e.preventDefault();
        var slot2 = activeSlot();
        if (slot2) nextClue(1);
        return;
      }
    });

    el.btnHint.addEventListener('click', useHint);
    el.btnErase.addEventListener('click', function () {
      if (!sel.key) return;
      setLetter(cells[sel.key], '', false);
    });
    el.btnShare.addEventListener('click', share);
    el.winShare.addEventListener('click', share);
    el.winClose.addEventListener('click', function () { el.win.hidden = true; });
    el.btnArchive.addEventListener('click', openArchive);
    el.archClose.addEventListener('click', function () { el.archSheet.hidden = true; });
    el.archSheet.addEventListener('click', function (e) {
      if (e.target === el.archSheet) el.archSheet.hidden = true;
    });
    el.btnInstall.addEventListener('click', doInstall);
    el.installClose.addEventListener('click', function () { el.installSheet.hidden = true; });
    el.installSheet.addEventListener('click', function (e) {
      if (e.target === el.installSheet) el.installSheet.hidden = true;
    });

    el.cluebarMain.addEventListener('click', function () {
      var slot = activeSlot();
      if (slot) {
        var li = el.clues.querySelector('button[data-slot="' + slots.indexOf(slot) + '"]');
        if (li) li.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    });
    el.prevClue.addEventListener('click', function () { nextClue(-1); });
    el.nextClue.addEventListener('click', function () { nextClue(1); });

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      el.btnInstall.hidden = isStandalone();
    });
    window.addEventListener('appinstalled', function () {
      el.btnInstall.hidden = true;
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) save();
    });
  }

  function nextClue(step) {
    if (!order.length) return;
    var slot = activeSlot();
    var idx = slot ? order.indexOf(slot) : -1;
    var next = order[((idx + step) % order.length + order.length) % order.length];
    selectSlot(next, true);
  }

  /* ---------- الساعة ---------- */
  function startTimer() {
    setInterval(function () {
      if (state.done || document.hidden) return;
      state.elapsed++;
      updateHud();
      if (state.elapsed % 5 === 0) save();
    }, 1000);
  }

  /* ---------- التشغيل ---------- */
  function init() {
    if (!P) {
      el.grid.textContent = 'مفيش لغز';
      return;
    }
    load();
    build();
    renderGrid();
    renderClues();

    el.sub.textContent = mode === 'practice'
      ? 'لغز تمرين ' + d(puzzleIndex + 1)
      : 'لغز ' + dateLabel(dateStr);

    updateHud();
    el.btnInstall.hidden = isStandalone();
    bind();
    refresh();

    // أول خانة: أول كلمة أفقية
    var first = slots.filter(function (s) { return s.dir === 'A'; })[0] || slots[0];
    selectSlot(first, true, false);   // من غير ما نفتح الكيبورد لوحده أول ما الصفحة تفتح

    if (state.done) {
      el.winTime.textContent = fmtTime(state.elapsed);
      el.winWords.textContent = d(slots.length);
      el.winHints.textContent = d(state.hints);
      el.winSub.textContent = 'خلصت اللغز ده قبل كده';
      el.win.hidden = false;
    }
    startTimer();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  }

  init();
})();
