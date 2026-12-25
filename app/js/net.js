/* game01 デジタルモック — オンライン同期（Firebase Realtime Database）
   共有するのは「エントリ列」（セットアップ＋アクション＋アンドゥ）だけ。各端末は先頭から再生して状態を作る。
   rooms/{code}/meta   : { seed, mode, slots('v7'|'m4'), rules('v1'|'t1'), ext('none'|'x1'), undoMode, players:[{name,passive}], createdAt }
   rooms/{code}/seats  : { "0": {uid,name}, ... }   座席→端末
   rooms/{code}/entries: push({ ...entry, uid, ts })
   rooms/{code}/presence: { 接続ごとのキー: { uid, v, away } }  今つながっている端末（切れるとサーバが消す）。away＝画面を見ていない
   rooms/{code}/hook    : Discord のウェブフックの URL（番の知らせ。meta に入れない＝保存(JSON)に出ない）
   設定は js/config.js（window.G1_FIREBASE）。未設定ならオンライン機能は無効。 */
(function (G) {
  'use strict';
  const Net = { ready: false, uid: null, room: null, code: null, meta: null, seats: {}, entries: [], presence: {}, hook: null, connected: null, gone: false, onChange: null };
  const replay = G.replayer(); // 届いた手だけを足して再生する
  try { Net.uid = localStorage.getItem('g01_uid'); if (!Net.uid) { Net.uid = 'u' + Math.random().toString(36).slice(2, 10); localStorage.setItem('g01_uid', Net.uid); } } catch (e) { Net.uid = 'u' + Math.random().toString(36).slice(2, 10); }

  try { const qu = new URLSearchParams(location.search).get('uid'); if (qu && /^[A-Za-z0-9_-]{2,20}$/.test(qu)) Net.uid = 'u_' + qu; } catch (e) { } // O-48：検証用（同じブラウザの複数の窓を別の参加者として扱う ?uid=a ／ 保存はしない）
  // 部品（SDK）は使うときに読む。読めなくても 1 台での対局は止まらない
  const SDK = ['app', 'database'].map(k => `https://www.gstatic.com/firebasejs/10.12.0/firebase-${k}-compat.js`); let loading = null;
  const script = (src) => new Promise((ok, ng) => { const s = document.createElement('script'), t = setTimeout(() => bad(), 20000), bad = () => { clearTimeout(t); s.remove(); ng(new Error('オンラインにつながりません。通信を確かめてください')); }; s.src = src; s.onload = () => { clearTimeout(t); ok(); }; s.onerror = bad; document.head.appendChild(s); });
  function load() { if (window.firebase && window.firebase.database) return Promise.resolve(); if (!loading) loading = SDK.reduce((p, x) => p.then(() => script(x)), Promise.resolve()).catch(e => { loading = null; throw e; }); return loading; }
  const configured = () => { const c = window.G1_FIREBASE; return !!(c && c.databaseURL); };
  async function init() {
    if (Net.ready) return; if (!configured()) throw new Error('Firebase未設定（js/config.js を作成してください）'); await load();
    if (!firebase.apps.length) firebase.initializeApp(window.G1_FIREBASE); Net.db = firebase.database(); Net.ready = true;
  }
  function ref(path) { return Net.db.ref('rooms/' + Net.code + (path ? '/' + path : '')); }
  function genCode() { const s = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 5; i++) c += s[Math.floor(Math.random() * s.length)]; return c; }

  // seats を渡すと着席した状態で作る（続けてもう 1 卓）
  async function createRoom(meta, seats) { return join(await makeRoom(meta, seats)); }
  async function makeRoom(meta, seats) {
    await init();
    let code = genCode(); for (let i = 0; i < 5 && (await Net.db.ref('rooms/' + code + '/meta').get()).exists(); i++) code = genCode(); // 使われているコードは避ける
    meta = Object.assign({}, meta, { createdAt: Date.now(), host: Net.uid });
    await Net.db.ref('rooms/' + code).set({ meta, seats: seats || {}, entries: {} });
    return code;
  }
  // この端末の対局（meta と手の列）を新しいルームに写して入る。seats＝自分が着く席
  async function uploadGame(g, seats) {
    await init(); const sv = {}; (seats || []).forEach(i => { sv[i] = { uid: Net.uid, name: '' }; });
    const code = await makeRoom(Object.assign({ preAll: 0 }, g.meta), sv), at = Net.db.ref('rooms/' + code + '/entries'), up = {}; // preAll の無い保存（前の版の決まり）は 0 と書いて移す
    g.entries.forEach(e => { const x = Object.assign({}, e, { uid: Net.uid, ts: e.at || Date.now() }); delete x.id; up[at.push().key] = JSON.parse(JSON.stringify(x)); });
    await at.set(up); return join(code);
  }
  // 同じ設定・同じ席で次の卓を作って移る。ほかの人が先に作っていればそこへ入る（前の卓の meta.next に残る）
  async function nextRoom(seed) {
    const old = Net.db.ref('rooms/' + Net.code + '/meta/next'), had = await old.get(); if (had.exists()) return join(had.val());
    const m = Object.assign({}, Net.meta, { seed }); ['next', 'createdAt', 'startedAt', 'host'].forEach(k => delete m[k]);
    const code = await makeRoom(m, Net.seats), _h = Net.hook && await Net.db.ref('rooms/' + code + '/hook').set(Net.hook), r = await old.transaction(c => c || code), to = r.snapshot.val() || code;
    if (to !== code) Net.db.ref('rooms/' + code).remove().catch(() => { });
    return join(to);
  }
  async function join(code) {
    await init();
    code = String(code || '').toUpperCase().trim(); if (!/^[A-Z0-9]{1,12}$/.test(code)) throw new Error('ルームコードを入力してください');
    const snap = await Net.db.ref('rooms/' + code + '/meta').get(); if (!snap.exists()) throw new Error('そのルームは存在しません');
    leave();
    Net.code = code; Net.meta = snap.val(); Net.seats = {}; Net.entries = []; Net.presence = {}; Net.hook = null; Net.connected = null; Net.gone = false;
    const on = (r, f, kind) => { r.on('value', s => { if (Net.code !== code) return; f(s); fire(kind); }); return r; }; // kind＝'live' は席と接続（画面の描き直しだけ・まとめてよい）
    Net._refs = [
      on(ref('meta'), s => { const m = s.val(); if (m) Net.meta = m; else Net.gone = true; }), // 消されたルーム＝gone（画面が入口へ戻す）
      on(ref('seats'), s => { Net.seats = s.val() || {}; }, 'live'),
      on(ref('entries'), s => { const v = s.val() || {}; Net.entries = Object.keys(v).sort().map(k => Object.assign({ id: k }, v[k])); }, 'entries'),
      on(ref('presence'), s => { Net.presence = s.val() || {}; }, 'live'),
      on(ref('hook'), s => { Net.hook = s.val() || null; }, 'live'),
      on(Net.db.ref('.info/connected'), s => { const c = s.val() === true; if (c) enter(); else if (Net.connected === null) return; Net.connected = c; }, 'live'),
    ];
    try { localStorage.setItem('g01_room', code); } catch (e) { }
    return code;
  }
  // つながるたびに自分の接続を 1 件書く。切れたらサーバが消す
  function enter() { try { const me = ref('presence').push(); me.onDisconnect().remove(); me.set({ uid: Net.uid, v: G.VERSION || '', ...(document.hidden ? { away: true } : {}) }).catch(() => { }); Net._me = me; } catch (e) { Net._me = null; } }
  document.addEventListener('visibilitychange', () => { if (Net._me && Net.connected) Net._me.update({ away: document.hidden ? true : null }).catch(() => { }); });
  function leave() {
    (Net._refs || []).forEach(r => r.off()); Net._refs = null;
    if (Net._me) { try { Net._me.onDisconnect().cancel(); Net._me.remove().catch(() => { }); } catch (e) { } Net._me = null; }
    Net.code = null;
  }
  const isHere = (uid) => Object.values(Net.presence || {}).some(v => v && v.uid === uid); // その端末が今つながっているか
  const isWatching = (uid) => Object.values(Net.presence || {}).some(v => v && v.uid === uid && !v.away); // その人が今この卓の画面を見ているか
  async function setHook(url) { await ref('hook').set(url || null); }
  // 席を AI に任せる・戻す（席の持ち主はそのまま残る）
  async function setBot(i, on) { await ref('meta/bots').transaction(c => { const L = Object.values(c || {}).filter(x => x !== i); if (on) L.push(i); return L.sort((a, b) => a - b); }); }
  // AI を動かす接続を 1 つに決める：作った人の端末（窓が 2 つなら先の 1 つ）→ いなければ席に着いている人 → 見ているだけの人。'own'＝自分が作った人・'sub'＝代わり・null＝動かさない
  function botRole() {
    const P = Net.presence || {}, me = Net._me && Net._me.key, host = Net.meta && Net.meta.host; if (!me || !P[me]) return host === Net.uid ? 'own' : null;
    const ks = Object.keys(P).filter(k => P[k]).sort(), pick = (f) => ks.find(f); const su = seatUids();
    const k = pick(x => P[x].uid === host) || pick(x => su.includes(P[x].uid)) || ks[0]; return k !== me ? null : P[me].uid === host ? 'own' : 'sub';
  }
  const verNum = (v) => String(v || '').split('.').reduce((a, x) => a * 1000 + (parseInt(x, 10) || 0), 0);
  const newerVer = () => { const v = Object.values(Net.presence || {}).map(x => x && x.v).filter(Boolean).sort((a, b) => verNum(b) - verNum(a))[0]; return v && verNum(v) > verNum(G.VERSION) ? v : null; }; // 同じ卓に新しい版の人がいる
  // ルームごと削除（テストで作った部屋の片付け用。コードを知っている人なら誰でも消せる）
  async function deleteRoom(code) {
    await init();
    code = (code || '').toUpperCase().trim(); if (!code) throw new Error('ルームコードを入力してください');
    const r = Net.db.ref('rooms/' + code); const s = await r.child('meta').get(); if (!s.exists()) throw new Error('そのルームは存在しません');
    if (Net.code === code) leave();
    await r.remove();
  }
  Net.deleteRoom = deleteRoom;
  function fire(kind) { if (Net.onChange) Net.onChange(kind); }
  const seatRec = (name, did) => Object.assign({ uid: Net.uid, name: name || '' }, did ? { did } : {}); // did＝Discord のユーザー ID（番の知らせで呼ぶ）
  async function claimSeat(i, name, did) {
    const r = await ref('seats/' + i).transaction(cur => cur && cur.uid !== Net.uid ? undefined : seatRec(name, did)); // O-50：未入力は空（表示は P1〜P4）。2 人が同時に押しても先の 1 人だけ
    if (!r.committed) throw new Error('その席は使用中です');
  }
  async function setSeatName(i, name) { const cur = Net.seats[i]; if (cur && cur.uid === Net.uid) await ref('seats/' + i + '/name').set(name || ''); } // O-50：あとから名前を変える
  async function freeSeat(i) { await ref('seats/' + i).remove(); await setBot(i, false); } // AI に任せたまま戻らない人の席を空ける（ほかの人が座れる）
  async function setSeatDid(i, did) { const cur = Net.seats[i]; if (cur && cur.uid === Net.uid) await ref('seats/' + i + '/did').set(did || null); }
  async function releaseSeat(i) { const cur = Net.seats[i]; if (cur && cur.uid === Net.uid) await ref('seats/' + i).remove(); }
  function mySeats() { return Object.entries(Net.seats || {}).filter(([, v]) => v && v.uid === Net.uid).map(([k]) => +k); }
  function seatUids() { return Array.from(new Set(Object.values(Net.seats || {}).filter(Boolean).map(v => v.uid))); }
  // Firebase は undefined を含む値を拒否する（例：Li2 を持たないときの li2Res）→ JSON 経由で undefined のキーを落とす
  async function push(entry) { await ref('entries').push(JSON.parse(JSON.stringify(Object.assign({}, entry, { uid: Net.uid, ts: Date.now() })))); }
  async function setMeta(patch) { await ref('meta').update(patch); }

  // 承認モードの補助：undo要求に対する承認uid一覧
  function oksFor(entryId) { return Net.entries.filter(e => e.type === 'undoOk' && e.target === entryId).map(e => e.uid); }
  function otherUids(uid) { return seatUids().filter(u => u !== uid); }
  // O-50：席の名前（着席した人が入れた名前）を各席の表示名に。AI の席と未入力は meta のまま（P1〜P4）
  function metaNamed() { const m = Net.meta; if (!m || !Array.isArray(m.players)) return m; return Object.assign({}, m, { players: m.players.map((p, i) => { const s = Net.seats && Net.seats[i]; return s && s.name ? Object.assign({}, p, { name: s.name }) : p; }) }); }
  function rebuild() {
    if (!Net.meta) return null;
    return replay(G.metaCompat(metaNamed()), Net.entries, { otherUids, oks: oksFor }); // 2026-11-30：preAll の無いルーム（前の版で作った卓）は前の決まりで再生
  }

  Object.assign(Net, { init, load, configured, createRoom, join, leave, claimSeat, setSeatName, metaNamed, releaseSeat, mySeats, seatUids, push, setMeta, rebuild, oksFor, otherUids, isHere, isWatching, setHook, setBot, setSeatDid, freeSeat, botRole, newerVer, nextRoom, uploadGame });
  G.Net = Net;
})(window.G1);
