/* game01 デジタルモック — 描き直しを「変わった所だけ」にする（2026-12-25）
   ui.js は手のたびに画面の木を丸ごと作る。前はそれをそのまま入れ替えていたので、3〜5 千の要素の見た目の計算が毎回走っていた（PC で 0.1〜0.25 秒・携帯はその数倍）。
   ここでは作った木と今の木を、大きなまとまり → 中のまとまり の順に見比べ、同じ所はそのまま残し、違うまとまりだけ入れ替える。
   ・見比べるのは「作ったときの姿」（outerHTML）。後から足された物（portrait.js の肖像・board_extra.js の凡例・詰めの印など）は数えず、そのまま残す
   ・動作（クリックなど）は bind で要素に持たせる。残した要素には、新しく作った側の動作を移す＝いつも今の局面の動作になる（data-on は動作を持つ要素の印） */
(function (G) {
  'use strict';
  function onBub(ev) { const m = this.__on, f = m && m[ev.type]; if (f) return f.call(this, ev); }
  function onCap(ev) { const m = this.__on, f = m && m[ev.type + '!']; if (f) return f.call(this, ev); }
  function listen(el, k) { const cap = k.endsWith('!'); el.addEventListener(cap ? k.slice(0, -1) : k, cap ? onCap : onBub, cap); }
  function bind(el, type, fn, capture) { const k = type + (capture ? '!' : ''), m = el.__on || (el.__on = {}); if (!(k in m)) { listen(el, k); el.setAttribute('data-on', (el.getAttribute('data-on') || '') + k + ' '); } m[k] = fn; }

  const SMALL = 1600; // これより短いまとまりは中を見ず、違えば丸ごと入れ替える
  // 作ったときの姿を控える：__s＝姿・__c＝中のまとまり（大きいときだけ）・__a＝属性（同じ）・__k＝種類
  function note(n) {
    if (n.nodeType !== 1) { n.__s = '#' + n.nodeValue; n.__k = '#'; n.__c = null; return; }
    n.__s = n.outerHTML; n.__k = n.nodeName + '.' + (n.getAttribute('class') || '').split(' ', 1)[0] + '=' + (n.getAttribute('data-slot') || ''); n.__c = null; if (n.__s.length < SMALL) return;
    const a = n.__a = {}; n.getAttributeNames().forEach(k => { a[k] = n.getAttribute(k); }); const c = n.__c = []; for (let k = n.firstChild; k; k = k.nextSibling) { note(k); c.push(k); }
  }
  const alive = (o) => o.__c.filter(k => k.parentNode === o); // 作ったときの子のうち、今も残っている物
  const ons = (x) => { const l = x.nodeType === 1 ? [...x.querySelectorAll('[data-on]')] : []; if (x.__on) l.unshift(x); return l; };
  // 同じ姿：動作だけ新しい方に替える（data-on の並びも同じ）
  function adopt(o, n) { if (o.nodeType !== 1 || n.__s.indexOf('data-on') < 0) return; const a = ons(o), b = ons(n); for (let i = 0; i < b.length; i++) a[i].__on = b[i].__on; }
  const tok = (s) => (s || '').split(/\s+/).filter(Boolean);
  function patch(o, n) { // 同じ種類の大きなまとまり：属性と中の並びを n の姿に
    const oa = o.__a, na = n.__a;
    for (const k in na) if (oa[k] !== na[k]) { if (k === 'class') { const was = tok(oa.class), now = tok(na.class); was.forEach(c => { if (!now.includes(c)) o.classList.remove(c); }); now.forEach(c => { if (!was.includes(c)) o.classList.add(c); }); } else o.setAttribute(k, na[k]); }
    for (const k in oa) if (!(k in na)) { if (k === 'class') tok(oa.class).forEach(c => o.classList.remove(c)); else o.removeAttribute(k); }
    if (n.__on) { Object.keys(n.__on).forEach(k => { if (!o.__on || !(k in o.__on)) listen(o, k); }); o.__on = n.__on; } else if (o.__on) o.__on = Object.keys(o.__on).reduce((r, k) => { r[k] = null; return r; }, {});
    o.__c = children(o, alive(o), n.__c); o.__s = n.__s; o.__a = na; o.__k = n.__k;
  }
  function children(o, oc, nc) { // 前と後ろの同じ所は触らない → 残りは、同じ姿の物を使い回し・同じ種類の大きなまとまりは中を直し・ほかは新しい物に入れ替える
    let p = 0, e = 0; const lim = Math.min(oc.length, nc.length);
    while (p < lim && oc[p].__s === nc[p].__s) { adopt(oc[p], nc[p]); p++; }
    while (e < lim - p && oc[oc.length - 1 - e].__s === nc[nc.length - 1 - e].__s) { adopt(oc[oc.length - 1 - e], nc[nc.length - 1 - e]); e++; }
    const mo = oc.slice(p, oc.length - e), mn = nc.slice(p, nc.length - e), head = oc.slice(0, p), tail = oc.slice(oc.length - e); if (!mo.length && !mn.length) return oc;
    const later = new Map(); mn.forEach(n => later.set(n.__s, (later.get(n.__s) || 0) + 1)); const mid = [];
    mn.forEach(n => { later.set(n.__s, later.get(n.__s) - 1); let k = mo.findIndex(x => x.__s === n.__s); if (k >= 0) { const x = mo.splice(k, 1)[0]; adopt(x, n); mid.push(x); return; } k = n.__c ? mo.findIndex(x => x.__c && x.__k === n.__k && !(later.get(x.__s) > 0)) : -1; if (k < 0) { mid.push(n); return; } const x = mo.splice(k, 1)[0]; patch(x, n); mid.push(x); });
    let last = p ? head[p - 1] : null; const next = () => { for (let k = last ? last.nextSibling : o.firstChild; k; k = k.nextSibling) if (k.__s !== undefined && !mo.includes(k)) return k; return null; };
    mid.forEach(x => { const c = next(); if (c !== x) o.insertBefore(x, c || (last ? last.nextSibling : null)); last = x; }); mo.forEach(x => x.remove());
    return head.concat(mid, tail);
  }
  // root の中身を next の中身に。keep＝前に描いた物を残して直す（false なら丸ごと入れ替え）
  function apply(root, next, keep) {
    const nc = [...next.childNodes]; nc.forEach(note);
    if (keep && root.__c) root.__c = children(root, alive(root), nc); else { root.replaceChildren(...nc); root.__c = nc; }
  }
  // 描いた後で 1 つを別の物に替えるとき（絵が無かったときの枠など）。控えも替えないと、次の描き直しで両方残る
  function swap(a, b) { const p = a.parentNode; a.replaceWith(b); if (!p || !p.__c) return; const i = p.__c.indexOf(a); if (i >= 0) { note(b); p.__c[i] = b; } }
  // 確かめ用：今の画面が、今作った木と同じ姿・同じ動作の持ち方か（後から足された物と、詰めの印などを除いて比べる）
  const ADD = '.ptport, .ptface, .ptchip, .whenlg, .sptog, .noart', CLS = ['fit1', 'fit2', 'fit3', 'fit4', 'fit5', 'hasport', 'lastmove'];
  function plain(x) { const c = x.cloneNode(true); c.querySelectorAll(ADD).forEach(k => { if (!k.matches('.noart') || !k.closest('.ocard, .tcard')) k.remove(); }); [c, ...c.querySelectorAll('*')].forEach(k => { CLS.forEach(z => k.classList.remove(z)); if (k.dataset && k.dataset.dtitle !== undefined) { k.setAttribute('title', k.dataset.dtitle); k.removeAttribute('data-dtitle'); } if (k.nodeName === 'DETAILS') k.removeAttribute('open'); if (k.matches('.orc > b')) { const t = k.nextSibling; if (t && t.nodeType === 3) t.data = t.data.replace(/^：/, ''); } const a = k.getAttributeNames().sort().map(n => [n, n === 'class' ? tok(k.getAttribute(n)).sort().join(' ') : k.getAttribute(n)]); a.forEach(([n]) => k.removeAttribute(n)); a.forEach(([n, v]) => { if (n !== 'class' || v) k.setAttribute(n, v); }); }); return c.innerHTML; }
  function check(root, next) { const a = plain(root), b = plain(next); const bad = []; if (a !== b) { let i = 0; while (i < a.length && a[i] === b[i]) i++; bad.push(`画面 …${a.slice(Math.max(0, i - 120), i + 80)}… ≠ 作り直し …${b.slice(Math.max(0, i - 40), i + 80)}…`); } root.querySelectorAll('[data-on]').forEach(x => { const w = tok(x.getAttribute('data-on')); if (!x.__on || !w.every(k => x.__on[k])) bad.push('動作が無い ' + x.outerHTML.slice(0, 80)); }); return bad; }
  G.Patch = { bind, apply, swap, check };
})(window.G1);
