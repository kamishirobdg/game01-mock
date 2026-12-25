// O-57 の続き（デザイン・2026-12-07）：盤の表示の補い。規則・機能には触らず、見た目と読みやすさだけ（css/board_extra.css が置き方を決める）。
//   1 詳細の札：盤の段・枠・カードにマウスを載せると、名前・効果の記号（切らずに全部）・全文の札を出す（ブラウザの小さな title の代わり）
//   2 「いつ」の凡例：形質の見出しの右に（配置 3-B）、効果の行の頭の印（即時・収入時・永続・終了時＝O-195・O-197・O-204）の意味を並べる
//   3 恩寵の面は中央に寄せるので、開く前の恩寵をたたむ（<html data-grace>）のをやめて広げた形で出す（神託の有無にかかわらず）
// 描き直しのあとに足すものは MutationObserver の中でその場で付ける（遅らせると一度消えた画面が出てちらつく・O-176 の公開の知らせ）
(function () {
  var root = document.documentElement;
  var onBoard = function () { return root.hasAttribute('data-board'); };

  // ---------- 2 「いつ」の凡例 ----------
  var WHEN = [['now', '!', '即時'], ['inc', '#ico-income', '収入時'], ['perm', '∞', '永続'], ['end', '#ico-flag', '終了時']]; // O-195（ユーザー 2026-12-07）：即時・収入時・永続にそろえる。「このラウンド」（神託の印）は盤のどこにも出さないので凡例にも載せない（O-197）。「開始時」（種族の特性の印）も盤には出ない＝種族を選ぶ画面だけなので載せない（O-204）
  var NS = 'http://www.w3.org/2000/svg';
  function badge(c, g) {
    var b = document.createElement('span'); b.className = 'fxw w-' + c;
    if (g.charAt(0) === '#') { var s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'wi'); var u = document.createElementNS(NS, 'use'); u.setAttribute('href', g); s.appendChild(u); b.appendChild(s); }
    else b.textContent = g;
    return b;
  }
  function legend() {
    var pn = document.querySelector('#app .grid .col.shared:not(.tpick) .tgrid'); pn = pn && pn.parentElement; if (!pn || pn.querySelector(':scope > .whenlg')) return;
    var d = document.createElement('div'); d.className = 'whenlg'; d.setAttribute('aria-label', '効果の行の頭の印');
    WHEN.forEach(function (w) { var i = document.createElement('span'); i.className = 'wl'; i.appendChild(badge(w[0], w[1])); var t = document.createElement('span'); t.textContent = w[2]; i.appendChild(t); d.appendChild(i); });
    pn.appendChild(d);
  }

  // ---------- 3 恩寵は中央に出すので、たたまない ----------
  function graceOpen() {
    if (!onBoard()) return;
    if (document.querySelector('#app .panel.excl .sgroup > .glabel') && root.getAttribute('data-grace') !== 'open') root.setAttribute('data-grace', 'open');
  }

  function apply() { if (!onBoard()) return; legend(); graceOpen(); }

  // ---------- 1 詳細の札 ----------
  var SEL = '.lane .node, .lane .slot.starstep, .ogrid .ocard, .owned .ocard, .owned .fxtag, .tgrid .tcard, .panel.excl .slot, .panel.shared2 .slot, .oracle .orc'; // .owned .fxtag＝特殊器官（O-206）
  var cur = null, tip = null, tmr = 0;
  var DELAY = 700; // 載せたまま 0.7 秒で出す（なぞるだけでは出ない・O-189）
  var fine = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : { matches: true };
  function ownText(n) { var s = ''; n.childNodes.forEach(function (c) { if (c.nodeType === 3) s += c.textContent; }); return s.trim() || n.textContent.trim(); } // 痕跡などの絵の読み上げ名は入れない
  function nameOf(el, full) {
    var n = el.querySelector(':scope > b, :scope > .pname, :scope > .node-lv');
    var t = n ? ownText(n) : el.matches('.fxtag') ? ownText(el) : ''; // 特殊器官の札は名前が札の字そのもの（O-206）
    if (!t || /^Lv\d/.test(t)) { var lane = el.closest('.lane'); var lb = lane && lane.querySelector('.lane-lbl'); if (lb) t = lb.textContent.trim() + ' ' + (t || ''); }
    return t || full.split(/[\n：]/)[0];
  }
  function hide() { clearTimeout(tmr); if (tip) tip.remove(); tip = null; if (cur && cur.isConnected && cur.dataset.dtitle != null) cur.setAttribute('title', cur.dataset.dtitle); cur = null; }
  function show(el) {
    var full = el.dataset.dtitle || ''; if (!full) return;
    var d = document.createElement('div'); d.className = 'dcard'; d.setAttribute('role', 'tooltip');
    var orc = el.matches('.oracle .orc') && full.match(/^(R\d)　(.+?)　(.+)$/); // 神託の札：「R2　神託：進出　文」を見出しと文に（O-193）
    if (orc) full = orc[3];
    var h = document.createElement('div'); h.className = 'dhd'; h.textContent = orc ? orc[1] + ' ' + orc[2] : nameOf(el, full); d.appendChild(h);
    var track = el.matches('.lane .node, .lane .slot.starstep'); // O-189：トラックの段は記号が盤にそのまま見えているので、札は文の説明だけ
    var fx = track ? [] : [].slice.call(el.querySelectorAll('.fx, .picto')).filter(function (x) { return !x.parentElement.closest('.fx, .picto'); });
    if (fx.length) { var w = document.createElement('div'); w.className = 'dfx'; fx.forEach(function (x) { var c = x.cloneNode(true); c.querySelectorAll('.fxmore').forEach(function (m) { m.remove(); }); w.appendChild(c); }); d.appendChild(w); }
    var tx = document.createElement('div'); tx.className = 'dtx';
    var lines = full.split('\n');
    // 1 行目：「名前：説明」なら説明だけを残す（O-189・段や枠の説明が消えていた）。「：」の無い 1 行目は名前なので省く
    if (!orc && !el.matches('.fxtag')) { var k = lines[0].indexOf('：'); lines[0] = k >= 0 ? lines[0].slice(k + 1) : ''; } // 特殊器官の札の title は文だけ（名前を含まない）
    if (track) lines = lines.reduce(function (a, ln, i) { return a.concat(i === 0 ? ln.split(/(?:／(?=[強弱]：))|。(?=.)/) : [ln]); }, []); // 強／弱・文ごとに行を分ける
    lines.forEach(function (ln, i) { ln = ln.trim(); if (!ln || ln === '開始') return; var p = document.createElement('div'); p.textContent = ln; if (/^×/.test(ln)) p.className = 'dng'; else if (/^(コスト|.+が\d+に達すると)/.test(ln)) p.className = 'dsub'; else if (track && /^[強弱]：/.test(ln)) { p.className = 'dsw'; } tx.appendChild(p); });
    if (!tx.children.length && !fx.length) return;
    d.appendChild(tx);
    document.body.appendChild(d); tip = d;
    var r = el.getBoundingClientRect(), dw = d.offsetWidth, dh = d.offsetHeight, vw = innerWidth, vh = innerHeight;
    var x = r.right + 10; if (x + dw > vw - 8) x = r.left - 10 - dw; if (x < 8) x = Math.max(8, Math.min(vw - dw - 8, r.left));
    var y = Math.max(8, Math.min(vh - dh - 8, r.top + r.height / 2 - dh / 2));
    d.style.left = x + 'px'; d.style.top = y + 'px';
  }
  document.addEventListener('mouseover', function (ev) {
    if (!onBoard() || !fine.matches) return;
    var el = ev.target && ev.target.closest ? ev.target.closest(SEL) : null;
    if (el && !el.closest('#app .grid')) el = null;
    if (el === cur) return;
    hide(); if (!el) return;
    var t = el.getAttribute('title'); if (t == null && el.dataset.dtitle == null) return;
    if (t != null) { el.dataset.dtitle = t; el.removeAttribute('title'); } // ブラウザの小さな title は出さない（札が代わりに出す）
    cur = el; tmr = setTimeout(function () { if (cur === el && el.isConnected) show(el); }, DELAY);
  }, true);
  document.addEventListener('mousedown', hide, true);
  window.addEventListener('scroll', hide, true);

  function watch() {
    var app = document.getElementById('app');
    var mo = new MutationObserver(function () { apply(); if (cur && !cur.isConnected) hide(); });
    if (app) mo.observe(app, { childList: true, subtree: true });
    new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['data-board', 'data-grace'] });
    apply();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
