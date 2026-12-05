/* O-57：グラフィックボード（盤の表示）。共用の場（進化トラック・枠・器官・形質）を 1 枚の盤の形に並べる。
   ?board=1（盤）／?board=0（一覧）。選んだ表示は端末に記憶（g01_board＝1／0。何も無ければ一覧）。
   並べ替えるのは見た目だけ＝今の画面の部品（押せる枠・カード・title の全文）をそのまま使い、css/board.css で配置する。規則・数値・記号の中身には触らない。
   盤は見た目 B「生命」の上に作ってあるので、盤にしている間は見た目を B にそろえる（一覧に戻すと元の見た目に戻る）。
   <head> で css より先に読み、<html data-board="1"> を付ける（一覧のときは属性なし＝board.css は何も当たらない）。 */
(function () {
  'use strict';
  var KEY = 'g01_board', W = 1872, H = 960, MINZ = .6, on = false; // O-59：どの幅でも盤を出す。狭い画面では MINZ（字が読める倍率）より縮めず、盤の中を横に送る
  try {
    var q = new URLSearchParams(location.search).get('board');
    if (q === '1' || q === '0') { on = q === '1'; localStorage.setItem(KEY, q); }
    else on = localStorage.getItem(KEY) === '1';
  } catch (e) { }
  var root = document.documentElement, skinWas = null;
  // 盤の案（2026-11-30・地・枠・飾り・素材の 3 案＝css/board_theme.css）：?bdtheme=bio／tech／stone で選び、?bdtheme=0 で今の盤に戻す（端末に記憶 g01_bdtheme）
  var THEMES = [['flat', '簡素', '絵の質感を消して色だけ（既定・O-176）'], ['flat2', '方眼', '簡素＋パネルに薄い方眼・トラックの段を交互に（O-176）'], ['', '今', '今の盤'], ['bio', '生体', '案 1：細胞の網と脈の地・骨の縁'], ['tech', '機械', '案 2：星図の地・金属の縁と青い括弧'], ['stone', '石版', '案 3：化石を彫った石の地・金の縁']], theme = '';
  function setTheme(v, keep) { theme = /^(bio|tech|stone|flat|flat2)$/.test(v) ? v : (v === '' || v === '0' ? '' : 'flat'); if (theme) root.setAttribute('data-bdtheme', theme); else root.removeAttribute('data-bdtheme'); if (!keep) try { localStorage.setItem('g01_bdtheme', theme || '0'); } catch (e) { }
    [].forEach.call(document.querySelectorAll('.bdthemetog button'), function (b) { b.className = b.getAttribute('data-v') === theme ? 'on' : ''; }); }
  try { var tq = new URLSearchParams(location.search).get('bdtheme'); if (tq !== null) setTheme(tq); else setTheme(localStorage.getItem('g01_bdtheme') || 'flat', true); /* O-176：既定は簡素（記憶なし＝flat・「今」を選んだ人は '0' で覚える） */ } catch (e) { }
  // 恩寵枠（開く前）は小さくたたんでおく。見出しを押すと広げる／たたむ（端末に記憶 g01_grace＝1 で広げたまま）
  var GKEY = 'g01_grace', graceOpen = false; try { graceOpen = localStorage.getItem(GKEY) === '1'; } catch (e) { }
  function applyGrace() { if (graceOpen) root.setAttribute('data-grace', 'open'); else root.removeAttribute('data-grace'); }
  document.addEventListener('click', function (ev) { var t = ev.target; if (!on || !t || !t.closest || !t.closest('.panel.excl .glabel')) return; graceOpen = !graceOpen; try { localStorage.setItem(GKEY, graceOpen ? '1' : '0'); } catch (e) { } applyGrace(); });
  applyGrace();
  // 特殊器官はふだん出さず、器官の場の右上のボタンで重ねて出す（端末に記憶 g01_sporgan＝1 で出したまま）。画面は描き直すたびに作り直されるので、器官の場が現れたらボタンを置き直す
  var SKEY = 'g01_sporgan', spOpen = false; try { spOpen = localStorage.getItem(SKEY) === '1'; } catch (e) { }
  function applySp() { if (spOpen) root.setAttribute('data-sporgan', 'open'); else root.removeAttribute('data-sporgan'); }
  function placeSp() {
    if (!on) return; var f = document.querySelector('#app .panel.ofieldp'); if (!f || f.querySelector(':scope > .sptog')) return;
    var o = f.querySelector(':scope > .owned'); if (!o) return;
    var hd = o.querySelector(':scope > b'), m = hd && /残り\s*(\d+)/.exec(hd.textContent || '');
    var b = document.createElement('button'); b.type = 'button'; b.className = 'sptog'; b.title = '特殊器官（代謝 Lv4 に達した順に 1 枚）を出す／しまう';
    b.appendChild(document.createTextNode('特殊器官')); if (m) { var n = document.createElement('i'); n.textContent = m[1]; b.appendChild(n); }
    b.addEventListener('click', function () { spOpen = !spOpen; try { localStorage.setItem(SKEY, spOpen ? '1' : '0'); } catch (e) { } applySp(); });
    f.appendChild(b);
  }
  applySp();
  // O-94：形質の板の効果の行が板からはみ出すときだけ詰める（fit1＝間隔を詰める → まだはみ出せば fit2＝字と記号を一回り小さく → fit3＝右端まで使い値札の余白も詰める → fit4＝さらに一回り小さく〔O-100〕・board.css の 24）。並びと記号はそのまま
  var fitPend = false;
  function fitRows() {
    fitPend = false; if (!on) return;
    var rows = [].slice.call(document.querySelectorAll('.tgrid > .tcard > .fx')), over = function (f) { return f.clientWidth > 0 && f.scrollWidth > f.clientWidth + 1; };
    rows.forEach(function (f) { f.classList.remove('fit1', 'fit2', 'fit3', 'fit4', 'fit5'); });
    rows.filter(over).forEach(function (f) { f.classList.add('fit1'); });
    rows.filter(function (f) { return f.classList.contains('fit1') && over(f); }).forEach(function (f) { f.classList.add('fit2'); });
    rows.filter(function (f) { return f.classList.contains('fit2') && over(f); }).forEach(function (f) { f.classList.add('fit3'); });
    rows.filter(function (f) { return f.classList.contains('fit3') && over(f); }).forEach(function (f) { f.classList.add('fit4'); }); // O-100：多様（強）
    rows.filter(function (f) { return f.classList.contains('fit4') && over(f); }).forEach(function (f) { f.classList.add('fit5'); }); // O-102：多様の 4 段（分類の紋を隠して左端から）
  }
  // O-100：神託の札（ui.js の renderOracle・O-101 から恩寵の場所）は「R1：文」の形。盤ではラウンドの番号を丸にして札の左に置くので、文の頭の「：」だけ外す（字の中身はそのまま）
  function trimOracle() { if (!on) return; [].forEach.call(document.querySelectorAll('.panel.excl .sgroup.oraface > .oracle > .orc > b'), function (b) { var t = b.nextSibling; if (t && t.nodeType === 3 && t.data.charAt(0) === '：') t.data = t.data.slice(1); }); }
  function schedFit() { if (fitPend || !on) return; fitPend = true; var run = function () { if (fitPend) fitRows(); }; (window.requestAnimationFrame || setTimeout)(run); setTimeout(run, 200); } // O-102：画面に映っていないとき requestAnimationFrame が止まり詰め損ねることがあるので、setTimeout でも走らせる（先に走った方だけ）
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedFit);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', schedFit); window.addEventListener('load', schedFit); window.addEventListener('resize', schedFit); // O-100：字や画面の大きさが後から変わったときも詰め直す（読み込みの順で詰め損ねることがあった）
  if (window.MutationObserver) new MutationObserver(function () { placeSp(); trimOracle(); schedFit(); }).observe(document.documentElement, { childList: true, subtree: true });
  function active() { return on; }
  // 盤は 1872×960 で設計してあり、画面に合わせて全体を拡大・縮小する（幅に合わせ、縦に収まらなければ 9 割まで縮める）
  function fit() {
    if (!active()) return;
    var app = document.getElementById('app'); var w = (app && app.clientWidth) || window.innerWidth;
    var hd = document.getElementById('hdr'); var wf = (w - 24) / W, hf = (window.innerHeight - Math.min((hd && hd.offsetHeight) || 0, 170) - 34) / H; // ヘッダが伸びても（AI の手の一覧など）盤の大きさは変えない
    root.style.setProperty('--bz', String(Math.max(MINZ, Math.max(Math.min(wf, hf), wf * .9)).toFixed(4)));
  }
  function apply() {
    if (active()) {
      root.setAttribute('data-board', '1');
      if (window.G1Skin && window.G1Skin.get() !== 'b') { if (skinWas === null) skinWas = window.G1Skin.get(); root.setAttribute('data-skin', 'b'); }
      fit();
    } else {
      root.removeAttribute('data-board');
      if (skinWas !== null && window.G1Skin) { var s = window.G1Skin.get(); if (s) root.setAttribute('data-skin', s); else root.removeAttribute('data-skin'); skinWas = null; }
    }
  }
  function set(v) { on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { } apply(); }
  // ヘッダ右上（見た目の切り替えの左）に置く切り替え（表示：一覧／盤）。after＝切り替えた後に呼ぶ（画面の描き直し）
  function toggle(after) {
    var wrap = document.createElement('span'); wrap.className = 'skintog boardtog'; wrap.title = '表示（一覧／盤）'; // O-66：ボタンの字で分かるので「表示」の字は書かない
    var box = document.createElement('span'); box.className = 'vtog';
    [[false, '一覧', '今の一覧の画面'], [true, '盤', '共用の場を 1 枚の盤の形に並べる（狭い画面では横に送って見る）']].forEach(function (k) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = k[1]; b.title = k[2]; if (k[0] === on) b.className = 'on';
      b.addEventListener('click', function () { set(k[0]); if (typeof after === 'function') after(); });
      box.appendChild(b);
    });
    wrap.appendChild(box); if (typeof after === 'function') window.G1Board.rerender = after;
    if (on) { // 盤の案の切り替え（盤のときだけ・見比べ用・2026-11-30）。描き直しは要らない（属性だけ）
      var tb = document.createElement('span'); tb.className = 'vtog bdthemetog';
      THEMES.forEach(function (k) { var b = document.createElement('button'); b.type = 'button'; b.textContent = k[1]; b.title = k[2]; b.setAttribute('data-v', k[0]); if (k[0] === theme) b.className = 'on'; b.addEventListener('click', function () { setTheme(k[0]); }); tb.appendChild(b); });
      wrap.appendChild(tb);
    }
    if (active()) (window.requestAnimationFrame || setTimeout)(fit); // ヘッダの高さが決まってから合わせ直す
    return wrap;
  }
  window.addEventListener('resize', fit);
  document.addEventListener('DOMContentLoaded', fit);
  apply();
  // on()＝盤で描くか（ui.js が器官の場と形質プールを両方出す・記号の表示にそろえるために見る）
  window.G1Board = { on: active, set: set, toggle: toggle, fit: fit, rerender: null };
})();
