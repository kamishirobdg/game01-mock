// O-176（デザイン・2026-12-06）：種族の肖像と紋を画面に添える飾り（a 案「肖像つきの個人盤」）。
// 画面の機能・規則には触らず、描き直しのあとに DOM へ絵を足すだけ（css/portrait.css が置き方を決める）。
//   個人ボード：左に縦長の肖像の札（下に紋と種族名）／他プレイヤーの行：丸い顔／上の手番順：紋
// 絵＝../illustrations/species_<種族>_tall.jpg・species_<種族>.png・emblem_<種族>.png（Gemini で作った s171・s172・s245・s234・紋 s109）
(function () {
  var NAME = { '光翼類': 'wing', '九腕知性体': 'arm', '万列協和衆': 'ant', '群泳双盤': 'manta' };
  var LABEL = { wing: '光翼類', arm: '九腕知性体', ant: '万列協和衆', manta: '群泳双盤' };
  var ART = '../illustrations/';
  function img(src, cls) { var i = document.createElement('img'); i.className = cls; i.alt = ''; i.decoding = 'sync'; /* 描き直しのたびに作り直すので、読み込み済みの絵がその場で出るように（O-126 と同じ） */ i.src = ART + src; return i; }
  function players() {
    var P = {};
    document.querySelectorAll('.panel.others .orow').forEach(function (r) { var m = r.textContent.match(/P(\d)（([^・）]+)/); if (m && NAME[m[2]]) P[+m[1] - 1] = NAME[m[2]]; });
    document.querySelectorAll('.panel.player h3').forEach(function (h) { var m = h.textContent.match(/P(\d)（([^）]+)）/); if (m && NAME[m[2]]) P[+m[1] - 1] = NAME[m[2]]; });
    return P;
  }
  function apply() {
    var P = players();
    // 個人ボード：縦長の肖像の札
    document.querySelectorAll('.panel.player').forEach(function (pn) {
      var h = pn.querySelector('.phead h3'); var m = h && h.textContent.match(/P(\d)（([^）]+)）/); var k = m && NAME[m[2]]; if (!k) return;
      var card = pn.querySelector(':scope > .ptport');
      if (card && card.getAttribute('data-sp') === k) return;
      if (card) card.remove();
      card = document.createElement('div'); card.className = 'ptport'; card.setAttribute('data-sp', k);
      var nm = document.createElement('div'); nm.className = 'ptname'; var b = document.createElement('b'); b.textContent = LABEL[k];
      nm.appendChild(img('emblem_' + k + '.png', 'ptemb')); nm.appendChild(b);
      card.appendChild(img('species_' + k + '_tall.jpg', 'ptimg')); card.appendChild(nm);
      pn.insertBefore(card, pn.firstChild); pn.classList.add('hasport');
    });
    // 他プレイヤーの行：丸い顔
    document.querySelectorAll('.panel.others .orow').forEach(function (r) {
      var m = r.textContent.match(/P(\d)（([^・）]+)/); var k = m && NAME[m[2]]; if (!k) return;
      var f = r.querySelector(':scope > .ptface'); if (f && f.getAttribute('data-sp') === k) return; if (f) f.remove();
      f = img('species_' + k + '.png', 'ptface'); f.setAttribute('data-sp', k); r.insertBefore(f, r.firstChild);
    });
    // 上の手番順：紋
    document.querySelectorAll('#hdr .order .chip').forEach(function (c) {
      var m = c.textContent.match(/P(\d)/); var k = m && P[+m[1] - 1]; if (!k) return;
      var e = c.querySelector(':scope > .ptchip'); if (e && e.getAttribute('data-sp') === k) return; if (e) e.remove();
      e = img('emblem_' + k + '.png', 'ptchip'); e.setAttribute('data-sp', k); c.insertBefore(e, c.firstChild);
    });
  }
  var t = 0;
  function watch() { var app = document.getElementById('app'), hdr = document.getElementById('hdr'); var mo = new MutationObserver(function () { apply(); }); /* 2026-12-06 開発（公開の前の確かめ）：30ms 遅らせると、描き直しのたびに肖像の札が一度消えて個人ボードが左右・上下にずれた（AI の手ごとのちらつき）。MutationObserver の中で付ければ画面に描かれる前に済む（付けた分の変化で 1 回だけ呼び直されるが、data-sp が同じなら何もしない） */ [app, hdr].forEach(function (n) { if (n) mo.observe(n, { childList: true, subtree: true }); }); apply(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
