/* game01 デジタルモック — 対局のまわりの道具（2026-12-25）
   ・この端末の対局の控え（前の対局を上書きしない・新しい順に MAX 件）と、入ったルームの控え
   ・自分の番の知らせ（この画面を見ていないときだけ音・振動・通知）
   ・記録の時刻から、所要時間と 1 人ごとの考えた時間
   画面は ui.js。ここは DOM に触らない（node の test/session.js で確かめる） */
(function (G) {
  'use strict';
  const LS = (() => { try { const s = window.localStorage; s.setItem('g01_t', '1'); s.removeItem('g01_t'); return s; } catch (e) { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; } })(); // 保存を使えない窓でも止まらない（閉じるまで覚える）
  const read = (k, d) => { try { const v = JSON.parse(LS.getItem(k) || 'null'); return v === null ? d : v; } catch (e) { return d; } };

  // ---------- この端末の対局 ----------
  const IDX = 'g01_saves', PRE = 'g01_save_', OLD = 'game01_mock_v2', MAX = 12; // OLD＝前の版の 1 つだけの保存。今も最後の対局を同じ形で書く（前の版の画面や道具で開ける）
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function saves() { return read(IDX, []).filter(x => x && x.id).sort((a, b) => (b.at || 0) - (a.at || 0)); }
  // info＝一覧に出す物 { names, round, ended, rules, scores }。入りきらないときは古い控えから消して入れ直す
  function save(game, info) {
    if (!game.sid) game.sid = newId(); const txt = JSON.stringify(game); let L = saves().filter(x => x.id !== game.sid);
    L.unshift(Object.assign({ id: game.sid, at: Date.now() }, info)); const drop = (x) => { LS.removeItem(PRE + x.id); };
    while (L.length > MAX) drop(L.pop());
    for (; ;) {
      try { LS.setItem(OLD, txt); LS.setItem(PRE + game.sid, txt); LS.setItem(IDX, JSON.stringify(L)); return true; }
      catch (e) { if (L.length <= 1) return false; drop(L.pop()); }
    }
  }
  function load(id) { const g = read(PRE + id, null); if (g) g.sid = id; return g; }
  function removeSave(id) { LS.removeItem(PRE + id); LS.setItem(IDX, JSON.stringify(saves().filter(x => x.id !== id))); const o = read(OLD, null); if (o && o.sid === id) LS.removeItem(OLD); }
  // 前の版の保存（1 つだけ）を一覧に移す。describe(game)＝一覧に出す物を作る関数
  function migrate(describe) { const o = read(OLD, null); if (!o || o.sid || !o.meta || !Array.isArray(o.entries)) return; let info = null; try { info = describe(o); } catch (e) { } if (!info) return; const last = o.entries.map(e => e.at || 0).reduce((a, b) => Math.max(a, b), (o.meta || {}).startedAt || 0); if (save(o, info)) { const L = saves(), x = L.find(y => y.id === o.sid); if (x && last) { x.at = last; LS.setItem(IDX, JSON.stringify(L)); } } }

  // ---------- 入ったルーム ----------
  const ROOMS = 'g01_rooms', RMAX = 12;
  function rooms() { return read(ROOMS, []).filter(x => x && x.code).sort((a, b) => (b.at || 0) - (a.at || 0)); }
  function putRoom(code, info) { const L = rooms().filter(x => x.code !== code); L.unshift(Object.assign({ code, at: Date.now() }, info)); try { LS.setItem(ROOMS, JSON.stringify(L.slice(0, RMAX))); } catch (e) { } }
  function removeRoom(code) { try { LS.setItem(ROOMS, JSON.stringify(rooms().filter(x => x.code !== code))); } catch (e) { } }

  // ---------- 成績 ----------
  // 終わった対局を 1 件ずつ残す（控えとは別・この端末だけ）。1 件＝{ id, at, rules, ms, ps:[{ n 名前, s 種族, t 点, r 順位, b AI なら 1 }] }。同じ対局（id）は上書き
  const RES = 'g01_results', REMAX = 500;
  const results = () => read(RES, []).filter(x => x && x.id && Array.isArray(x.ps));
  function addResult(rec) { const had = results(), L = had.filter(x => x.id !== rec.id); L.push(rec); L.sort((a, b) => (b.at || 0) - (a.at || 0)); try { LS.setItem(RES, JSON.stringify(L.slice(0, REMAX))); } catch (e) { } return L.length > had.length; }
  function removeResult(id) { try { LS.setItem(RES, JSON.stringify(results().filter(x => x.id !== id))); } catch (e) { } }
  // 席ごとに数える。key(席)＝まとめる名前（null は数えない）→ { 名前: { n 回数, win 1 位の回数, avg 平均点, rank 平均順位 } }
  function tally(list, key) { const M = {}; list.forEach(g => g.ps.forEach(p => { const k = key(p); if (k === null || k === undefined) return; const x = M[k] || (M[k] = { n: 0, win: 0, sum: 0, rs: 0 }); x.n++; x.sum += p.t; x.rs += p.r; if (p.r === 1) x.win++; })); Object.values(M).forEach(x => { x.avg = x.sum / x.n; x.rank = x.rs / x.n; }); return M; }

  // ---------- Discord への知らせ ----------
  // ルームの人が入れたウェブフックへ、手を打った端末から送る。送り先は Discord のウェブフックの形だけを許す
  const HOOK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/, hookOk = (u) => HOOK.test(String(u || '')), didOk = (d) => /^\d{15,22}$/.test(String(d || ''));
  async function postHook(url, text, ids) {
    if (!hookOk(url)) throw new Error('Discord のウェブフックの URL ではありません'); const us = (ids || []).filter(didOk);
    let r; try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', body: JSON.stringify({ content: us.map(d => `<@${d}> `).join('') + text, allowed_mentions: { parse: [], users: us } }) }); } catch (e) { throw new Error('Discord につながりません'); }
    if (!r.ok) throw new Error(r.status === 404 || r.status === 401 ? 'このウェブフックは使えません（消されたか、URL が違います）' : `Discord に送れませんでした（${r.status}）`);
  }

  // ---------- 時間 ----------
  // 手の時刻（at）の並びから：所要＝始まりから終わりまで。人ごと＝前の手からその人の手までの合計（途中で長く離れた分 GAP を超える間は数えない＝日をまたぐ対局でも読める）
  const GAP = 30 * 60 * 1000;
  function times(entries, start, bots) {
    const per = {}; let prev = start || null, first = start || null, last = null, away = 0;
    (entries || []).forEach(e => { if (!e || !e.at) return; if (first === null) first = e.at; if (prev !== null) { const d = e.at - prev; if (d > 0 && d <= GAP) { if (e.pid !== undefined && e.pid !== null && !(bots || []).includes(e.pid) && !/^(chat|undo)/.test(e.type)) per[e.pid] = (per[e.pid] || 0) + d; } else if (d > GAP) away += d; } if (prev === null || e.at > prev) prev = e.at; last = Math.max(last || 0, e.at); });
    return { total: first !== null && last !== null ? Math.max(0, last - first - away) : 0, per };
  }
  const span = (ms) => { const m = Math.round(ms / 60000); if (m < 1) return ms > 0 ? '1分未満' : ''; return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}`; };

  // ---------- 自分の番の知らせ ----------
  const SND = 'g01_sound'; let ctx = null;
  const soundOn = () => LS.getItem(SND) !== '0';
  function setSound(v) { try { LS.setItem(SND, v ? '1' : '0'); } catch (e) { } if (v) unlock(); }
  function unlock() { try { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; if (!ctx) ctx = new AC(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) { } } // 音は最初の操作のあとでないと鳴らせない
  function chime() {
    try {
      unlock(); if (!ctx) return; const t = ctx.currentTime + 0.02;
      [[659.3, 0], [880, 0.16]].forEach(([f, d]) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.5); o.connect(g); g.connect(ctx.destination); o.start(t + d); o.stop(t + d + 0.55); });
    } catch (e) { }
  }
  const away = () => document.hidden || (document.hasFocus && !document.hasFocus());
  const canAsk = () => typeof Notification !== 'undefined' && Notification.permission === 'default';
  const notifyOn = () => typeof Notification !== 'undefined' && Notification.permission === 'granted';
  let sw = null; function worker() { if (sw) return sw; if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return (sw = Promise.resolve(null)); return (sw = navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).catch(() => null)); } // Android は通知を service worker からしか出せない。sw.js は通知だけ（ファイルは覚えない）
  async function askNotify() { if (!canAsk()) return notifyOn(); try { const r = await Notification.requestPermission(); if (r === 'granted') { worker(); return true; } } catch (e) { } return false; }
  async function show(title, body) {
    if (!notifyOn()) return; const opt = { body, tag: 'g01-turn', renotify: true, icon: 'img/icon-192.png', data: { url: location.href } };
    try { const r = await worker(); if (r && r.showNotification) { await r.showNotification(title, opt); return; } } catch (e) { }
    try { const n = new Notification(title, opt); n.onclick = () => { window.focus(); n.close(); }; } catch (e) { }
  }
  async function clearNotice() { try { const r = await (sw || Promise.resolve(null)); if (r && r.getNotifications) (await r.getNotifications({ tag: 'g01-turn' })).forEach(n => n.close()); } catch (e) { } }
  // 画面を見ているときは何もしない（番の帯と題の印がある）
  function turnNotice(title, body) { if (!soundOn() || !away()) return false; chime(); try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) { } show(title, body); return true; }

  G.Session = { results, addResult, removeResult, tally, hookOk, didOk, postHook, LS, saves, save, load, removeSave, migrate, rooms, putRoom, removeRoom, times, span, soundOn, setSound, unlock, turnNotice, canAsk, askNotify, notifyOn, clearNotice, away };
})(window.G1);
