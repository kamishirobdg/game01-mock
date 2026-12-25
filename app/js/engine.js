/* game01 デジタルモック — ゲームエンジン（UI非依存・node でも動く）
   状態はプレーンなJSON。アクションは apply(state, action) で適用し、適用前に snapshot を積む。 */
(function (G) {
  'use strict';

  // ---------- 乱数（シード付き・状態に保存） ----------
  function rngNext(st) {
    // mulberry32
    let t = (st.rngState += 0x6D2B79F5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const RS = (x) => G.RULESETS[(x && x.rules) || 'v1']; // st または player からルールセットを引く
  // 資源の規模（R.scale・既定1）：エンジン内の資源の数値は全て sc() を通す（資源量の一括調整用。L・協調・収集物の個数は対象外）
  const sc = (x, n) => Math.round(n * (RS(x).scale || 1));
  // T19（O-13 #6）：資源枠の基礎の獲得量（slotGain があればその値。群体 2 枠は群体の形のとき）
  function slotAmt(x, id) { const SG = RS(x).slotGain || {}; const v = (k, d) => (SG[k] !== undefined ? SG[k] : d);
    if (id === 'E5') return { E: v('E5', sc(x, 5)) }; if (id === 'G3') return { G: v('G3', sc(x, 3)) }; if (id === 'EG') return { E: v('EG', sc(x, 3)) }; if (id === 'GG') return { G: v('GG', sc(x, 2)) };
    if (id === 'ALL') { const a = SG.ALL; return a ? { E: a[0], G: a[1], P: a[2] } : { E: sc(x, 2), G: sc(x, 1), P: sc(x, 4) }; } return {}; }
  // 表示文の {n} を規模に合わせて置換（データ側の効果文・報酬文で使う）
  function txt(x, s) { if (s === null || s === undefined) return s; const R = RS(x); const k = R.scale || 1; return String(s).replace(/\{(?:(\w+):)?(\d+)\}/g, (m, key, n) => String(key && R[key] !== undefined ? R[key] : Math.round(+n * k))); } // {n}＝規模に合わせる／{key:n}＝数値セットに key があればその絶対値
  function shuffle(st, arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rngNext(st) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function clone(o) { return dc(o); } // O-115①：JSON の往復と同じ結果（undefined と関数の値は落とす・配列の中は null・NaN と Infinity は null・-0 は 0）を手で写す＝約 1.3 倍速い
  function dc(o) { if (o === null) return null; const t = typeof o; if (t === 'number') return Number.isFinite(o) ? o + 0 : null; if (t !== 'object') return o; if (Array.isArray(o)) { const n = o.length, a = new Array(n); for (let i = 0; i < n; i++) { const v = o[i], u = typeof v; a[i] = (v === undefined || u === 'function') ? null : dc(v); } return a; } const r = {}; for (const k in o) { const v = o[k], u = typeof v; if (v !== undefined && u !== 'function') r[k] = dc(v); } return r; }
  function ceilHalf(n) { return Math.ceil(n / 2); }

  // ---------- 初期化 ----------
  function newGame(opts) {
    const rules = G.RULESETS[opts.rules] ? opts.rules : 'v1';
    const st = {
      version: 1,
      preAll: opts.preAll !== 0 && opts.preAll !== false, // 2026-11-30（ユーザー指摘）：ラウンド頭の収入時の選択（遺伝記憶の購入・利回りの選択など）は全員が手番順に済ませてから最初の手番に入る。前の版の保存（meta.preAll＝0）は前の決まり（本人の手番で解決）のまま再生する
      seed: opts.seed | 0, rngState: opts.seed | 0, ...(opts.trial ? { trial: true } : {}), // trial＝画面の「試し打ち」の卓（本物の対局ではない）
      mode: opts.mode || 'expert',
      slotSet: opts.slots === 'm4' ? 'm4' : 'v7', // 資源獲得スロット：v7=現行7／m4=統合4（試作）
      rules, // ルールセット：v1=現行／t1・t2=仮値セット（試作）
      ext: (opts.ext === 'x1' || G.RULESETS[rules].x1) ? 'x1' : 'none', // 拡張：none=現行／x1=形質2枠＋緊急/協調発進＋社会+3（試作。T2は常に込み）
      nPlayers: opts.players.length,
      round: 0, phase: 'setup', setupStep: 'species', setupIdx: 0,
      turnOrder: [], cur: 0,
      shared: { used: {}, organUsed: {}, firsts: {}, traitFirst: {}, organFirst: {}, combos: { two: [], three: [] }, organField: G.ORGAN_FIELD.slice(), lineages: ['Li', 'Tr', 'Fl', 'Rh'], cardPool: G.CARD_ORDER.slice() },
      players: [], log: [], history: [], roundStart: null, ended: false, result: null,
    };
    opts.players.forEach((p, i) => {
      st.players.push({
        id: i, name: p.name || ('P' + (i + 1)), species: null, passive: p.passive !== false, rules: st.rules,
        E: 0, G: 0, P: 0, L: 0, lRemain: G.RULESETS[rules].rounds || G.ROUNDS,
        lv: (() => { const l0 = G.RULESETS[rules].lv0 ? 0 : 1; return { body: l0, intel: l0, social: l0, metab: l0 }; })(), // 試作 lv0：全トラックLv0スタート（6段）
        gems: { body: 0, intel: 0, social: 0, metab: 0 },
        traits: [], organs: [], cards: [], coop: 0, breed: 0, upgrades: 0, pInv: 0, // pInv＝個体数の投入回数（繁殖変換＋大量消費。T3の身体トラック条件）
        tokens: G.RULESETS[rules].gauge ? ['W', 'W', 'W', 'W', 'W'] : ['W', 'W', 'W', 'AT', 'AT'], left: { W: 0, AT: 0 }, // 係数ゲージ方式ではAT/強Wなし（係数は p.upgrades）
        shields: 0, gemsets: 0, inc: { E: 0, G: 0, P: 0 }, regime: false,
        massDisc: 0, traitDisc: 0, alwaysStrong: false, freeConv: false,
        next: { body: 0, intel: 0, any: 0, mass: 0 }, // 次の1回限りの軽減
        flags: { strong: {} }, // strong[track+lv]=true 先着で強を得たか
        round: { firstDone: false, dgUsed: false, flUsed: false, bonus: false, rh3Used: false },
        uses: { li1: 0, tr1: 0, rh1: 0, rh3: 0, ca1: 0, ca2: 0, restore: 0, amplify: 0 }, // 弱版の回数カウント／T10 復元・増幅（1人1回）
        scanDisc: 0, cv2Granted: 0, wild: null, st3Used: false,
        lInvested: 0, lValue: 3 * (G.RULESETS[rules].scale || 1), yieldPick: null, /* 2026-11-05 v3.64 修正：1L の代用価値は基準単位 3 を数値セットの倍率で（T8／T10＝E9／G9・T11＝3）。T8 以降ずっと 3 のままで、文書（guide・value_scale＝1L＝E9）と食い違い、身体 Lv3★ で 3→12 に跳んでいた */ yieldMul: 1, bypassWide: false, // T5：生命核軸（投入回数・1Lの価値・利回りの資源選択・利回り倍率・緊急発進の対象拡大）
        pending: [], // 即時に解決すべき選択（free mass 等）
      });
    });
    // コンボ
    if (st.mode === 'beginner') { st.shared.combos.two = G.BEGINNER_COMBOS.two.slice(); st.shared.combos.three = G.BEGINNER_COMBOS.three.slice(); }
    else {
      st.shared.combos.two = shuffle(st, [0, 1, 2, 3, 4, 5]).slice(0, 4).sort(); st.shared.combos.three = shuffle(st, [0, 1, 2, 3]).slice(0, 2).sort();
      const cum = shuffle(st, G.LINEAGE_TYPE.cumulative).slice(0, 2), fun = shuffle(st, G.LINEAGE_TYPE.functional).slice(0, 2);
      st.shared.lineages = cum.concat(fun); st.shared.organField = st.shared.lineages.flatMap(l => [1, 2, 3].map(t => l + t));
    }
    if (G.RULESETS[rules].organLineages === 8) { st.shared.lineages = G.LINEAGE_TYPE.cumulative.concat(G.LINEAGE_TYPE.functional); st.shared.organField = st.shared.lineages.flatMap(l => [1, 2, 3].map(t => l + t)); } // T3：全8系統24枚
    if (G.RULESETS[rules].organSet) { const R7 = G.RULESETS[rules]; st.shared.lineages = R7.fix && R7.fix.organs ? (c => R7.organSet.filter(l => c.includes(l)))(fixFill(R7.fix.organs, shuffle(st, R7.organSet), R7.organPick, '器官の系統')) : st.mode === 'beginner' ? R7.organSetBeginner.slice() : shuffle(st, R7.organSet).slice(0, R7.organPick); /* O-214：試遊セットは指定の系統＋残りを無作為（初心者でも）・乱数は親と同じだけ引く */ if (st.mode !== 'beginner' && Array.isArray(opts.organs)) { const ch = opts.organs; if (R7.fix && R7.fix.organs && R7.fix.organs.some(l => !ch.includes(l))) throw new Error(`試遊セットの器官（${R7.fix.organs.map(l => G.LINEAGES[l]).join('・')}）を含めてください`); if (new Set(ch).size !== R7.organPick || ch.length !== R7.organPick || ch.some(l => !R7.organSet.includes(l))) throw new Error(`器官の場は ${R7.organPick} 系統を選んでください`); st.shared.lineages = R7.organSet.filter(l => ch.includes(l)); st.organChosen = true; } /* O-77：卓の設定で選んだ系統（抽選の乱数は同じだけ使う＝あとの抽選は抽選のときと同じ） */ st.shared.organField = st.shared.lineages.flatMap(l => [1, 2, 3].map(t => l + t)); } // T7：6系統から4系統
    if (G.RULESETS[rules].metab4 === 'special') st.shared.special = (G.RULESETS[rules].specialOrgans || []).slice(); // T15：代謝 Lv4 の特殊器官（場に 5 枚・先着で 1 枚ずつ取る）
    if (G.RULESETS[rules].organLineages === 6) { const cum = shuffle(st, G.LINEAGE_TYPE.cumulative).slice(0, 3), fun = shuffle(st, G.LINEAGE_TYPE.functional).slice(0, 3); st.shared.lineages = cum.concat(fun); st.shared.organField = st.shared.lineages.flatMap(l => [1, 2, 3].map(t => l + t)); } // T4：累積3＋機能3＝18枚
    log(st, null, `ゲーム開始（${st.nPlayers}人・${st.mode === 'beginner' ? '初心者' : '熟練者'}セットアップ・${G.SLOT_SET_NAME[st.slotSet]}・ルール${G.RULESETS[st.rules].name}${G.RULESETS[st.rules].fix ? `（場の固定：${trialFixText(st.rules, !opts.oracle)}）` : ''}${G.RULESETS[st.rules].x1 ? '' : '・拡張' + G.EXT_NAME[st.ext]}・seed ${st.seed}）`); // O-214：試遊セットは固定した札も
    if (G.RULESETS[rules].noCombo) { st.shared.combos.two = []; st.shared.combos.three = []; } else log(st, null, 'コンボ：' + comboNames(st).join('／')); // 2026-10-28 noCombo：コンボ廃止
    log(st, null, `器官の場${st.organChosen ? '（選択）' : ''}：` + st.shared.lineages.map(l => G.LINEAGES[l]).join('・'));
    { const T7 = G.RULESETS[rules].tribute; if (T7 && T7.pool) { st.shared.tribSlots = shuffle(st, T7.pool).slice(0, T7.pick || 3); log(st, null, `恩寵枠（ラウンド${T7.openRound || 6}の神の到来で開く）：` + st.shared.tribSlots.map(id => G.SLOT_BY_ID[id].name).join('・')); } } // 第35部：候補から抽選
    if (G.RULESETS[rules].trial) { st.shared.trials = shuffle(st, ['E', 'G', 'P', 'coop', 'L']); st.shared.trialBy = {}; log(st, null, '試練（R1〜R5）：' + st.shared.trials.map(k => ALTAR_JP[k]).join('→')); } // T24（O-20・第71部 §65）：試練 5 種を R1〜R5 に 1 種ずつ（乱数・全員に公開）。trial のないセットは乱数を引かない＝既定の対局は変わらない
    if (G.RULESETS[rules].star) { st.shared.starCards = shuffle(st, Object.keys(G.RULESETS[rules].star.cards)); st.shared.starFirst = {}; st.players.forEach(q => { q.star = 0; q.starGem = 0; q.starPros = 0; }); log(st, null, `${G.STAR_NAME}（${G.RULESETS[rules].star.lv1 ? 'Lv2〜Lv6' : '1〜5 段目'}）：` + st.shared.starCards.map(k => starCardName(st, k)).join('→')); } // T25（O-23）：条件カード 5 枚を 1〜5 段目に（乱数・全員に公開）
    { const R9 = G.RULESETS[rules]; if (R9.traitDraw) { const FT = R9.fix && fixTraits(R9.fix, opts.oracle), TP9 = opts.oracle ? R9.traitPool : R9.traitPool.filter(t => t !== 'KE'); /* O-227（T71）：神託を入れない卓は啓示を抽選の母数から外す */ st.shared.traitPool = st.mode === 'beginner' && !FT ? (R9.traitPoolBeginner || R9.traitPool).slice() : (R9.traitDrawBasic ? (() => { const bs = TP9.filter(t => isBasic(st, t)), hi = TP9.filter(t => !isBasic(st, t)), nb = Math.floor(R9.traitDraw / 2); return FT ? fixFill(FT.filter(t => isBasic(st, t)), shuffle(st, bs), nb, '基本形質').concat(fixFill(FT.filter(t => !isBasic(st, t)), shuffle(st, hi), R9.traitDraw - nb, '基本でない形質')) : shuffle(st, bs).slice(0, nb).concat(shuffle(st, hi).slice(0, R9.traitDraw - nb)); })() : FT ? fixFill(FT, shuffle(st, TP9), R9.traitDraw, '形質') : shuffle(st, TP9).slice(0, R9.traitDraw)); /* O-214：試遊セットは指定の形質を先に（基本・基本でないの山ごと）・残りは今の抽選 */ /* T55（O-147）traitDrawBasic：基本形質から半分・残りから半分（奇数なら高い山を 1 多く） */ log(st, null, `形質の場${st.mode === 'beginner' && !FT ? '（初心者・固定）' : ''}：` + traitSortView(st, st.shared.traitPool).map(t => G.TRAITS[t].name).join('・')); } if (R9.oracle && opts.oracle) { st.shared.oracle = oracleFix(R9.fix && R9.fix.oracle, shuffle(st, Object.keys(R9.oracle.cards)), R9.oracle.n || 4); log(st, null, 'ラウンドの神託：' + st.shared.oracle.map((k, i) => `R${i + 1}「${G.oracleLabel(R9.oracle.cards[k])}」`).join('／')); } } /* T51（O-99）：神託は卓の設定（meta.oracle）のときだけ・形質の場の抽選のあとに引く（神託なしの卓は乱数を引かない） */ // T49（O-91）：全 23 枚から卓ごとに 18 枚（乱数・ログと保存に残る）。初心者の設定は今の 18 枚
    if (G.RULESETS[rules].boon) boonSetup(st); // O-190（§158）開拓の報酬：boon のないセットは乱数を引かない＝既定の対局は変わらない
    return st;
  }
  // ---------- O-190（§158 の 7.・8.）開拓の報酬（T66・試し） ----------
  // O-214：試遊セットの場の固定。fix（指定）を先に入れ、残りを抽選の並び（sh）から埋めて n 枚。枠を超える指定はエラー（試遊セットの読み込みのテストで落とす）
  function fixFill(fix, sh, n, what) { if (fix.length > n) throw new Error(`試遊セットの${what}の指定（${fix.length}）が場の枠（${n}）を超えています`); return fix.concat(sh.filter(x => !fix.includes(x))).slice(0, n); }
  const fixTraits = (F, oracle) => F.traits && (oracle ? F.traits : F.traits.filter(t => t !== 'KE')); // O-238：神託を入れない卓は啓示の固定を外す
  const oracleFix = (F, sh, n) => { if (!F) return sh.slice(0, n); const rest = sh.filter(k => !Object.values(F).includes(k)); return Array.from({ length: n }, (_, i) => F[i + 1] || rest.shift()); }; // O-238：F＝{ ラウンド: 神託 }。残りのラウンドは抽選の並びから（乱数は親と同じだけ引く）
  // Lv4 の札：指定の札を使う枠（4 本＋星海）の中に入れ、置き場所はもう一度無作為に（試遊セットだけ乱数を余分に引く）
  function boonFixCards(st, cards, n) { const F = RS(st).fix && RS(st).fix.boon4; if (!F) return cards; const c = shuffle(st, fixFill(F, cards, n, '未踏の糧')); return c.concat(cards.filter(x => !c.includes(x))); }
  function trialFixText(rules, noOracle) { const R = G.RULESETS[rules], F = R && R.fix; if (!F) return ''; return [F.organs ? '器官 ' + F.organs.map(l => G.LINEAGES[l]).join('・') : null, F.traits ? '形質 ' + fixTraits(F, !noOracle).map(t => G.TRAITS[t].name).join('・') : null, F.boon4 ? '未踏の糧 ' + F.boon4.map(c => boonCardText(R, c)).join('・') : null, F.oracle && !noOracle ? '神託 ' + Object.entries(F.oracle).map(([r, k]) => `R${r} ${R.oracle.cards[k].name.replace('神託：', '')}`).join('・') : null].filter(Boolean).join('／'); }
  const BOON_TRACKS = ['body', 'intel', 'social', 'metab', 'star'];
  const BOON_CARD = { L1: '生命核+1', join2: '合流進出 2 回', coop2: '協調+2', trait: '基本形質 1 枚を無料', organ: '器官 1 枚を無料で形成', gem4: '痕跡+4', bless4: '祝福+4', EP: 'E+20＋P+30' };
  function boonEP(R) { return (R && R.boon && R.boon.ep) || [20, 30]; } // O-223（T69）boon.ep＝未踏の糧「E と P の札」の数（T68 までは E+20＋P+30）
  function boonCardText(R, c) { if (c !== 'EP') return BOON_CARD[c]; const e = boonEP(R); return `E+${e[0]}＋P+${e[1]}`; }
  function boonTrackName(t) { return t === 'star' ? G.STAR_NAME : G.TRACK_INFO[t].name; }
  function boonMarkText(st, m) { const R = RS(st); return m === 'body' ? '生命核+1' : m === 'intel' ? `G+${sc(st, 3)}` : m === 'social' ? `P+${sc(st, 6)}` : m === 'metab' ? `収入時、E+${sc(st, 1)}` : `痕跡+${(R.star && R.star.gem && R.star.gem[0]) || 2}`; }
  function boonSetup(st) {
    const B = RS(st).boon; let mk = null, guard = 0;
    while (guard++ < 200) { const a = shuffle(st, BOON_TRACKS); if (a.every((m, i) => m !== BOON_TRACKS[i])) { mk = a; break; } } // b：どのトラックにも自分の印が来ない並び（来たら並べ直す）
    if (B.starMulti) return boonSetupMulti(st, B, mk);
    const cards = boonFixCards(st, shuffle(st, B.cards), B.pick || 5).slice(0, B.pick || 5);
    st.shared.boon = { mark: {}, card: {}, took: {} }; BOON_TRACKS.forEach((t, i) => { st.shared.boon.mark[t + '2'] = mk[i]; st.shared.boon.card[t + '4'] = cards[i]; });
    log(st, null, '開拓の報酬：Lv2＝' + BOON_TRACKS.map(t => `${boonTrackName(t)}に${boonTrackName(st.shared.boon.mark[t + '2'])}の印`).join('・') + '／Lv4＝' + BOON_TRACKS.map(t => `${boonTrackName(t)}に${boonCardText(RS(st), st.shared.boon.card[t + '4'])}`).join('・'));
  }
  // T67（O-209・§158 の 11. A）：4 本の Lv2＝5 種の印の並び（自分の印なし）の先頭 4 本ぶん・Lv4＝札 1 枚ずつ／星海の Lv2＝星海用の印 4 種から人数−1 枚・Lv4＝札を人数−1 枚。星海は着いた順に 1 枚選ぶ
  const BOON_T4 = BOON_TRACKS.slice(0, 4);
  function boonSetupMulti(st, B, mk) {
    { let g = 0; while (g++ < 200) { const a = shuffle(st, BOON_TRACKS).slice(0, 4); if (a.every((m, i) => m !== BOON_T4[i])) { mk = a; break; } } } // 5 種の印から 4 本に 1 枚ずつ（自分の印なし・残る 1 枚は使わない＝どれが残るかも無作為）
    const n = Math.max(0, st.players.length - 1), sm = shuffle(st, B.starMulti).slice(0, n), cards = boonFixCards(st, shuffle(st, B.cards), 4 + n);
    st.shared.boon = { mark: {}, card: {}, took: {}, multi: { star2: { mark: true, items: sm, got: {} }, star4: { mark: false, items: cards.slice(4, 4 + n), got: {} } } };
    BOON_T4.forEach((t, i) => { st.shared.boon.mark[t + '2'] = mk[i]; st.shared.boon.card[t + '4'] = cards[i]; });
    const M = st.shared.boon.multi;
    log(st, null, '開拓の報酬：Lv2＝' + BOON_T4.map(t => `${boonTrackName(t)}に${boonTrackName(st.shared.boon.mark[t + '2'])}の印`).join('・') + `・${G.STAR_NAME}に印 ${M.star2.items.map(m => boonTrackName(m)).join('・')}／Lv4＝` + BOON_T4.map(t => `${boonTrackName(t)}に${boonCardText(RS(st), st.shared.boon.card[t + '4'])}`).join('・') + `・${G.STAR_NAME}に ${M.star4.items.map(c => boonCardText(RS(st), c)).join('・')}（${G.STAR_NAME}は着いた順に 1 枚ずつ選ぶ）`);
  }
  function boonItemText(st, key, i) { const M = st.shared.boon.multi[key], x = M.items[i]; return M.mark ? `越境の印（${boonTrackName(x)}）：${boonMarkText(st, x)}` : `未踏の糧：${boonCardText(RS(st), x)}`; }
  function boonMultiLeft(st, key) { const M = st.shared && st.shared.boon && st.shared.boon.multi && st.shared.boon.multi[key]; return M ? M.items.map((x, i) => i).filter(i => M.got[i] === undefined) : []; }
  function boonMultiTake(st, p, key, i) { const M = st.shared.boon.multi[key]; M.got[i] = p.id; const lv = +key.slice(-1); log(st, p.id, `${p.name}：開拓の報酬（${G.STAR_NAME} Lv${lv}）＝${boonItemText(st, key, i)}`, 'boon'); boonGive(st, p, M.mark, M.items[i], 'star'); }
  function boonText(st, key) { const B = st.shared && st.shared.boon; if (!B) return null; if (B.multi && B.multi[key]) { const l = boonMultiLeft(st, key); return l.length ? l.map(i => boonItemText(st, key, i)).join('／') : null; } const t = key.slice(0, -1); if (key.endsWith('2')) { const m = B.mark[key]; return m ? `越境の印（${boonTrackName(m)}）：${boonMarkText(st, m)}` : null; } const c = B.card[key]; return c ? `未踏の糧：${boonCardText(RS(st), c)}` : null; }
  // d：その段に最初に着いた 1 人が取り、すぐ受け取る（段の今の報酬の後）。着き方は問わない（advanceTrack・starStep から呼ぶ）
  function boonHit(st, p, track, lv) {
    const B = st.shared && st.shared.boon; if (!B || !RS(p).boon || (lv !== 2 && lv !== 4)) return; const key = track + lv; if (B.took[key] !== undefined) return;
    if (B.multi && B.multi[key]) { const M = B.multi[key]; if (Object.values(M.got).includes(p.id)) return; const left = boonMultiLeft(st, key); if (!left.length) return; if (left.length === 1) boonMultiTake(st, p, key, left[0]); else p.pending.push({ type: 'boonPick', key }); return; } // T67（O-209）星海：着いた順に残りから 1 枚（1 枚だけならそのまま取る）
    const what = boonText(st, key); if (!what) return; B.took[key] = p.id; log(st, p.id, `${p.name}：開拓の報酬（${boonTrackName(track)} Lv${lv}）＝${what}`, 'boon');
    boonGive(st, p, lv === 2, lv === 2 ? B.mark[key] : B.card[key], track);
  }
  function boonGive(st, p, isMark, x, track) { // 印・札の効果（T66 と同じ処理を T67 の星海でも使う）
    if (isMark) { const m = x;
      if (m === 'body') p.L += 1; else if (m === 'intel') p.G += sc(p, 3); else if (m === 'social') p.P += sc(p, 6);
      else if (m === 'metab') { p.boonInc = (p.boonInc || 0) + sc(p, 1); if (st.phase === 'play') incomeNow(st, p, 'boon:metab', '越境の印（代謝）'); } /* 代謝 Lv2 と同じ扱い（準備で取ったときは R1 の収入から） */
      else if (m === 'star') addGem(st, p, 'body', (RS(p).star && RS(p).star.gem && RS(p).star.gem[0]) || 2, '越境の印（星海）');
      return; }
    const c = x, gt = G.TRACKS.includes(track) ? track : 'body';
    if (c === 'L1') p.L += 1; else if (c === 'join2') addShield(st, p, 2, '未踏の糧'); else if (c === 'coop2') gainRes(p, 'coop', 2);
    else if (c === 'trait') p.pending.push({ type: 'rewardTrait', freeMax: RS(p).basicMax, basic: true, src: '未踏の糧' }); /* 知性 Lv3★ の強と同じ（強が残っていれば強） */
    else if (c === 'organ') { if (boonOrganOpts(st, p).length) p.pending.push({ type: 'boonOrgan' }); else log(st, p.id, `${p.name}：未踏の糧（器官を無料で形成）＝形成できる器官がない`); }
    else if (c === 'gem4') addGem(st, p, gt, 4, '未踏の糧'); else if (c === 'bless4') { p.gemsets += 4; log(st, p.id, `${p.name}：祝福+4（未踏の糧）→ 祝福 ${p.gemsets}`); }
    else if (c === 'EP') { const e = boonEP(RS(p)); p.E += e[0]; p.P += e[1]; }
  }
  function boonOrganOpts(st, p) { return (st.shared.organField || []).filter(o => !organ(p, o) && organCost(st, p, o, false, false)); } // 形態の順は守る（organCost が null＝まだ順番が来ていない）
  function comboNames(st) {
    const n = t => G.TRACK_INFO[t].jp;
    return st.shared.combos.two.map(i => G.COMBOS2[i].map(n).join('+')).concat(st.shared.combos.three.map(i => G.COMBOS3[i].map(n).join('+')));
  }

  function log(st, pid, msg, kind) { const o = { r: st.round, p: pid, msg, kind: kind || 'info' }; if (st._at) o.t = st._at; st.log.push(o); } // O-48：その手の時刻（entry.at）
  function P(st, pid) { return st.players[pid]; }
  function cur(st) { return st.players[st.turnOrder[st.cur]]; }

  // ---------- セットアップ ----------
  function chooseSpecies(st, pid, spId) {
    const p = P(st, pid), sp = G.SPECIES[spId];
    if (st.players.some(q => q.species === spId)) throw new Error('その種族は選択済みです');
    const mod = (RS(p).speciesMod || {})[spId] || {}; // 試作 speciesMod：{ stock:{E,G,P}, L, coop, mantaP, mantaIncE }
    const stock = mod.stock || sp.stock;
    p.species = spId; { const ss = (RS(p).speciesStart || {})[spId]; if (ss) { if (ss.gem) addGem(st, p, sp.track || 'body', ss.gem, '種族の初期の痕跡'); if (ss.bless) p.gemsets += ss.bless; } } /* T43（O-78）speciesStart */ p.E = stock.E; p.G = stock.G; p.P = stock.P; if (mod.L) p.L += mod.L; if (mod.shields) p.shields += mod.shields; // 試作 speciesMod.shields：Wなし実行権
    if (p.passive) {
      if (spId === 'wing') { if (RS(p).lv0) advanceTrack(st, p, 'body', '種族の特性'); advanceTrack(st, p, 'body', '種族の特性'); if (mod.wingInv) { p.lInvested = (p.lInvested || 0) + mod.wingInv; } } // 試作 speciesMod.wing.wingInv：開始時に L の投入回数を持つ // Lv2到達扱い＝Lv2報酬（P+8）も得る（lv0 では 0→2）
      if (spId === 'ant') p.coop = mod.coop !== undefined ? mod.coop : 1;
      p.coopGained = p.coop; // 初期協調も累計に含める（coopGateTotal）
      if (spId === 'manta') { p.P += mod.mantaP !== undefined ? mod.mantaP : 10; p.inc.E += mod.mantaIncE !== undefined ? mod.mantaIncE : 1; }
      // arm: 形質1枚は setup の別ステップで選ぶ
    }
    log(st, pid, `${p.name} が ${sp.name} を選択（${p.passive ? '特性あり' : '特性なし'}）`);
    if (spId === 'arm' && p.passive) st.setupStep = 'armTrait'; else advanceSetup(st);
  }
  // セットアップの進行：種族選択（手番順1→n）→ 九腕の初期形質 → ドラフト（逆順）→ 開始
  function advanceSetup(st) {
    if (st.setupStep === 'species' || st.setupStep === 'armTrait') {
      st.setupIdx += 1;
      if (st.setupIdx >= st.nPlayers) { if (handSize(st) === 0) { st.setupStep = 'ready'; finishSetup(st); return; } st.setupStep = 'draft'; st.setupOrder = st.players.map(p => p.id).reverse(); st.setupIdx = 0; }
      else st.setupStep = 'species';
    } else if (st.setupStep === 'draft') {
      st.setupIdx += 1;
      if (st.setupIdx >= st.setupOrder.length) { st.setupStep = 'ready'; finishSetup(st); }
    }
  }
  function handSize(st) { return RS(st).noCards ? 0 : G.HAND_SIZE[st.nPlayers]; } // 試作 noCards：個人カードなし（ドラフト省略）
  function traitPool(st) { return (st && st.shared && st.shared.traitPool) || RS(st).traitPool || G.TRAIT_ORDER; } // T49（O-91）traitDraw：卓ごとに抽選した形質の場（st.shared.traitPool）
  function traitSortView(st, ids) { const o = traitPool(st); return ids.slice().sort((a, b) => (baseTraitCost(st, a) - baseTraitCost(st, b)) || (baseTraitCost(st, a, false) - baseTraitCost(st, b, false)) || (o.indexOf(a) - o.indexOf(b))); } // O-58：表示だけの並び（強の元の値段 → 弱の元の値段 → 元の順）。engine・bot はたどる順に traitPool を使う
  function traitPoolView(st) { return traitSortView(st, traitPool(st)); }
  function baseTraitCost(st, tid, strong) { const tc = (RS(st).traitCosts || {})[tid]; return (tc || G.TRAITS[tid].cost)[strong === false ? 1 : 0]; }
  function isBasic(st, tid) { const mx = RS(st).basicMax; return !!mx && !!G.TRAITS[tid] && baseTraitCost(st, tid) <= mx; } // T55（O-147）：基本形質＝強の値段が basicMax 以下（弱で受け取るときも強の値段で判定）
  function organCountX(p) { return p.organs.length + (RS(p).countAll && !RS(p).mg3One && organ(p, 'Mg3') ? 1 : 0); } /* T64（O-181）mg3One：呼吸核もふつうの 1 枚 */ // T55（O-147）countAll：呼吸核は器官 2 枚ぶん（器官の枚数を数える所すべて）
  function armTraitOptions(st) { const mx = RS(st).armTraitMax || 4; return traitPool(st).filter(t => baseTraitCost(st, t) <= mx && !(RS(st).armNoInstant && G.TRAITS[t].instant)); } // armNoInstant：即時効果（群居・長命・跳躍）は初期形質にしない
  function chooseStartTrait(st, pid, tid) { // 九腕知性体
    const p = P(st, pid); const t = G.TRAITS[tid];
    if (!armTraitOptions(st).includes(tid)) throw new Error(RS(st).basicMax ? (RS(st).armNoInstant ? '場にある基本形質（取得時に効果が出るものを除く）のみ' : '場にある基本形質のみ') : `コストG${RS(st).armTraitMax || 4}以下の形質のみ`);
    if (p.species !== 'arm') throw new Error('九腕知性体のみ');
    const defer = !!(RS(st).armFxR1 && t.instant); giveTrait(st, p, tid, true, '特性', { deferFx: defer }); if (defer) p.armFxR1 = tid; // O-107：ログの出どころを日本語に（前は英語の passive）／O-160（T60）armFxR1：取得時に効果が出る札は持つだけにし、効果は R1 の収入のときに解く
    if (st.phase === 'setup' && st.setupStep === 'armTrait') advanceSetup(st);
  }
  function draftCards(st, pid, ids) {
    const p = P(st, pid); const need = handSize(st);
    if (ids.length !== need) throw new Error(`${need}枚選んでください`);
    ids.forEach(id => { const k = st.shared.cardPool.indexOf(id); if (k < 0) throw new Error('そのカードは選べません'); st.shared.cardPool.splice(k, 1); });
    p.cards = ids.slice();
    log(st, pid, `${p.name} が個人カード ${ids.join('・')} をドラフト`);
    if (st.phase === 'setup' && st.setupStep === 'draft') advanceSetup(st);
  }
  function finishSetup(st) {
    if (st.phase !== 'setup') return; // 既に開始済み（ドラフト完了時に自動開始するため 'finish' エントリは冪等）
    if (st.players.some(p => !p.species || p.cards.length !== handSize(st))) throw new Error('セットアップが完了していません');
    // 第1Rの手番順＝手番値の大きい順（同値はランダム）
    const ps = st.players.map(p => ({ id: p.id, o: G.SPECIES[p.species].order, r: rngNext(st), g: realGems(p), b: p.gemsets || 0 }));
    if (RS(st).turnOrder === 'gemsDesc') ps.sort((a, b) => b.g - a.g || b.b - a.b || b.o - a.o || a.r - b.r); /* T43（O-78）：R1 も痕跡の多い順 → 祝福の多い順 → 手番値の大きい順 */ else ps.sort((a, b) => b.o - a.o || a.r - b.r);
    st.turnOrder = ps.map(x => x.id);
    st.players.forEach(p => syncGates(st, p)); // 初期の収集物（協調2・形質など）でゲートを満たしていれば開始前に上げる
    st.phase = 'play';
    startRound(st);
  }

  // ---------- ラウンド ----------
  function startRound(st) {
    const carry = st.players.map(q => ({ E: q.E, G: q.G, P: q.P, L: q.L })); // O-120：ラウンド末の持ち越し（収入の前）
    st.round += 1;
    if (st.round > 1) {
      // 痕跡の少ない順（同数は前R維持＝安定ソート）
      const order = st.turnOrder.slice();
      if (RS(st).turnOrder === 'gemsDesc') order.sort((a, b) => realGems(P(st, b)) - realGems(P(st, a)) || (P(st, b).gemsets || 0) - (P(st, a).gemsets || 0)); /* T43（O-78）：痕跡の多い順 → 祝福の多い順 → 前 R の順（安定ソート） */ else order.sort((a, b) => realGems(P(st, a)) - realGems(P(st, b)));
      st.turnOrder = order;
      // 律動T1：整列後の手番が遅い者から順に1つ前へ
      for (let i = st.turnOrder.length - 1; i >= 1; i--) {
        const p = P(st, st.turnOrder[i]); const o = organ(p, 'Rh1');
        if (!o) continue;
        if (!o.strong) { if (p.uses.rh1 >= 3) continue; p.uses.rh1 += 1; }
        [st.turnOrder[i - 1], st.turnOrder[i]] = [st.turnOrder[i], st.turnOrder[i - 1]];
        log(st, p.id, `${p.name}：先導で手番を1つ前へ`);
      }
      agileOrder(st);
    }
    st.cur = 0;
    st.shared.used = {}; st.shared.organUsed = {};
    st.players.forEach(p => {
      if (p.spore && RS(p).npGain) { /* T54（O-145）：胞子は繁栄度の段ごと＝ラウンドの境目には何もしない */ } else if (p.spore && RS(p).sporeKeep) { const cap = RS(p).sporeCap || sc(p, 3); const use = Math.min(p.E, cap), k = RS(p).sporeKeep[p.spore === 3 ? 0 : 1]; if (use > 0) { p.P += use * k; log(st, p.id, `${p.name}：胞子 E${use}×${k}→P+${use * k}（E は減らない）${st.round > 1 ? '（前ラウンドの残り）' : ''}`); } } /* T42（O-76）sporeKeep：E は減らさず E1 につき P+[強, 弱] */ else if (p.spore) { const cap = RS(p).sporeCap || sc(p, 3); const use = Math.min(p.E, cap); if (use > 0) { p.E -= use; p.P += use * p.spore; log(st, p.id, `${p.name}：胞子 E${use}→P${use * p.spore}${st.round > 1 ? '（前ラウンドの残り）' : ''}`); } } // 第42部 N9 胞子（強 E1→P3／弱 E1→P2・上限 sporeCap）
      { const nh = trait(p, 'NH'), NHF = RS(p).nhFill; if (nh && NHF) { const f = NHF[nh.strong ? 0 : 1], got = ['E', 'G', 'P'].map(r => [r, Math.max(0, f - p[r])]).filter(([, k]) => k > 0); if (got.length) { got.forEach(([r, k]) => { p[r] += k; p.nhGot = (p.nhGot || 0) + k; }); log(st, p.id, `${p.name}：渇望（手持ちを ${f} まで）${got.map(([r, k]) => r + '+' + k).join(' ')}`); } } } /* T53（O-137）渇望：収入の前の手持ちが 20／15 に足りないぶん */ { const nh = trait(p, 'NH'), NHG = RS(p).nhFill ? null : RS(p).nhGain; if (nh && NHG) { const k = NHG[nh.strong ? 0 : 1], z = ['E', 'G', 'P'].filter(r => p[r] <= 0); if (z.length) { z.forEach(r => { p[r] += k; }); log(st, p.id, `${p.name}：渇望（手持ち 0 の ${z.join('・')}）${z.map(r => r + '+' + k).join(' ')}`); } } } /* T44（O-79）渇望：収入の最初の手持ちで 0 の資源に +6／+4 */
      // 収入
      p._round = st.round; // p._round＝これから始まるラウンド番号（yieldByRound 用）
      if (RS(p).yieldAfterL) { p.lRemain -= 1; p.L += 1; } // 試作 yieldAfterL（2026-11-05 ユーザー提案）：L を先に受け取ってから利回り（受け取った L も利回りに数える）
      const inc = income(p, { atIncome: true }); // 既定＝利回りは受け取る前の保有 L で計算（T5 以来）
      if (!RS(p).yieldAfterL) { p.lRemain -= 1; p.L += 1; }
      p.E += inc.E; p.G += inc.G; p.P += inc.P; if (inc.coop) gainRes(p, 'coop', inc.coop);
      if (inc.lyield && p.yieldPick) p.pending.push({ type: 'lYield', n: inc.lyield, opts: p.yieldPick });
      // トークン
      p.left = { W: p.tokens.filter(t => t !== 'AT').length, AT: p.tokens.filter(t => t === 'AT').length };
      p.round = { firstDone: false, rh3Used: false, trib: {} }; p.st3Used = false;
      log(st, p.id, `収入 E+${inc.E} G+${inc.G} P+${inc.P}${inc.coop ? ' 協調+' + inc.coop : ''} L+1（${inc.parts.join('・')}）`);
      const cv1 = organ(p, 'Cv1'); if (cv1) { const n = Math.floor(p.organs.length / (cv1.strong ? 2 : 3)); if (n > 0) p.pending.push({ type: 'cvIncome', n }); }
      if (inc.nnAny) p.pending.push({ type: 'cvIncome', n: inc.nnAny, src: '多様（4 系統）' }); // T51（O-99）
      if (organ(p, 'Sv3') && RS(p).svInc) p.pending.push({ type: 'cvIncome', n: RS(p).svInc.Sv3, src: '貯蔵核' }); if (RS(p).diPay && (organ(p, 'Di1') || organ(p, 'Di2'))) p.pending.push({ type: 'diIncome' }); /* T49（O-91）消化膜・消化腺：収入を受け取ったあとに P を払うか選ぶ */ // T44（O-79）：貯蔵核＝収入のたびに好きな資源+12
      const flMax = flSwapMax(p); if (flMax) p.pending.push({ type: 'flSwap', max: flMax });
      if (trait(p, 'DG')) p.pending.push({ type: 'dgBuy', disc: RS(p).dgDisc ? RS(p).dgDisc[trait(p, 'DG').strong ? 0 : 1] : sc(p, (trait(p, 'DG').strong ? 2 : 1) + (RS(p).traitGateBoost ? 1 : 0)) });
      if (p.armFxR1 && st.round === 1) { const tid = p.armFxR1, rec = trait(p, tid); delete p.armFxR1; log(st, p.id, `${p.name}：初期形質 ${G.TRAITS[tid].name} の取得時の効果`); instantFx(st, p, tid, rec ? rec.strong : true, {}); } // O-160（T60）：九腕の初期形質の取得時の効果（収入の後・収入時の選択として＝手番順に 1 人ずつ）
      p.pending.forEach(x => { x.pre = true; }); // 2026-11-05 v3.63：収入時の保留（利回り選択・収斂膜・転流・遺伝記憶）は「手番前」の解決＝解決しても手番は進めない（apply）。従来は resolve のたびに advanceTurn され、最初の手番が飛ばされていた（ユーザー指摘）
    });
    log(st, null, `=== ラウンド ${st.round} 開始（手番順：${st.turnOrder.map(i => P(st, i).name).join('→')}）===`, 'round');
    st.turnOrder.forEach(i => { const p = P(st, i); const n0 = p.pending.length; if (p._coop8Due) { p._coop8Due = false; if (RS(p).coop8Gem) addGem(st, p, 'social', 1, `協調${RS(p).coopGemAt || 8}到達`); if (RS(p).coop8Coef) addUpgrade(st, p, '協調8到達'); } syncGates(st, p); p.pending.slice(n0).forEach(x => { x.pre = true; }); }); // 2026-11-10 v3.90（ユーザー指摘）：収入の協調（交信腔・協調の収入）でゲートに達しても自動進化が次の行動まで遅れていた → 収入の直後に手番順で判定（先駆も手番順）。派生した保留（報酬の形質など）は手番前
    st.hist = st.hist || []; st.hist.push({ round: st.round, rows: st.players.map((p, i) => st.round > 1 ? Object.assign(summaryRow(st, p), { carry: carry[i] }) : summaryRow(st, p)) });
    st.roundStart = null; // ラウンド頭へ戻すのはエントリ列の再構築（rebuild）で行う
    preTurn(st);
  }
  // O-227（T71）俊敏：今の決まりで決めた順のあと、①強の持ち主を先頭に（2 人以上ならその中は今の順）②弱の持ち主が前の人から順に 1 回ずつ、すぐ前の人が俊敏を持っていなければ入れ替わる
  function agileOrder(st) {
    if (!st.players.some(p => trait(p, 'KB'))) return; const kb = (id) => trait(P(st, id), 'KB');
    const o0 = st.turnOrder.slice(), s = o0.filter(id => kb(id) && kb(id).strong), o = s.concat(o0.filter(id => !s.includes(id)));
    s.forEach(id => log(st, id, `${P(st, id).name}：俊敏（強）で手番順の先頭へ`));
    o.filter(id => kb(id) && !kb(id).strong).forEach(id => { const i = o.indexOf(id); if (i < 1 || kb(o[i - 1])) return; [o[i - 1], o[i]] = [o[i], o[i - 1]]; log(st, id, `${P(st, id).name}：俊敏（弱）で手番を 1 つ前へ`); });
    st.turnOrder = o;
  }
  // 2026-11-30（ユーザー指摘）：収入時の選択（手番前の保留 pre）が残っている人がいる間は、手番順で最初のその人の番にする。全員済んだら手番順の 1 人目から最初の手番（前は各自の手番の頭で解決＝先の人の最初の手で、後の人が収入時に取れたはずの強の形質を取られることがあった）
  function preTurn(st) {
    if (!st.preAll) return;
    const i = st.turnOrder.findIndex(id => { const q = P(st, id); return q.pending.length && q.pending[0].pre; });
    if (i >= 0) { st.cur = i; st.prePhase = true; } else if (st.prePhase) { st.prePhase = false; st.cur = 0; }
  }
  function flSwapMax(p) {
    const f1 = organ(p, 'Fl1'), f2 = organ(p, 'Fl2'), f3 = organ(p, 'Fl3');
    let max = 0; if (f1) max = Math.max(max, f1.strong ? 3 : 2); if (f2) max = Math.max(max, f2.strong ? 5 : 4); if (f3 && !f3.strong) max = 99;
    return max;
  }
  function ngCost(p) { const t = trait(p, 'NG'), A = RS(p).ngLaunchP; return t && A && !(p.round && p.round.ngUsed) ? A[t.strong ? 0 : 1] : null; } // T49（O-91）犠牲：このラウンドに P で緊急進出できるときの額（できなければ null）
  function apexBless(st, p, what) { const t = trait(p, 'NT'), A = RS(p).ntBless; if (!t || !A) return; const k = A[t.strong ? 0 : 1]; p.gemsets += k; p.ntGot = (p.ntGot || 0) + k; log(st, p.id, `${p.name}：極致（${what}）で 祝福+${k} → 祝福 ${p.gemsets}`); } // T49（O-91）極致：Lv6 に着くたび
  function sporeHit(p, why) { const NG = RS(p).npGain; if (!NG || !p.spore) return; p.pending.push({ type: 'cvIncome', amt: Object.assign({}, NG[p.spore === 3 ? 0 : 1]), src: '胞子', spore: 1 }); } // T54（O-145）胞子：繁栄度を 1 段上げるたび E・G・P のどれか（[強, 弱] の額・pending なので受け取りは繁殖の払いの後＝同じ手の次の段には回せない）
  function nySteps(p) { return Math.max(0, (p.breedUps || 0) - (RS(p).nyStar ? 0 : (p.starPros || 0))); } // T48（O-90）nyStar：星海の先駆の繁栄度も数える // T47（O-88）結実：繁殖で繁栄度を上げた回数（星海の先駆の繁栄度は除く）
  // T51（O-99）：共生（naDisc）・寄生腺（adCoopDisc）＝協調の払いを減らす。kind＝'bypass'（協調進出）・'second'（淘汰の 2 人目）・'altar'・'star'・'lv6'。共生の弱と寄生腺は bypass・second だけ。1 より下げない（もともと 1 以下はそのまま）
  function coopCost(p, n, kind) { const R = RS(p); if (!(R.naDisc || R.adCoopDisc) || !p || !p.traits || n <= (R.noFloor ? 0 : 1)) return n; let d = 0; const na = trait(p, 'NA'); const bs = kind === 'bypass' || kind === 'second'; if (na && R.naDisc && (na.strong || bs)) d += R.naDisc; if (bs && R.adCoopDisc && organ(p, 'Ad2')) d += (kind === 'bypass' && R.adCoopDiscBypass) ? R.adCoopDiscBypass : R.adCoopDisc; /* T53（O-137）寄生腺：協調進出 −2・淘汰の 2 人目 −1 */ return Math.max(R.noFloor ? 0 : 1, n - d); } // T63（O-170）noFloor：0 より下にはならない
  // T51（O-99）：ラウンドの神託（R1〜Rn に 1 枚ずつ・そのラウンドの間、全員に効く）
  function oracleCard(st, r) { const O = st && st.shared && st.shared.oracle; const k = r || st.round; return O && k >= 1 && k <= O.length ? O[k - 1] : null; }
  function oracleHit(st, p, kind, n) { if (oracleCard(st) !== kind) return; const O = RS(st).oracle.cards[kind]; n = n || 1; p.orc = p.orc || {}; p.orc[kind] = (p.orc[kind] || 0) + n; if (O.gem) addGem(st, p, 'body', O.gem * n, `${O.name || '神託'}・R${st.round}`); if (O.bless) { p.gemsets += O.bless * n; log(st, p.id, `${p.name}：${O.name || '神託'}（R${st.round}）で 祝福+${O.bless * n} → 祝福 ${p.gemsets}`); }
    { const ke = trait(p, 'KE'); if (ke) { p.keN = (p.keN || 0) + n; if (!ke.strong) { const e = (RS(p).keE || 6) * n; p.E += e; log(st, p.id, `${p.name}：啓示（弱）で E+${e}`); } else { if (O.gem) addGem(st, p, 'body', n, '啓示'); if (O.bless) { p.gemsets += n; log(st, p.id, `${p.name}：啓示で 祝福+${n} → 祝福 ${p.gemsets}`); } } } } /* O-227（T71）啓示：当たり 1 回につき、強＝同じ種類をもう 1 個・弱＝E+6（啓示で増えた分は当たりに数えない） */ } // O-104：ログに神託の名前
  // T51（O-99）：段に着いたとき（lv＝表示の Lv。4 本は 3〜5・星海は Lv3〜Lv5）。多能＝Lv4／開花＝★の段（Lv3・Lv5）
  function lvHit(st, p, lv, what) { const R = RS(p); if (lv === 4) { const t = trait(p, 'NI'); if (t && R.niGain) { p.niN = (p.niN || 0) + 1; if (t.strong) addGem(st, p, 'body', R.niGain.gem, `多能（${what} Lv4）`); else p.pending.push({ type: 'cvIncome', n: R.niGain.any, src: `多能（${what} Lv4）` }); } } if (R.nq5) { const t = trait(p, 'NQ'); if (t && lv === 5) { p.nqN = (p.nqN || 0) + 1; if (t.strong) addGem(st, p, 'body', R.nq5.gem, `開花（${what} Lv5）`); else p.pending.push({ type: 'cvIncome', n: R.nq5.any, src: `開花（${what} Lv5）` }); } } /* T52（O-108）：開花＝Lv5★ だけ・強 痕跡／弱 好きな資源 */ else if (lv === 3 || lv === 5) { const t = trait(p, 'NQ'); if (t && R.nqGain) { p.nqN = (p.nqN || 0) + 1; p.pending.push({ type: 'cvIncome', n: R.nqGain[t.strong ? 0 : 1], src: `開花（${what} Lv${lv}）` }); } } }
  // T51（O-99）：祭壇の口を払ったとき（ks＝払った口の数）。巡礼＝強 1 口ごと・弱 1 手ごと 痕跡+1／神託の祭壇＝1 口ごと 祝福+1
  function altarHit(st, p, ks) { const t = trait(p, 'NJ'); if (t && RS(p).njGem) { const k = RS(p).njGem * (t.strong ? ks : 1); p.njN = (p.njN || 0) + k; addGem(st, p, 'body', k, `巡礼（祭壇 ${ks} 口）`); } oracleHit(st, p, 'OAL', ks); }
  function nnLins(p) { return new Set(p.organs.filter(o => !o.special && G.ORGANS[o.id] && G.ORGANS[o.id].lin !== 'Sp').map(o => G.ORGANS[o.id].lin)).size; } // T51（O-99）多様：器官を 1 枚以上持つ系統の数（特殊器官は数えない）
  function income(p, o) { // o.atIncome＝収入処理の本番（yieldAfterL では L 受け取り済み）。それ以外＝画面・AI の「次の収入」の見込み
    const inc = { E: 0, G: 0, P: 0, parts: [] }; const Ln = p.L + (RS(p).yieldAfterL && !(o && o.atIncome) ? 1 : 0); // 利回りに数える L
    inc.by = {}; // T19（O-13 #3）：出どころ別の収入（key→{E,G,P,coop}）＝得たその場の 1 回ぶん（incomeNow）に使う
    const add = (label, e, g, pp, key) => { if (!e && !g && !pp) return; inc.E += e; inc.G += g; inc.P += pp; inc.parts.push(`${label}${e ? ' E+' + e : ''}${g ? ' G+' + g : ''}${pp ? ' P+' + pp : ''}`); if (key) { const b = inc.by[key] || (inc.by[key] = { E: 0, G: 0, P: 0, coop: 0 }); b.E += e; b.G += g; b.P += pp; } };
    const addC = (label, k, key) => { if (!k) return; inc.coop = (inc.coop || 0) + k; inc.parts.push(`${label} 協調+${k}`); if (key) { const b = inc.by[key] || (inc.by[key] = { E: 0, G: 0, P: 0, coop: 0 }); b.coop += k; } };
    add('基礎', RS(p).incE, RS(p).incG, RS(p).incP);
    add('恒久(種族/体制)', p.inc.E, p.inc.G, p.inc.P);
    if (p.lv.metab >= 2) add('代謝Lv2', sc(p, 1), 0, 0, 'metab2');
    if (p.boonInc) add('越境の印（代謝）', p.boonInc, 0, 0, 'boon:metab'); // O-190 開拓の報酬
    if (p.lv.metab >= 3 && p.flags.strong['metab3']) { const k3 = RS(p).metab3Inc !== undefined ? RS(p).metab3Inc : sc(p, 1); add('代謝Lv3強', k3, k3, 0, 'metab3'); } // T29（O-30 ③）：metab3Inc
    if (p.lv.intel >= 3 && !p.flags.strong['intel3'] && RS(p).intelRewards !== 'trait') add('知性Lv3弱', 0, sc(p, 1), 0); // T10 以降（intelRewards:'trait'）の弱は「次の形質 -9G」だけ＝収入なし（O-01）
    if (p.lv.metab >= 5 && !RS(p).spFlip) { const M5 = RS(p).metab5Inc; const k = M5 ? M5[p.flags.strong['metab5'] ? 0 : 1] : sc(p, p.flags.strong['metab5'] ? 2 : 1); add('代謝Lv5', k, k, k, 'metab5'); } // T19 #4：metab5Inc [強, 弱]
    const cv3 = organ(p, 'Cv3'); if (cv3) { const n = p.organs.length; const k = sc(p, cv3.strong ? (n >= 9 ? 2 : n >= 6 ? 1 : 0) : (n >= 7 ? 1 : 0)); add('極相体', k, k, k, 'org:Cv3'); }
    { const m1 = organ(p, 'Mg1'), m2 = organ(p, 'Mg2'), m3 = organ(p, 'Mg3'); if (m1) add('呼吸膜', sc(p, m1.strong ? 2 : 1) * (m1.amp ? 2 : 1), 0, 0, 'org:Mg1'); if (m2) add('呼吸腺', sc(p, m2.strong ? 1 : 0) * (m2.amp ? 2 : 1), sc(p, 1) * (m2.amp ? 2 : 1), 0, 'org:Mg2'); if (m3) { const k3 = (RS(p).mg3Inc !== undefined ? RS(p).mg3Inc : sc(p, 1)) * (m3.amp ? 2 : 1); add('呼吸核', k3, k3, RS(p).mg3NoP ? 0 : k3, 'org:Mg3'); } } // T7 代謝系（mg3NoP＝試作：呼吸核の収入から P を外す）
    if (RS(p).lYield) { const rate = RS(p).yieldByRound ? (RS(p).yieldByRound[Math.min(RS(p).yieldByRound.length - 1, (p._round || 0) + 1)] || 0) : RS(p).lYield; const n = Ln * (rate + (p.yieldAdd || 0)) * (p.yieldMul || 1); if (n > 0) { if (RS(p).yieldRes === 'P') add('生命核の産出', 0, 0, n); else { inc.lyield = n; if (p.yieldPick) inc.parts.push(`生命核の産出 ${n}（資源を選択）`); else add('生命核の産出', n, 0, 0); } } } // T5（yieldByRound＝次ラウンド番号で引く）／T7試作 yieldRes='P'
    { const R5 = RS(p); // T15：新系統の収入・特殊器官（器官の枚数は特殊器官自身も数える）
      const fk = lineageCount(p, 'Fk'); if (fk && R5.fkInc) { add('孵化', 0, 0, fk * R5.fkInc); inc.by['org:Fk'] = { E: 0, G: 0, P: R5.fkInc, coop: 0 }; } // 即時の 1 回ぶんは形成した 1 枚ぶん
      if (R5.pulseInc) ['Pu1', 'Pu2'].forEach(id => { const o = organ(p, id); if (o && R5.pulseInc[id]) add(G.ORGANS[id].name, 0, 0, R5.pulseInc[id] * (o.amp ? 2 : 1), 'org:' + id); }); // T22（O-18）：脈動点 P+15・脈動腺 P+25
      if (organ(p, 'Pr2') && R5.propel && R5.propel.pr2P) { const k = R5.propel.pr2P * (p.star | 0); add('遊泳腺', 0, 0, k, 'org:Pr2'); } // T27（O-27）：星海の Lv2 以上 1 つにつき P+6（Lv6 で P+30）
      if (organ(p, 'Nv1') && R5.nv1Inc) add('神経点', 0, R5.nv1Inc, 0, 'org:Nv1'); /* T55（O-147） */ if (organ(p, 'Nv2') && R5.nv2Inc) add('神経網', 0, R5.nv2Inc, 0, 'org:Nv2'); if (organ(p, 'Lm1') && R5.lm1Inc) add('発光点', 0, R5.lm1Inc, 0, 'org:Lm1');
      if (R5.svInc) { if (organ(p, 'Sv1')) add('貯蔵膜', 0, R5.svInc.Sv1, 0, 'org:Sv1'); if (organ(p, 'Sv2')) add('貯蔵腺', R5.svInc.Sv2, 0, 0, 'org:Sv2'); } if (R5.yrInc) { const rn = (o && o.atIncome) ? (p._round || 1) : (p._round || 0) + 1; if (organ(p, 'Yr1')) add('年輪膜', R5.yrInc.Yr1E * rn, 0, 0, 'org:Yr1'); if (organ(p, 'Yr2')) add('年輪腺', 0, R5.yrInc.Yr2Inc * rn, 0, 'org:Yr2'); } /* T49（O-91）年輪：その収入のラウンド数×額（見込みは次のラウンド） */ // T44（O-79）：貯蔵膜 G+4・貯蔵腺 E+9
      if (R5.spInc) p.organs.forEach(o => { const v = (o.flip && R5.spIncB ? R5.spIncB : R5.spInc)[o.id]; /* T63（O-170）裏返した特殊器官は spIncB */ if (!v) return; const n = organCountX(p), key = 'org:' + o.id; if (v.coopFlat) addC(G.ORGANS[o.id].name, v.coopFlat, key); if (v.coop) addC(G.ORGANS[o.id].name, Math.floor(n * v.coop), key); if (v.E || v.G || v.P) add(G.ORGANS[o.id].name, (v.E || 0) * n, (v.G || 0) * n, (v.P || 0) * n, key); }); }
    p.traits.forEach(t => {
      if (t.id === 'IE' && t.strong) add('IE', sc(p, 2), 0, 0);
      if (t.id === 'IG' && t.strong) add('IG', 0, sc(p, 1), 0);
      if (t.id === 'IP' && t.strong) add('IP', 0, 0, sc(p, 3));
      if (t.id === 'IB' && t.strong) add('IB', sc(p, 1), sc(p, 1), 0);
      if (t.id === 'IM') { const k = sc(p, t.strong ? 3 : 2); add('IM', t.res === 'E' ? k : 0, t.res === 'G' ? k : 0, t.res === 'P' ? k : 0); }
      if (t.id === 'NX' && RS(p).nxInc && p.coop <= RS(p).nxInc.coop) add('孤高', RS(p).nxInc.E[t.strong ? 0 : 1], 0, 0, 'trait:NX'); /* T51（O-99）孤高：収入を受け取る時点の協調 */ if (t.id === 'NN' && RS(p).nnGain) { const k = RS(p).nnGain[t.strong ? 0 : 1], n = nnLins(p); add('多様', n >= 1 ? k : 0, n >= 2 ? k : 0, n >= 3 ? k : 0, 'trait:NN'); if (n >= 4) { inc.nnAny = k; inc.parts.push(`多様 好きな資源+${k}（選ぶ）`); } } /* T51（O-99）多様：4 系統の好きな資源は収入のあとに選ぶ（nnAny） */
      if (t.id === 'NY' && RS(p).nyGain) { const k = RS(p).nyGain[t.strong ? 0 : 1] * nySteps(p); add('結実', k, k, k, 'trait:NY'); } // T47（O-88）：繁殖した段×[強 5, 弱 3]（ほかの倍率は掛けない）
    });
    return inc;
  }
  // T19（O-13 #3）：代謝トラックの報酬・器官の収入は、得たその場でも収入 1 回ぶん（以後の毎ラウンドは従来どおり）。生命核の産出・種族の収入は対象外
  function incomeNow(st, p, key, label) {
    if (!RS(p).incNow) return; const b = income(p).by[key]; if (!b || !(b.E || b.G || b.P || b.coop)) return;
    p.E += b.E; p.G += b.G; p.P += b.P; if (b.coop) gainRes(p, 'coop', b.coop);
    if (st._rwInc) ['E', 'G', 'P', 'coop'].forEach(k => { st._rwInc[k] = (st._rwInc[k] || 0) + (b[k] || 0); });
    log(st, p.id, `${p.name}：${label}の収入を今すぐ 1 回（${[b.E ? 'E+' + b.E : '', b.G ? 'G+' + b.G : '', b.P ? 'P+' + b.P : '', b.coop ? '協調+' + b.coop : ''].filter(Boolean).join(' ')}）`);
  }
  // 自由行動（合流進出）を得る。T19（O-13 #2・joinNow）＝得たその場で n 回使う保留（使わなければ消える）。T18 以前＝貯める
  function addShield(st, p, n, src) {
    if (!n) return; if (!RS(p).joinNow) { p.shields += n; return; }
    p.pending.push({ type: 'join', n, src }); log(st, p.id, `${p.name}：合流進出 ${n} 回（${src}・今すぐ使う）`);
  }
  function realGems(p) { return p.gems.body + p.gems.intel + p.gems.social + p.gems.metab; }
  function coef(p) { return 3 + Math.min(4, p.upgrades); }
  // C2 試作：2本係数。繁栄度＝breedBase＋繁殖の段数／成熟度＝collectBase＋収集系の+1（上限 collectMax）
  function coefB(p) { const c2 = RS(p).coef2; return c2 ? (c2.breedBase || 3) + Math.min(c2.breedMax || 2, p.breedUps || 0) : coef(p); }
  function coefC(p) { const c2 = RS(p).coef2; return c2 ? (c2.collectBase || 3) + Math.min(c2.collectMax || 4, p.collectUps || 0) : coef(p); }
  function organ(p, id) { return p.organs.find(o => o.id === id); }
  // T13（第70部 §6・organFx 2）：促進＝E／G の支払い割引（系統内の最大値・増幅で 2 倍）。kind＝'E'（進行・器官・スキャン・復元・増幅）／'G'（形質・器官）
  function cxDisc(p, kind) { const CD = RS(p).cxDisc; if (!CD || RS(p).organFx !== 2) return 0; let m = 0; p.organs.forEach(o => { const d = G.ORGANS[o.id]; if (d && d.lin === 'Cx') m = Math.max(m, ((CD[d.tier - 1] || [0, 0])[kind === 'G' ? 1 : 0] || 0) * (o.amp ? 2 : 1)); }); return m; }
  function restoreE(p) { const RT = RS(p).restore || {}; return Math.max(0, (RT.E || 0) - cxDisc(p, 'E')); } // T13 促進の割引込みの復元 E
  function ampE(p) { const AM = RS(p).amplify || {}; return Math.max(0, (AM.E || 0) - cxDisc(p, 'E')); } // T13 促進の割引込みの増幅 E
  function nrTwoHas(p, l) { return p.nrTwoLin === l || (p.nrTwoLins || []).includes(l); } // 2 枚で完成した系統（nrTwoLin＝T13 の旧記録・nrTwoLins＝T14）
  function nrTwoLeft(p) { return p.nrTwo ? Math.max(0, (p.nrTwoMax || 1) - (p.nrTwoLins || []).length - (p.nrTwoLin ? 1 : 0)) : 0; } // 適応放散で 2 枚完成できる残り系統数
  function lineageDone(p, l) { return lineageCount(p, l) >= 3 || nrTwoHas(p, l); } // T13 適応放散（強）＝2 枚で完成した系統（nrTwoLin）も完成扱い
  function linMax(p, lin, strongV, weakV) { let m = 0; p.organs.forEach(o => { const d = G.ORGANS[o.id]; if (d && d.lin === lin) m = Math.max(m, (o.strong ? strongV : weakV)[d.tier - 1] * (o.amp ? 2 : 1)); }); return m; } // o.amp＝T10 増幅（効果2倍） // 系統内の最大段の値（T7）
  function trait(p, id) { return p.traits.find(t => t.id === id); }
  function traitText(st, tid, strong) { const s = traitText0(st, tid, strong); return RS(st).altar && s ? s.replace(/献上/g, '祭壇') : s; } // O-40：祭壇のセット（T23 以降）は献身などの「献上」を「祭壇」に
  function traitText0(st, tid, strong) { const t = G.TRAITS[tid]; if (!t) return ''; { const ov = (RS(st).traitTextOv || {})[tid]; if (ov) return ov[strong ? 0 : 1]; } /* T42（O-76）：形質の文の差し替え */ if (tid === 'JS' && RS(st).star && RS(st).star.jump === 'half') return `${G.STAR_NAME}を 1 段進めてよい（着く Lv の${G.STAR_CARD_NAME}の 2 種のうち 1 種を 1.5 倍〔切り上げ〕払う・もう 1 種は払わない・Lv6 には入れない）${strong ? '＋進んだら痕跡+1' : ''}（取得時）`; /* T27（O-27） */ if (tid === 'JI' && RS(st).jiCount) return `形質 ${RS(st).jiCount[strong ? 0 : 1]} 枚として数える（自身を含む・神経と同じく知性のゲート・成熟度・知性 Lv4／Lv6 に）`; if (tid === 'JB' && RS(st).jbInv) { const kb = RS(st).jbInv[strong ? 0 : 1], bb = RS(st).bodyBulkLv4; return `生命核の投入 +${kb}（${bb && kb >= bb ? `${kb} 個を同時に投入した扱い・` : ''}生命核は減らない・届けば身体が自動進化）${strong && RS(st).leapStrong === 'gem' ? '＋痕跡+1' : ''}（取得時）`; } /* T29（O-30 ⑤⑥） */ if (strong) { const LS = RS(st).leapStrong; if (LS === 'res' && t.strongRes) return t.strongRes; if (LS === 'gate' && t.strongGate) return t.strongGate; if (LS === 'cap4' && t.strongCap) return t.strongCap; if (LS === 'gem' && t.strongGem) return t.strongGem; if (RS(st).nrTwoN && t.strongTwo2) return t.strongTwo2; if (RS(st).nrMode === 'two' && t.strongTwo) return t.strongTwo; if (RS(st).dvMode === 'triple' && t.strongTriple) return t.strongTriple; if (RS(st).mbMode === 'multi' && t.strongMulti) return t.strongMulti; return t.strong; } if (RS(st).nrTwoN && t.weakTwo) return t.weakTwo; if (RS(st).dvMode === 'triple' && t.weakTriple) return t.weakTriple; return (RS(st).weakTraits2 && t.weak2) ? t.weak2 : t.weak; } // T14：strongGem（跳躍＝痕跡+1）／strongTwo2・weakTwo（適応放散 2 系統／1 系統）／strongTriple・weakTriple（三段進行）／strongMulti（繁殖の同時払い） // T10：弱の新効果文（weak2）
  function lineageCount(p, lin) { return p.organs.filter(o => G.ORGANS[o.id].lin === lin).length; }
  function nvWeight(p, id) { const W = RS(p).nvW; return W ? W[G.ORGANS[id].tier - 1] : (RS(p).nvTrait === 2 ? 2 : 1); } // O-14 nvW（計測用 T19d）＝段ごとの枚数
  function jiExtra(p) { const J = RS(p).jiCount; if (!J) return 0; const t = p.traits.find(x => x.id === 'JI'); return t ? J[t.strong ? 0 : 1] - 1 : 0; } // T29（O-30 ⑤）：知的跳躍は形質 4／3 枚として数える（自身の 1 枚を含む＝上乗せは 3／2）
  function traitCountC(p) { return p.traits.length + jiExtra(p) + (RS(p).nvTrait ? p.organs.filter(o => G.ORGANS[o.id].lin === 'Nv').reduce((a, o) => a + nvWeight(p, o.id), 0) : 0); } // T19（O-13 #5）：nvTrait 2＝神経は各段 形質 2 枚ぶん
  function traitCountWhy(p) { const w = []; const ji = p.traits.find(x => x.id === 'JI'); if (ji && jiExtra(p)) w.push(`知的跳躍（${ji.strong ? '強' : '弱'}）`); if (RS(p).nvTrait) p.organs.filter(o => G.ORGANS[o.id].lin === 'Nv' && nvWeight(p, o.id) > 0).forEach(o => w.push(G.ORGANS[o.id].name)); return w.length ? w.join('・') + 'を含む' : ''; } // O-221：枚数が形質カードの数と違うとき、効いている札の名前を添える（以前は理由を問わず「神経を含む」）・O-222：0 枚と数える神経点は添えない
  function traitCountI(p) { return RS(p).nvTrait === 2 ? traitCountC(p) : p.traits.length; } // 知性 Lv4 の祝福・Lv6 の神の裁定に数える枚数（T19 は神経を含む＝数え方を統一。T18 以前は形質カードだけ）
  function intelCnt6(st, p) { const n = traitCountI(p); return RS(st).lv6IntelFull ? n : Math.max(0, n - 3 * (p.intel4VgN || 0)); } // 知性の神の裁定に数える枚数（T19 #9：Lv4 のぶんを引かない） // T15 神経：知性のゲート・形質 3／6 枚目の成熟度に数える枚数（他の「形質の枚数」には数えない）

  // ---------- コスト計算 ----------
  // 案B（第40部・2026-10-28）：Lv6 はその色の資源で払う。lv6Pay = { body:{L:n}, intel:{G:n}, social:{coop:n}, metab:{E:n} }（数値セットの絶対値）
  function lv6PayDef(x, track) { const d = RS(x).lv6Pay; return d && d[track] ? d[track] : null; }
  function lv6PayE(p, track) { const d = lv6PayDef(p, track); if (!d) return 0; return (d.E || 0) + Math.round((d.G || 0) * 1.5) + (d.L || 0) * (p.lValue || sc(p, 3)) + (d.coop || 0) * sc(p, 1); } // E 換算の目安（物差し：G1＝1.5E・L1＝代用額・協調1≈E1×倍率）
  function lv6CostText(x, track) { const d = lv6PayDef(x, track); if (!d) return ''; return [d.E ? `E${d.E}` : null, d.G ? `G${d.G}` : null, d.L ? `生命核${d.L}` : null, d.coop ? `協調${x && x.traits ? coopCost(x, d.coop, 'lv6') : d.coop}` : null].filter(Boolean).join('+'); }
  function lv6PayNow(st, p, track, useL, discE) { // 支払いを実行して表示文を返す（discE＝進化の恩寵の割引を E の部分にだけ適用）
    const d = lv6PayDef(p, track); const parts = [];
    if (d.L) { if (p.L < d.L) throw new Error(`Lv6には生命核${d.L}が必要です`); p.L -= d.L; investL(p, st, d.L); parts.push(`L${d.L}`); }
    if (d.G) { const r = payG(p, d.G, useL); parts.push(`G${r.G}${r.L ? '+L' + r.L : ''}`); }
    if (d.coop) { const cc = coopCost(p, d.coop, 'lv6'); if (p.coop < cc) throw new Error(`Lv6には協調${cc}が必要です`); p.coop -= cc; parts.push(`協調${cc}`); } // T51（O-99）共生（強）
    if (d.E) { const e = Math.max(0, d.E - (discE || 0)); const r = payE(p, e, useL); parts.push(`E${r.E}${r.L ? '+L' + r.L : ''}`); }
    return parts.join('+');
  }
  function lv6N(st, t, cnt, by, cv) { const fx = RS(st).lv6Fixed; return fx && fx[t] !== undefined ? fx[t] : Math.floor(cnt[t] / (by[t] || cv)); } // T18（O-12）：lv6Fixed＝色ごとの固定の祝福（社会 3）
  function lv6Preview(st, p) { const cv = RS(st).lv6Convert; if (!cv) return 0; const cnt = { body: RS(st).lv6ConvertBodyInv ? (p.lInvested || 0) : p.L, intel: intelCnt6(st, p), social: p.coop, metab: organCountX(p) }; const by = RS(st).lv6ConvertBy || {}; let n = 0; G.TRACKS.forEach(t => { if (p.lv[t] >= 6 && !(RS(st).lv6RealTracks || []).includes(t)) n += lv6N(st, t, cnt, by, cv); }); const S = RS(st).star; if (S && S.top && S.top.judge && (p.star | 0) >= G.STAR_MAX) n += S.top.judge; return n; } // 終了時換算の見込み（画面用・星海 Lv6 も）
  function dvPerm(p) { return RS(p).dvMode === 'perm' ? trait(p, 'DV') : null; } // T42（O-76）：突然変異＝回数なし。弱＝二段で Lv6 に／強＝三段（回数なし）も・三段でも Lv6 に
  function can3(p) { const d = dvPerm(p); return d ? !!d.strong : p.dv3 > 0; } // 三段進化を使えるか
  function multiTop(p) { return !!dvPerm(p); } // 二段・三段で Lv6（星海の最上段）に入れるか
  function multiPlan(p, track, n) { const lv0 = p.lv[track]; const top = multiTop(p) && (RS(p).maxLv || 5) >= 6 ? 6 : 5; if (lv0 + n > top) return null; let sum = 0, lv6 = false; for (let i = 0; i < n; i++) { p.lv[track] = lv0 + i; if (lv0 + i === 5 && lv6PayDef(p, track)) { lv6 = true; continue; } const c = stepCost(p, track); if (c === null) { p.lv[track] = lv0; return null; } sum += c; } p.lv[track] = lv0; return { E: sum + (n === 2 ? (RS(p).doubleStepFee || 0) : 0), lv6 }; } // n 段の E の合計（Lv6 の段はそのトラックの資源で別に払う＝lv6）
  function stepCostTriple(p, track) { const m = multiPlan(p, track, 3); return m ? m.E : null; } // T14 三段進行（突然変異）：3 段分の E の合計（Lv5 まで）
  function stepCostDouble(p, track) { const m = multiPlan(p, track, 2); return m ? m.E : null; } // doubleStepFee＝二段進行の追加コスト（試作・既定 0） // T10 二段進行の合計 E
  function stepCost(p, track, forBonus) {
    const lv = p.lv[track]; if (lv >= (RS(p).maxLv || 5)) return null;
    if (lv === 4 && RS(p).lv5G) { const g = gateReq(p, track); if (g && g.have >= g.need) return 0; } // 試作 lv5G：ゲート充足ならEは不要（Gのみ）
    let base = (track === 'body' && RS(p).bodyStep) ? RS(p).bodyStep[lv] : RS(p).step[lv]; let d = 0; // 試作 bodyStep：身体だけ別のコスト表
    if (lv === 5 && RS(p).lv6E) base = RS(p).lv6E; // 試作 lv6E：Lv6 のEコストを全トラック統一
    if (lv === 5 && lv6PayDef(p, track)) return lv6PayE(p, track); // 案B：Lv6 は色別コスト。ここでは E 換算の目安を返す（支払いは lv6PayNow）
    if (track === 'body') { if (trait(p, 'DB') && trait(p, 'DB').strong) d += sc(p, 2); d += p.next.body; }
    if (track === 'intel') { if (trait(p, 'DI') && trait(p, 'DI').strong) d += sc(p, 2); d += p.next.intel; }
    const dv = trait(p, 'DV'); if (dv && RS(p).dvMode !== 'triple' && RS(p).dvMode !== 'perm') d += RS(p).dvDisc ? RS(p).dvDisc[dv.strong ? 0 : 1] : sc(p, dv.strong ? 2 : 1); // T10 dvDisc＝[強, 弱] の絶対値／T14（dvMode 'triple'）は割引なし＝三段進行
    const xd = trait(p, 'XD'); if (xd) d += sc(p, xd.strong ? 3 : 2); // 試作 上位形質・適応爆発
    const da = trait(p, 'DA'); if (da && da.strong && da.track === track) d += sc(p, 1);
    d += p.next.any;
    const ca2 = organ(p, 'Ca2'); if (ca2 && (ca2.strong || p.uses.ca2 < 3)) d += sc(p, 1);
    const ca3 = organ(p, 'Ca3'); if (ca3) d += sc(p, ca3.strong ? 2 : 1);
    d += RS(p).organFx === 2 ? cxDisc(p, 'E') : sc(p, linMax(p, 'Cx', [1, 2, 3], [1, 1, 2])); // T7 促進系／T13 促進＝E の支払い割引
    let c = Math.max(ceilHalf(base), base - d);
    c = applyRh2(p, c);
    return c;
  }
  function applyRh2(p, c) {
    if (p.round.firstDone) return c;
    const o = organ(p, 'Rh2'); if (!o) return c;
    return Math.max(sc(p, 1), c - sc(p, o.strong ? 3 : 1));
  }
  function lateFee(p) { const f = RS(p).organLateFee; return f === undefined ? 1 : f; } // 器官の後追い料（基準単位）。T25（O-23）は 0＝廃止（`|| 1` だと 0 が 1 に戻る）
  function altFuelP(p, e) { const r = p.altFuel; if (!r) return null; return Math.ceil((e * r[0]) / r[1]); } // 代替燃料：E e ぶんを P で払うときの必要 P（切り上げ）
  // O-227（T71）異形を持つ人が、その器官を今形成できるか：強＝持っていなければどの形態でも／弱＝下の形態がそろっているか、第 1 形態を持つ系統の第 3 形態
  function formOk(p, oid) { const kg = trait(p, 'KG'), d = G.ORGANS[oid]; if (organ(p, oid)) return false; const has = (t) => !!organ(p, d.lin + t); let low = true; for (let t = 1; t < d.tier; t++) if (!has(t)) low = false; return low || (!!kg && (kg.strong || (d.tier === 3 && has(1)))); }
  function organCost(st, p, oid, full, anyTier, mul) { // full＝定価（一気立て・T15 の差額払いを使わない）／anyTier＝まだ順番が来ていない上の段も、急速形成で建てるときの値段を返す（表示用・2026-11-09 v3.88）
    const lin = G.ORGANS[oid].lin; const tier = G.ORGANS[oid].tier; const n0 = lineageCount(p, lin);
    if (trait(p, 'KG') ? !(formOk(p, oid) || (anyTier && !organ(p, oid))) : (tier !== n0 + 1 && !(anyTier && tier > n0))) return null; const n = tier - 1; // 階層順に建造（O-227（T71）異形は formOk）
    const first = st.shared.organFirst[oid] === undefined || st.shared.organFirst[oid] === p.id;
    const strong = RS(p).organSameEffect ? true : first; // 試作 organSameEffect：後続も同じ効果（先着の差は値段だけ）
    const ctab = ((RS(p).organCostBy || {})[lin] || RS(p).organCost || G.ORGAN_COST); let [e, g] = ctab[n]; if (mul) { e *= mul; g *= mul; } /* T55（O-147）burstMul：急速形成の 2 枚目から 3 倍（値引きはその後） */ const list = { E: e, G: g }; let diff = null; if (RS(p).organCumulative && n > 0 && !full) { diff = { E: ctab[n - 1][0], G: ctab[n - 1][1] }; e -= diff.E; g = Math.max(0, g - diff.G); } // T15 差額払い：1 つ前の段の定価（E・G とも）を引く（一気立て＝full は引かない）
    if (!first) { if (RS(p).organSameEffect) { if (!p.organNoG) e += sc(p, lateFee(p)); } else g = 0; } if (p.organNoG) g = 0; // T10 代謝 Lv4：G なし＋後追い料なし // organCostBy：系統別のコスト表／organLateFee：後追い料（基準単位）
    if (RS(p).organEscalate) e += Math.floor(p.organs.length / RS(p).organEscalate); // T4：所持器官数が増えるほど建造コスト+1E（N枚ごと）
    const ca1 = organ(p, 'Ca1'); if (ca1 && (ca1.strong || p.uses.ca1 < 3)) e -= sc(p, 1);
    const ca3 = organ(p, 'Ca3'); if (ca3) e -= sc(p, ca3.strong ? 2 : 1);
    if (p.symbiosis && st.players.some(q => q.id !== p.id && q.organs.some(o => G.ORGANS[o.id].lin === lin))) g = p.symbiosis === 'free' ? 0 : Math.max(0, g - sc(p, 1)); // 第42部 N8 共生：他者が同系統を持っていれば G なし（弱は G-1）
    if (RS(p).organFx === 2) { e -= cxDisc(p, 'E'); g = Math.max(0, g - cxDisc(p, 'G')); } // T13 促進
    e = Math.max(sc(p, 1), e);
    e = applyRh2(p, e);
    { const nd = trait(p, 'ND'); if (nd && RS(p).ndDisc) e = Math.max(0, e - RS(p).ndDisc[nd.strong ? 0 : 1]); } // T44（O-79）分化：ほかの値引きを全部掛けた後の E から −5／−3（下限 0）
    return { E: e, G: g, strong, first, list, diff };
  }
  function traitCost(st, p, tid, viaReward, wantWeak) {
    const t = G.TRAITS[tid];
    const strong = ((RS(p).traitChoice && wantWeak) || wantWeak === 'force') ? false : (st.shared.traitFirst[tid] === undefined || st.shared.traitFirst[tid] === p.id || p.alwaysStrong); // traitChoice：弱を選べる
    const tw = (RS(p).traitCosts || {})[tid] || (RS(p).traitCostTweak ? { DV: [6, 5], DG: [5, 4], MB: [5, 4] }[tid] : null); // T7 traitCosts／試作 traitCostTweak
    let c = (tw || t.cost)[strong ? 0 : 1]; if (RS(p).traitCostMul) c = Math.ceil(c * RS(p).traitCostMul); // 試作 traitCostMul
    c -= p.traitDisc;
    const tr1 = organ(p, 'Tr1'); if (tr1 && (tr1.strong || p.uses.tr1 < 3)) c -= sc(p, 1);
    const tr2 = organ(p, 'Tr2'); if (tr2) c -= sc(p, tr2.strong ? 2 : 1);
    const tr3 = organ(p, 'Tr3'); if (tr3) c -= sc(p, tr3.strong ? 3 : 2);
    c -= RS(p).tlDiscV ? linMax(p, 'Tl', RS(p).tlDiscV, RS(p).tlDiscV) : sc(p, linMax(p, 'Tl', [2, 3, 4], [1, 2, 3])); // T7 転写系：系統内の最大値（T55 tlDiscV＝転写腺は足さない）
    if (RS(p).organFx === 2) c -= cxDisc(p, 'G'); // T13 促進＝G の支払い割引
    if (viaReward === 'free') return { G: 0, strong }; // T13 転写核：形質 1 枚無料
    if (viaReward) c -= viaReward;
    if (p.nextTraitDisc) c -= p.nextTraitDisc; // T10 知性 Lv3★ 弱：次の形質 -9G
    if (p.nextTraitFree) { const bs = (tw || t.cost); return { G: strong ? Math.max(0, bs[0] - bs[1]) : 0, strong }; } // T10 知性 Lv3★ 強：次の形質は弱なら無料・強は差額
    const floor = RS(p).noFloor ? 0 : RS(p).traitHalfFloor ? Math.max(1, ceilHalf(Math.ceil(t.cost[strong ? 0 : 1] * (RS(p).traitCostMul || 1)))) : sc(p, 1); // 試作 traitHalfFloor：元コストの半分（切上）を下回らない
    return { G: Math.max(floor, c), strong };
  }
  function massCost(p, kind) {
    const R = RS(p); let c = R.massCost;
    const mc = trait(p, 'MC');
    // 2026-11-04 試作 mcMode='freeOnce'（ユーザー案）：強＝次の大量消費1回を無料（コスト0）・弱＝常時 −mcDiscWeak（無指定なら mcDisc）。既定（未指定）は従来＝強 恒久 −mcDisc・弱 1回 −mcDisc（p.next.mass）
    const freeOnce = R.mcMode === 'freeOnce'; const mcFree = !!(mc && freeOnce && mc.strong && p.mcFree);
    const disc = freeOnce ? (mc && !mc.strong ? (R.mcDiscWeak !== undefined ? R.mcDiscWeak : R.mcDisc) : (mc && R.mcStrongPerm ? R.mcStrongPerm : 0)) : (mc && mc.strong ? R.mcDisc : 0); // T53（O-137）mcStrongPerm：耐性の強＝恒久の軽減（次の 1 回無料はなし）
    const sub = disc + p.next.mass; const after = !!R.mcAfterCap; // 2026-11-04 試作 mcAfterCap：軽減を代謝/社会の固定コスト（mmCost/msCost）の後に引く＝代謝にも効く（既定は固定コストが先＝代謝は実質対象外）
    if (!after) c -= sub;
    const md = R.massDiscMetab ? ((p.lv.metab || 1) - 1) * R.massDiscMetab : 0; // O-35 計測のみ massDiscMetab：淘汰 4 種の P を（代謝 Lv−1）×massDiscMetab 軽減（身体・知性は今の下限・社会・代謝は 0 まで）
    if (kind === 'MB') { c -= p.massDisc; const mb = trait(p, 'MB'); if (mb) c -= (mb.strong || R.mbDiscWeak === undefined) ? R.mbDisc : R.mbDiscWeak; if (after) c -= sub; c -= md; return mcFree ? 0 : Math.max(R.massMin.body, c); }
    if (kind === 'MM' && R.mmCost) c = Math.min(c, R.mmCost); // 試作 mmCost
    if (kind === 'MS' && R.msCost) c = Math.min(c, R.msCost); // 試作 msCost
    if (after) c -= sub;
    if (md) { c -= md; if (kind === 'MS' || kind === 'MM') return mcFree ? 0 : Math.max(0, c); }
    return mcFree ? 0 : Math.max(R.massMin.other, c);
  }
  // T3：トラックの次のLvに必要な収集物（gates）。無ければ null
  function gateCount(p, track) {
    let n = track === 'metab' ? p.organs.length : track === 'intel' ? traitCountC(p) : track === 'social' ? (RS(p).coopGateTotal ? (p.coopGained || 0) : p.coop) : RS(p).bodyAxis === 'L' ? (p.lInvested || 0) : (RS(p).pInvKinds === 'bodyOnly' ? (p.pInvBody || 0) : (p.pInv || 0));
    if (p.gateBonus && p.gateBonus[track]) n += p.gateBonus[track]; // T7 器官T3の強：ゲート+1
    if (RS(p).traitGateBoost) { // 試作：割引系形質を収集の加速に（強＝+1・弱＝0。DVは全色・強+1／弱は身体と知性のみ）
      const b = (id) => { const t = trait(p, id); return t ? (t.strong ? 1 : 0) : 0; };
      if (track === 'body') n += b('DB'); if (track === 'intel') n += b('DI');
      const da = trait(p, 'DA'); if (da && da.strong && da.track === track) n += 1;
      const dv = trait(p, 'DV'); if (dv) { if (dv.strong) n += 1; else if (track === 'body' || track === 'intel') n += 1; }
    }
    return n;
  }
  function gateLabel(st, t) { return t === 'body' && RS(st).bodyAxis === 'L' ? (RS(st).noAdapt ? G.GATE_LABEL_L.replace('・適応進化', '').replace('（支払い・緊急進出）', `（支払い・緊急進出${RS(st).breedL ? '・繁殖' : ''}）`) : G.GATE_LABEL_L) : G.GATE_LABEL[t]; }
  function gateNote(st, t, lv) { const R = RS(st); return (t === 'body' && lv === 4 && R.bodyAxis === 'L' && R.bodyBulkLv4) ? `（うち1回は${R.bodyBulkLv4}個を同時に投入）` : ''; } // 身体Lv4の一括投入条件の注記
  function gateShort(st, t) { return t === 'body' && RS(st).bodyAxis === 'L' ? G.GATE_SHORT_L : G.GATE_SHORT[t]; }
  function investL(p, st, n) { if (RS(p).bodyAxis !== 'L' || n === 0) return; /* 2026-12-25：献身で払いが 0 になった口は投入に数えない（前は 1 と数えていた） */ const k = RS(p).lInvestByCount ? Math.max(1, n || 1) : 1; const r = p._round || 0; if (RS(p).lInvPerRound) { if (p._lInvRound === r) { p.lInvestedRaw = (p.lInvestedRaw || 0) + k; return; } p._lInvRound = r; } p.lInvested = (p.lInvested || 0) + k; if (RS(p).investPrepay) { const RN = RS(p).rounds || G.ROUNDS; const e = Math.max(0, RN - r); if (e > 0) { p.E += e; p._prepay = (p._prepay || 0) + e; } } } // 投入回数（lInvPerRound＝1R1回だけ加算／investPrepay＝残R数ぶんのE即時）
  function gateReq(p, track) { const g = RS(p).gates; if (!g) return null; const next = p.lv[track] + 1; if (next > 5) return null; return { need: g[track][next], have: gateCount(p, track) }; }
  // T3：収集物の数で「到達済みとみなす段」（autoLv）。この段までは自動で上がる。Eでの進行は制限なし（v3.16で先買い1段の制限を撤廃）
  function autoLv(p, track) { const g = RS(p).gates; if (!g) return null; const have = gateCount(p, track); const cap = RS(p).lv5G ? 4 : 5; let l = RS(p).lv0 ? 0 : 1; while (l < cap && have >= g[track][l + 1]) { if (track === 'body' && l === 3 && RS(p).bodyBulkLv4 && !p.lBulk) break; l++; } return l; } // 試作 bodyBulkLv4：身体Lv4は「2個以上を同時投入」した経験が要る
  // 報酬の連鎖（協調+1→社会 等）も拾うため、安定するまで繰り返す
  function syncGates(st, p) {
    if (!RS(p).gates) return;
    for (let guard = 0; guard < 20; guard++) {
      const t = G.TRACKS.find(tr => p.lv[tr] < autoLv(p, tr));
      if (!t) break;
      advanceTrack(st, p, t, `${gateLabel(st, t)}${gateCount(p, t)}で自動進化`);
    }
  }
  function tribVg(p, k) { const t = RS(p).tributeVg; return t && typeof t === 'object' ? (t[k] !== undefined ? t[k] : 1) : (t || 1); }
  function tribReal(p, k) { const t = RS(p).tributeReal; return t ? (t[k] || 0) : 0; } // 試作 tributeReal（第71部 §16）：祭壇の品目ごとの痕跡数 {G,L,coop}。祝福の数は tributeVg の品目別の値（0 も可）
  function tribOut(st, p, k, track, label) { const vg = tribVg(p, k), tr = tribReal(p, k); p.gemsets += vg; if (tr) addGem(st, p, track, tr, `献上（${label}）`); return '→ ' + [vg ? `祝福 ${p.gemsets}` : '', tr ? `痕跡+${tr}` : ''].filter(Boolean).join('・'); } // tributeVg：献上1回の祝福数（T10 は v3.67 から 2＝祭壇）
  // v3.70 増幅の対象（第68部・ユーザー決定）：amplify.lins（系統）＋ amplify.organs（個別）。buildOnly＝建造時効果の器官（建造と同時の増幅だけ）。未設定＝代謝・転写・促進
  function ampOk(x, oid, built) { const AM = RS(x).amplify; if (!AM) return false; const d = G.ORGANS[oid]; if (!d) return false; if (built && (AM.buildOnly || []).includes(oid)) return false; return (AM.lins || ['Mg', 'Tl', 'Cx']).includes(d.lin) || (AM.organs || []).includes(oid); }
  function ampTargetText(x) { const AM = RS(x).amplify || {}; const lins = (AM.lins || ['Mg', 'Tl', 'Cx']).map(l => G.LINEAGES[l]).join('・'); const os = (AM.organs || []).map(id => G.ORGANS[id].name).join('・'); const bo = (AM.buildOnly || []).map(id => G.ORGANS[id].name).join('・'); return os ? `${lins}の器官と${os}。数の効果だけ2倍${bo ? '・' + bo + 'は形成と同時のみ' : ''}` : lins; }
  function tribOutText(x, k) { const vg = tribVg(x, k), tr = tribReal(x, k); const a = []; if (tr) a.push(`痕跡+${tr}`); if (vg) a.push(`祝福+${vg}`); return a.join('・') || '—'; } // T14（第71部 §16 M-a）：祭壇の出力の表示（遺伝子＝痕跡+1・祝福+1／生命核＝痕跡+2／協調＝祝福+2）
  function tribLimitText(x) { return RS(x).tributeOnceGame ? '個人ボードの祭壇・1ゲームに1回' : '各自1ラウンド1回'; } // v3.67 祭壇（第67部 案 B）
  function breedCost(p) { if (breedLeft(p) <= 0) return null; const mb = trait(p, 'MB'); const c = RS(p).breed[p.breed]; if (mb && !mb.strong && RS(p).mbBreedDiscWeak !== undefined) return Math.max(RS(p).noFloor ? 0 : sc(p, 10), c - RS(p).mbBreedDiscWeak); return mb && mb.strong ? (RS(p).mbMode === 'multi' ? c : RS(p).mbBreedDisc !== undefined ? Math.max(sc(p, 10), c - sc(p, RS(p).mbBreedDisc)) : Math.ceil(c / 2)) : c; } // mbMode 'multi'（T14）：強の割引なし（代わりに同時払い 2 段ずつ）
  function breedLeft(p) { const R = RS(p); const n = R.breed.length - p.breed; return R.star && R.coef2 ? Math.min(n, prosRoom(p)) : n; } // T25（O-23）：繁殖は「繁栄度 ×7 まで」（星海の先駆で繁栄度を得た人は 1 段少ない）
  function breedMaxN(p) { const mb = trait(p, 'MB'); return RS(p).mbMode === 'multi' && mb && mb.strong ? (RS(p).mbBreedN || 2) : 1; } // T14 繁殖変換：P 払い・L 払いそれぞれの上限段数（増殖暴走の強で 2） // mbBreedDisc：増殖暴走の強＝各段 -N（旧は半減） // 段数＝breed 配列の長さ（C2 で上限を伸ばす試作）
  function gemsetPrice(p) { const T = RS(p).tribute; if (T && T.flatG) return sc(p, T.flatG); return sc(p, Math.max(G.GEMSET_FLOOR, G.GEMSET_BASE - p.traits.length - (RS(p).gemsetCoopDisc ? Math.floor(p.coop / 2) : 0))) + (RS(p).gemsetEscalate && !p.gemsetNoEsc ? RS(p).gemsetEscalate * p.gemsets : 0); } // tribute.flatG：献上（遺伝子）は定額 // 試作 gemsetEscalate：購入ごとに+N／gemsetCoopDisc：−協調÷2
  function pbGain(x) { const v = RS(x).pbGain; let g = v !== undefined ? v : sc(x, 10); const pl = RS(x).pbLv; if (pl && x && x.lv) g += ((x.lv.body || 1) - 1) * pl + ((x.lv.intel || 1) - 1) * pl; return g + pbAdd(x); }
  function pbBase(x) { return pbGain(x) - pbAdd(x); } // T33（O-51）：倍率が掛かる基礎（25）
  function pbAdd(x, lv) { const b = RS(x).pbBodyLv; if (!b || !x || !x.lv) return 0; return b * (lv || x.lv.body || 1); } // T33（O-51）pbBodyLv：自己複製に 身体 Lv×5（倍にしない）。st を渡したときは 0（表示は基礎だけ） // O-34 計測のみ pbLv：自己複製の P に（身体 Lv−1＋知性 Lv−1）×pbLv
  function massRet(p) { const R = RS(p), k = R.massRetMetab; return k ? ((p.lv.metab || 1) - (R.lvTimes ? 0 : 1)) * k : 0; } // O-36 massRetMetab：淘汰 4 種を実行したあと返る P（実行した時点の代謝 Lv）＝（代謝 Lv−1）×k／T30（O-37 追記）lvTimes：代謝 Lv×k
  function mmForm(st) { const R = RS(st), b = R.mmGain || sc(st, 10), k = R.mmLv; if (!k) return null; return R.lvTimes ? { E: `E${b - k}＋身体 Lv×${k}`, G: `G${b - k}＋知性 Lv×${k}` } : { E: `E${b}＋（身体 Lv−1）×${k}`, G: `G${b}＋（知性 Lv−1）×${k}` }; } // 淘汰（代謝）の式の表示（T30＝E15＋身体 Lv×5・値は（Lv−1）×5＋20 と同じ）
  function retForm(st) { const R = RS(st), k = R.massRetMetab; return k ? (R.lvTimes ? `代謝 Lv×${k}` : `（代謝 Lv−1）×${k}`) : ''; } // 淘汰 4 種のあと返る P の式の表示
  function lvIn(p, t) { return RS(p).lvAfter ? Math.max(p.lv[t] || 1, autoLv(p, t) || 0) : p.lv[t] || 1; } // O-234（T72）：この手の払い・先の効果で届いた段も入れた Lv（段を上げる処理と報酬は手の終わりのまま）
  function mmGainOf(p) { const R = RS(p), b = R.mmGain || sc(p, 10), k = R.mmLv || 0, km = R.mmLvMetab || 0, m = ((p.lv.metab || 1) - 1) * km; return { E: b + (lvIn(p, 'body') - 1) * k + m, G: b + (lvIn(p, 'intel') - 1) * k + m }; } // O-35 計測のみ mmLvMetab：E・G とも（代謝 Lv−1）×mmLvMetab // O-34 計測のみ mmLv：淘汰（代謝）の E に（身体 Lv−1）×mmLv／G に（知性 Lv−1）×mmLv
  function mmMax(p) { const m = RS(p).mmMulti, b4 = p.lv.body >= 4, i4 = p.lv.intel >= 4; return m === 'both' ? (b4 ? (i4 ? 3 : 2) : 1) : m === 'either' ? (b4 || i4 ? 2 : 1) : 1; } // O-34 計測のみ mmMulti：1 手で複数口（both＝身体 Lv4 で 2・さらに知性 Lv4 で 3／either＝どちらか Lv4 で 2） // pbGain：Pブーストの獲得量（数値セットの絶対値。未指定は P10×倍率）
  function pbCost(p) { if (RS(p).pbG !== undefined) return RS(p).pbG; /* T32（O-47）：自己複製は払いなし */ const tr3 = organ(p, 'Tr3'); return Math.max(sc(p, 1), sc(p, 2) - (tr3 ? sc(p, tr3.strong ? 3 : 2) : 0)); }

  // ---------- 支払い ----------
  // pay: {E:n} を E と L（1L=3E）で支払う。useL = 使うL個数
  function payE(p, amount, useL) {
    useL = useL | 0; if (useL > 0 && RS(p).noLSub) throw new Error('生命核は E の代わりに払えません'); // T22（O-17・第71部 §53）：代用払いの廃止
    if (useL > p.L) throw new Error(`生命核が足りません（指定L${useL}・所持L${p.L}）`);
    const lv = p.lValue || sc(p, 3); const covered = useL * lv; const needE = Math.max(0, amount - covered);
    if (p.E < needE) throw new Error(`エネルギーが足りません（必要E${amount}・所持E${p.E}${p.L && !RS(p).noLSub ? `・生命核1=E${lv}で補えます` : ''}）`);
    p.E -= needE; p.L -= useL; if (useL > 0) investL(p, null, useL); if (RS(p).bodyBulkLv4 && useL >= RS(p).bodyBulkLv4) p.lBulk = true;
    return { E: needE, L: useL };
  }
  function payG(p, amount, useL) {
    useL = useL | 0; if (useL > 0 && RS(p).noLSub) throw new Error('生命核は G の代わりに払えません'); if (useL > p.L) throw new Error(`生命核が足りません（指定L${useL}・所持L${p.L}）`);
    const lv = p.lValue || sc(p, 3); const needG = Math.max(0, amount - useL * lv); if (p.G < needG) throw new Error(`遺伝子が足りません（必要G${amount}・所持G${p.G}${p.L && !RS(p).noLSub ? `・生命核1=G${lv}で補えます` : ''}）`);
    p.G -= needG; p.L -= useL; if (useL > 0) investL(p, null, useL); if (RS(p).bodyBulkLv4 && useL >= RS(p).bodyBulkLv4) p.lBulk = true; return { G: needG, L: useL };
  }

  // ---------- 共通：アクション開始・終了 ----------
  function assertTurn(st, pid) { if (st.phase !== 'play') throw new Error('プレイ中ではありません'); if (cur(st).id !== pid) throw new Error('手番ではありません'); }
  function useToken(p, needW) {
    if (needW) { if (p.left.W <= 0) throw new Error(`ワーカーが必要です（残りワーカー0${p.left.AT ? '・ATは資源獲得・器官形成・淘汰・形質獲得等に使えます' : ''}）`); p.left.W -= 1; return 'W'; }
    if (p.left.AT > 0) { p.left.AT -= 1; return 'AT'; }
    if (p.left.W > 0) { p.left.W -= 1; return 'W'; }
    throw new Error('このラウンドのワーカーを使い切っています');
  }
  // 早取り排他のキー：統合4ではグループ（RE/RG/RP/RA）単位、現行はスロット単位
  function usedKey(st, slotId) { return st.slotSet === 'm4' && G.RES_GROUP_OF[slotId] ? G.RES_GROUP_OF[slotId] : slotId; }
  function slotUsedBy(st, slotId) { return st.shared.used[usedKey(st, slotId)]; }
  function claimSlot(st, p, slotId, opt) {
    opt = opt || {};
    const s = G.SLOT_BY_ID[slotId];
    if (!s.excl) return { bypass: null };
    const key = usedKey(st, slotId);
    if (st.shared.used[key] === undefined) { st.shared.used[key] = p.id; return { bypass: null }; }
    if (opt.second) { // O-39 計測のみ massSecond：使用済みの淘汰に 2 人目として入る（W1＝協調 3／W2＝生命核 1・投入に数える／W3＝払いなし）。1 R に 2 人まで・同じ人は同じ淘汰に 2 回入れない
      const ms = RS(p).massSecond; if (!ms || s.group !== 'mass') throw new Error('この数値セットに淘汰の 2 人目はありません');
      if (st.shared.used[key] === p.id || st.shared.used[key + '#2'] === p.id) throw new Error(MASS_MINE);
      if (st.shared.used[key + '#2'] !== undefined) throw new Error(MASS_FULL);
      const msC = coopCost(p, ms.coop || 0, 'second'); /* T51（O-99）共生・寄生腺 */ const pay = ms.pay === 'either' ? (opt.secondPay || (p.coop >= msC ? 'coop' : 'L')) : ms.pay, n = pay === 'coop' ? (ms.pay === 'either' ? msC : coopCost(p, ms.n, 'second')) : ms.pay === 'either' ? ms[pay] : ms.n; // T31（O-44）：pay 'either'＝協調 ms.coop か生命核 ms.L を打つ人が選ぶ（secondPay）
      if (ms.pay === 'either' && !['coop', 'L'].includes(pay)) throw new Error('2 人目の払いは協調か生命核です');
      const msW = `この淘汰はこのラウンドに ${P(st, st.shared.used[key]).name} が使いました。2 人目として入るには`; // O-212：だれが使ったかと払うもの
      if (ms.pay === 'either' && p.coop < msC && p.L < ms.L) throw new Error(`${msW}協調${msC}か生命核${ms.L}が要ります`);
      if (pay === 'coop') { if (p.coop < n) throw new Error(`${msW}協調${n}が要ります`); p.coop -= n; opt.secondPaid = `協調${n}`; }
      else if (pay === 'L') { if (p.L < n) throw new Error(`${msW}生命核${n}が要ります`); p.L -= n; investL(p, st, n); opt.secondPaid = `生命核${n}`; }
      st.shared.used[key + '#2'] = p.id; return { bypass: 'second', paid: opt.secondPaid };
    }
    // 使用済み：突破手段
    if (opt.bodyMass && p.flags.strong['body5'] && RS(p).bodyAxis !== 'L') { if (RS(p).body5Once) { if (p.round.mbBypass) throw new Error('身体Lv5★の排他無視はこの数値セットでは1ラウンド1回です'); p.round.mbBypass = true; } return { bypass: 'body5' }; }
    if (!p.round.firstDone) { const o = organ(p, 'Rh3'); if (o && (o.strong || p.uses.rh3 < 3)) { if (!o.strong) p.uses.rh3 += 1; return { bypass: 'Rh3' }; } }
    if (p.traitSlotFree && G.TRAIT_SLOTS.includes(slotId)) return { bypass: 'intel2' }; // O-36 計測のみ intelFlip：知性 Lv2＝形質獲得の枠に、使用済みでも払いなしで入れる
    // 突破できるスロット：資源獲得（現行）＋形質購入2枠（拡張x1）。手段＝緊急発進（L1）／協調発進（協調2個・拡張x1）
    const byp = bypassable(st, slotId, p);
    if (opt.mimic && (G.RES_SLOTS.includes(slotId) || (slotId === 'PB' && RS(p).nmPB)) && p.mimic) { /* T55（O-147）nmPB：擬態で自己複製も */ if (p.round.mimicUsed) throw new Error('擬態は 1 ラウンドに 1 回です'); if (p.mimic !== 'free') { const me = sc(p, parseInt(String(p.mimic).slice(1), 10) || 3); if (p.E < me) throw new Error(`擬態（弱）にはE${me}が必要です`); p.E -= me; } p.round.mimicUsed = true; return { bypass: 'mimic' }; } // T7 擬態
    const bypL = byp && !RS(p).launchFree; // T18（O-12）：使用済みの枠への緊急進出は廃止（後乗りは協調進出だけ）
    if (opt.useL && bypL) { if (p.L <= 0) throw new Error('生命核がありません'); p.L -= 1; investL(p, null); return { bypass: 'L' }; }
    const bypC = byp || coopBypassable(st, slotId, p); // 試作 bypassCoopWide：協調発進は大量消費・発現の枠も突破できる（緊急発進の対象は変えない）
    if (opt.useCoop && bypC && st.ext === 'x1') { const bc = coopCost(p, RS(p).bypassCoopCost || 2, 'bypass'); if (p.coop < bc) throw new Error(`協調が${bc}個ありません`); p.coop -= bc; oracleHit(st, p, 'OLA'); return { bypass: 'coop' }; }
    const bc0 = coopCost(p, RS(p).bypassCoopCost || 2, 'bypass'); const ways = [bypL && p.L > 0 ? '緊急進出＝生命核1' : null, bypC && st.ext === 'x1' && p.coop >= bc0 ? `協調進出＝協調${bc0}` : null].filter(Boolean);
    throw new Error(usedMsg(st, p, slotId, bypC ? (ways.length ? `${ways.join('／')}で使えます` : bypL ? '生命核があれば緊急進出で使えます' : `協調${bc0}があれば協調進出で使えます`) : null));
  }
  // O-212（2026-12-08 ユーザー承認）：使用済みの枠の断りの文＝札の名前で・理由（1 ラウンドに何人まで）が分かる形に（旧「このスロットは今ラウンド P1 が使用済みです（次のラウンドまで待ってください）」）
  const MASS_MINE = 'この淘汰はこのラウンドにもう使いました（同じ淘汰は 1 ラウンドに 1 回）', MASS_FULL = 'この淘汰はこのラウンドに 2 人が使いました（1 つの淘汰は 1 ラウンドに 2 人まで）';
  function usedMsg(st, p, slotId, how) {
    const key = usedKey(st, slotId), u = st.shared.used[key], s = G.SLOT_BY_ID[slotId];
    if (s.group === 'mass' && RS(p).massSecond) { const u2 = st.shared.used[key + '#2']; if (u === p.id || u2 === p.id) return MASS_MINE + (how ? `（${how}）` : ''); if (u2 !== undefined) return MASS_FULL + (how ? `（${how}）` : ''); return `この淘汰はこのラウンドに ${P(st, u).name} が使いました（${how || '2 人目として入れます'}）`; }
    const nm = `「${s.name}」`;
    return (u === p.id ? `${nm}はこのラウンドにもう使いました` : `${nm}はこのラウンドに ${P(st, u).name} が使いました`) + `（${how || '1 つの枠は 1 ラウンドに 1 人'}）`;
  }
  // 試作 bypassCoopWide（2026-10-26・第39部）：協調発進の突破対象に大量消費4枠と発現を加える（拡張x1）。緊急発進（L）の対象は bypassable のまま
  function coopBypassable(st, slotId, p) { if (!(RS(p).bypassCoopWide && st.ext === 'x1')) return false; const s = G.SLOT_BY_ID[slotId]; return !!s && (s.group === 'mass' || slotId === 'EXP'); }
  function bypassable(st, slotId, p) { if (G.RES_SLOTS.includes(slotId) || slotId === 'PB' || (st.ext === 'x1' && G.TRAIT_SLOTS.includes(slotId))) return true; /* 2026-11-05 ユーザー指示：Pブースト購入も緊急発進（L1）・協調発進の対象に（Wなし実行・祝福枠の扱いは従来どおり） */ if (p && p.bypassWide) { const s = G.SLOT_BY_ID[slotId]; return !!s && (s.group === 'mass' || slotId === 'GEM' || G.TRAIT_SLOTS.includes(slotId)); } return false; } // T5 身体Lv3★強：緊急発進の対象に大量消費・宝石セット・形質購入
  const bypassDesc = (b) => b === 'second' ? '2 人目として入る' : b === 'L' ? '緊急進出（L-1）' : b === 'coop' ? '協調進出' : b === 'mimic' ? '擬態' : b === 'intel2' ? '知性 Lv2 で入る' : `排他突破（${b}）`;
  // コマを置かない実行（Wなし実行）用：使用可否だけ判定し、使用済みにはしない
  function peekSlot(st, p, slotId, opt) {
    opt = opt || {};
    const key = usedKey(st, slotId);
    if (st.shared.used[key] === undefined) return { bypass: null };
    if (opt.useL && G.RES_SLOTS.includes(slotId) && !RS(p).launchFree) { if (p.L <= 0) throw new Error('生命核がありません'); p.L -= 1; investL(p, null); return { bypass: 'L' }; }
    throw new Error(usedMsg(st, p, slotId, `自由行動でも使えません${p.L > 0 && !RS(p).launchFree ? '・緊急進出＝生命核1で使えます' : ''}`));
  }
  function afterAction(st, p, desc, tokenUsed) {
    p.round.firstDone = true;
    if (tokenUsed) log(st, p.id, `${p.name}：${desc}`, 'act'); else log(st, p.id, `${p.name}：${desc}（ワーカー消費なし）`, 'act');
  }
  function advanceTurn(st) {
    // pending がある間は手番を進めない
    const c = cur(st); if (c.pending.length) return;
    if (c.kiAsk) delete c.kiAsk; else if (prayCan(st, c)) { c.kiAsk = true; c.pending.push({ type: 'pray' }); return; } // O-227（T71）祈願：ワーカーを置いた後にも使えるように、手番の終わりに 1 回聞く
    // 次の手番：トークンが残っている次のプレイヤー
    const n = st.turnOrder.length;
    for (let k = 1; k <= n; k++) {
      const i = (st.cur + k) % n; const p = P(st, st.turnOrder[i]);
      if (p.left.W + p.left.AT > 0 || p.pending.length) { st.cur = i; return; }
    }
    // 全員使い切り → ラウンド終了
    if (st.round >= (RS(st).rounds || G.ROUNDS)) { endGame(st); return; }
    if (st._tag) st._pre = { n: st.log.length, s: st.players.map(q => snapRow(st, q)) }; // O-166：ラウンドの終わりと次の収入の前の値（CSV のラウンド最後の手の行）
    startRound(st);
  }

  // ---------- 効果適用 ----------
  function gainRes(p, res, n) { if (res === 'coop') { const before = p.coop; p.coop = Math.min(RS(p).coopMax || G.COOP_MAX, p.coop + n); p.coopGained = (p.coopGained || 0) + (p.coop - before); if ((RS(p).coopGateTotal ? p.coopGained : p.coop) >= (RS(p).coopGemAt || 8) && !p._coop8) { p._coop8 = true; p._coop8Due = true; } } else p[res] += n; } // 試作 coopGateTotal（第39部）：社会の収集物と痕跡の到達判定を「受け取った協調の累計」（払っても減らない＝生命核の投入と同じ数え方）に // _coop8Due：協調8初到達の報酬を apply 後に処理（試作 coop8Gem／coop8Coef）
  function addUpgrade(st, p, why) {
    const c2 = RS(p).coef2;
    if (c2) { // C2：繁殖は繁栄度へ、それ以外は成熟度へ（コマは触らない）
      const isB = /繁殖/.test(why);
      if (isB) { const cb0 = coefB(p); p.breedUps = (p.breedUps || 0) + 1; log(st, p.id, `${p.name}：${/^繁殖×\d+$/.test(why) ? `繁殖×${cb0}` : why} → 繁栄度 ×${coefB(p)}`); /* O-171：左は上げる前の繁栄度（前は 3＋繁殖の段数＝星海の先駆の繁栄度を数えず、2 段で「×4 → ×4」に見えた） */  oracleHit(st, p, 'OBR'); sporeHit(p, why); }
      else { if ((p.collectUps || 0) >= (c2.collectMax || 4)) { log(st, p.id, `（成熟度は上限×${(c2.collectBase || 3) + (c2.collectMax || 4)}のため ${why} の+1は無効）`); return; } p.collectUps = (p.collectUps || 0) + 1; log(st, p.id, `${p.name}：${why} → 成熟度 ×${coefC(p)}`); }
      p.upgrades += 1; return;
    }
    if (p.upgrades >= 4) { log(st, p.id, `（係数は上限×7のため ${why} の+1は無効）`); return; }
    if (!RS(p).gauge) { // コマ方式：AT→W→強W に置き換える（係数ゲージ方式ではコマは触らない）
      const i = p.tokens.indexOf('AT');
      if (i >= 0) { p.tokens[i] = 'W'; p.left.W += 1; p.left.AT = Math.max(0, p.left.AT - 0); // 活性化：今Rの残トークンは AT→W に読み替え
        // 残っていたATを1つWへ振替
        if (p.left.AT > 0) { p.left.AT -= 1; } else { p.left.W -= 1; } // 活性化は未使用ATがあれば振替、なければ使用済み扱い
      } else { const j = p.tokens.indexOf('W'); if (j >= 0) p.tokens[j] = 'S'; }
    }
    p.upgrades += 1;
    log(st, p.id, `${p.name}：${why} → 係数 ×${coef(p)}`);
  }
  function addGem(st, p, track, n, why) { p.gems[track] += n; log(st, p.id, `${p.name}：痕跡+${n}（${why}）`, 'gem'); } // 2026-10-28 色の廃止：表示は「痕跡」。内部では得た経路（track）だけ記録

  function advanceTrack(st, p, track, why) {
    if (p.lv[track] >= (RS(p).maxLv || 5)) return false;
    p.lv[track] += 1; const lv = p.lv[track];
    if (lv === 6) { // 案B（lv6First）：先着＝痕跡+1＋祝福+1／後着＝痕跡+1。lv6First なしなら宝石+1 のみ（先着なし）
      const key = track + 6; let first = false; if (RS(p).lv6First && st.shared.firsts[key] === undefined) { st.shared.firsts[key] = p.id; first = true; }
      const LG = RS(p).lv6Gems; addGem(st, p, track, LG ? (first ? LG.first : LG.later) : 1, `${G.TRACK_INFO[track].name} Lv6${first ? '・先駆' : ''}`); /* T19（O-13 #8）lv6Gems：先着 痕跡+3／後着 痕跡+2（先着の祝福+1 は続き） */ if (first || RS(p).lv6AllVg) { p.gemsets += 1; log(st, p.id, `${p.name}：祝福+1（${G.TRACK_INFO[track].name} Lv6${first ? ' 先駆の報酬' : '（lv6AllVg）'}）→ 祝福 ${p.gemsets}`); } // 試作 lv6AllVg（第41部）：後着も祝福+1
      log(st, p.id, `${p.name}：${G.TRACK_INFO[track].name} Lv6（${why}）`); apexBless(st, p, G.TRACK_INFO[track].name + ' Lv6'); return true; }
    let strong = false;
    if (lv === 3 || lv === 5) {
      const key = track + lv;
      const viaJump = RS(p).jumpNoFirst && (why === '知的跳躍' || why === '身体覚醒'); // 試作 jumpNoFirst（第40部 K2）：跳躍形質で着いた★は先着を取らず後着扱い（宝石は得る・先着ボーナスと強効果なし・先着は次に自力で着いた人のもの）
      let isFirst = false; if (!viaJump && st.shared.firsts[key] === undefined) { st.shared.firsts[key] = p.id; strong = true; isFirst = true; }
      if (RS(p).paidStrong && (RS(p).autoWeak ? /進行|^進化$|跳躍|覚醒|進化の恩寵/ : /進行|^進化$|自動進化|跳躍|覚醒|進化の恩寵/).test(why)) strong = true; /* O-14 autoWeak（計測用 T19c 以降）：第59部どおり＝収集物による自動進化は先着だけ強 */ // T10（第59部）：自分で払って上げた段（E 進行・跳躍形質・進化の恩寵）は★なら後着でも強の報酬（痕跡の先着ボーナスは先着のみ＝firstBonusStrict）
      // JI/JB 弱：Lv5★で必ず強効果（jumpNoFirst では跳躍で着いた段には適用しない。T10 paidStrong では不要）
      if (lv === 5 && !strong && !viaJump && !RS(p).paidStrong) { const t = trait(p, track === 'intel' ? 'JI' : 'JB'); if (t && !t.strong) strong = true; }
      const NFP = RS(p).nfPick; let nfAsk = false, nfGem = false; // T53（O-137）先見：強＝Lv3★・Lv5★／弱＝Lv3★ で強弱を選ぶ（選ぶ枠は nfPick の段だけ・ほかは強）・強は Lv5★ で先駆の痕跡+1
      if (NFP && p.foresight) { if (p.foresight === 'all' || lv === 3) { if (NFP.includes(track + lv)) nfAsk = true; else strong = true; if (lv === 5) nfGem = true; } }
      else if (!strong && p.foresight && (p.foresight === 'all' || lv === 5 || p.foresight === 'once')) { strong = true; if (p.foresight === 'once') p.foresight = null; } // T7 先見（T10 の弱＝どちらか1回）
      p.flags.strong[key] = strong;
      if (track === 'body' && RS(p).bodyCoef) { addUpgrade(st, p, `身体 Lv${lv}★（係数軸）`); if (lv === 5 && strong) { p.P += sc(p, 10); log(st, p.id, `${p.name}：先駆の報酬 P+${sc(p, 10)}`); } } // 試作 bodyCoef：身体は宝石でなく係数の軸
      else { const bonus = RS(p).firstBonusStrict ? (isFirst || nfGem) : strong; addGem(st, p, track, 1, `${G.TRACK_INFO[track].name} Lv${lv}★${isFirst ? '・先駆' : nfGem ? '・先見' : strong ? '・強' : ''}`); if ((lv === 5 || (lv === 3 && RS(p).lv3FirstBonus)) && bonus) addGem(st, p, track, 1, '先駆の報酬'); } // 試作 lv3FirstBonus（第71部 §17）：Lv3★ も先着は +1（先着 2／後着 1）
    }
    log(st, p.id, `${p.name}：${G.TRACK_INFO[track].name} Lv${lv}（${why}）`);
    { const ent = st.log[st.log.length - 1], K = [['E', 'E'], ['G', 'G'], ['P', 'P'], ['L', '生命核'], ['coop', '協調']], b0 = K.map(([k]) => p[k] || 0), inc0 = st._rwInc; st._rwInc = {}; // O-24：報酬で得た資源を Lv の行に添える（即時の収入はその行に出るので除く）
      try { if (lv === 3 || lv === 5) { if (RS(p).nfPick && p.foresight && (p.foresight === 'all' || lv === 3) && RS(p).nfPick.includes(track + lv)) p.pending.push({ type: 'foresee', track, lv, nat: strong }); else if (strong && (RS(p).starPick || []).includes(track + lv)) p.pending.push({ type: 'foresee', track, lv, nat: true, star: 1 }); /* T63（O-170）：★の強を受ける人は弱も選べる（選ぶ口は starPick の段だけ） */ else applyReward(st, p, track, lv, strong, false); } else applyReward(st, p, track, lv, strong, false); } /* T53（O-137）先見：選ぶ段は報酬を保留（resolve の foresee で受け取る） */ finally { const inc = st._rwInc; st._rwInc = inc0; const t = K.map(([k, n], i) => [n, (p[k] || 0) - b0[i] - (inc[k] || 0)]).filter(([, d]) => d > 0).map(([n, d]) => `${n}+${d}`).join(' '); if (t) ent.msg += ` → ${t}`; } }
    if (lv >= 3 && lv <= 5) lvHit(st, p, lv, G.TRACK_INFO[track].name); // T51（O-99）多能・開花
    if (lv === 2 || lv === 4) boonHit(st, p, track, lv); // O-190 開拓の報酬（段の今の報酬の後）
    return true;
  }
  // 固有報酬。temp=true は感応T1弱の「恒久効果は一時扱い」
  function applyReward(st, p, track, lv, strong, temp) {
    if (track === 'body' && RS(p).bodyAxis === 'L' && RS(p).bodyRewards === 'P') { // T7試作：利回りがPの世界の身体報酬（序中盤の投入で後のLの価値を上げる）
      if (lv === 2) { if (RS(p).body2L) p.L += 1; }
      if (RS(p).bodyStar && RS(p).bodyStar[lv]) { const bs = RS(p).bodyStar[lv][strong ? 's' : 'w']; p.L += bs.L || 0; if (bs.P) p.P += bs.P; return; } // T22（O-18・第71部 §57）：身体 Lv3★／Lv5★＝生命核と P（代用の値はなし）
      if (lv === 3) { p.lValue = Math.max(p.lValue || sc(p, 3), sc(p, 4)); if (strong) p.L += 1; else if (RS(p).body3WeakP) p.P += RS(p).body3WeakP; } // T22b：弱＝P+30（代用の値の置き換え）
      if (lv === 4) { if (RS(p).bodyLv4Gem) addGem(st, p, 'body', 1, '身体 Lv4'); p.yieldMul = 2; }
      if (lv === 5) { p.L += 1; if (strong) { p.lValue = Math.max(p.lValue || sc(p, 3), sc(p, 5)); if (RS(p).body5StrongL) p.L += RS(p).body5StrongL - 1; } } // T22b：強＝生命核+2
    } else if (track === 'body' && RS(p).bodyAxis === 'L') { // T5：身体＝生命核軸（宝石・係数・大量消費の軽減は持たない）
      if (lv === 2) { p.yieldPick = ['E', 'G']; if (RS(p).body2L) p.L += 1; if (RS(p).body2Gem) addGem(st, p, 'body', 1, '身体 Lv2'); if (RS(p).lValueLv2) p.lValue = Math.max(p.lValue || 3, 4); }
      if (lv === 3) { p.L += 1; if (strong) { if (RS(p).body3YieldAdd) p.yieldAdd = (p.yieldAdd || 0) + 1; else p.bypassWide = true; } }
      if (lv === 4) { p.lValue = Math.max(p.lValue || sc(p, 3), sc(p, 4)); p.yieldPick = ['E', 'G', 'P']; if (RS(p).bodyLv4Gem) addGem(st, p, 'body', 1, '身体 Lv4'); }
      if (lv === 5) { p.L += 1; if (strong) { if (RS(p).body5Coef) addUpgrade(st, p, '身体 Lv5★'); else p.yieldMul = 2; } }
    } else if (track === 'body') {
      if (lv === 2) p.P += sc(p, 8);
      if (lv === 3) { if (strong) p.pending.push({ type: 'freeMass' }); else p.P += sc(p, 15); }
      if (lv === 4) p.massDisc += RS(p).massDiscLv;
      if (lv === 5) p.massDisc += RS(p).massDiscLv;
    }
    if (track === 'intel') {
      const IK = RS(p).intelK; // O-35 計測のみ intelK：知性の段の G（Lv2・Lv3★ 弱・Lv5★ 弱／強）
      const IF = RS(p).intelFlip; // O-36 計測のみ intelFlip：知性の段を「弱の形質を強に裏返す」能力に（Lv2＝形質の枠に払いなしで入れる・Lv3★ 弱／Lv5★ 弱／Lv5★ 強＝裏返し）
      if (lv === 2) { if (IF && RS(p).intelFlipSlot !== false) p.traitSlotFree = true; if (!IF || RS(p).flipKeepG2) p.G += IK ? IK.g2 : sc(p, 3); }
      if (lv === 3 && RS(p).intelRewards !== 'learn') { if (strong) p.pending.push(RS(p).intel3Basic ? { type: 'rewardTrait', freeMax: RS(p).basicMax, basic: true, src: '知性 Lv3★' } : { type: 'rewardTrait', disc: sc(p, 3) }); /* T55（O-147）intel3Basic：その場で基本形質 1 枚を無料 */ else if (temp) p.G += sc(p, 1); /* 弱の恒久G+1/Rは income() で参照 */ }
      if (RS(p).intelRewards === 'learn') { // T7 第21部：学習／研究／洞察（形質の割引なし）
        if (lv === 3) { if (strong) p.pending.push({ type: 'learn' }); else if (!temp) p.gSlotDisc = (p.gSlotDisc || 0) + sc(p, 1); }
        if (lv === 4) { if (!temp) p.gemsetNoEsc = true; }
        if (lv === 5) { if (strong) p.alwaysStrong = true; else p.G += sc(p, 6); }
      } else if (RS(p).intelRewards === 'trait') { // T10（第58〜59部）：Lv3★ 強＝次の形質1枚を弱なら無料（強は差額）／弱＝次の形質 -9G、Lv4＝形質3枚ごとに祝福+1（即時・Lv6 換算と重ねない）、Lv5★＝T7 と同じ
        if (lv === 3) { if (strong) { if (!RS(p).intel3Basic) p.nextTraitFree = true; } else if (!temp) { if (IF) flipStart(st, p, 1, sc(p, 3), '3w'); else if (IK) p.G += IK.g3w; else p.nextTraitDisc = (p.nextTraitDisc || 0) + sc(p, 3); } }
        if (lv === 4 && !temp && (RS(p).intel4Mut || RS(p).intel4Re)) { if (RS(p).intel4Mut) { const mo = mutOpts(st, p); if (mo.give.length && mo.take.length) p.pending.push({ type: 'mutate', mode: RS(p).intel4Mut }); else log(st, p.id, `${p.name}：知性 Lv4 の変異で返せる・受け取れる形質が無い`); } if (RS(p).intel4Re) intel4Re(st, p); } // O-38 計測のみ：知性 Lv4 の替え（変異／再発動）
        if (lv === 4 && !temp && !RS(p).intel4NoVg) { p.intel4Vg = true; const ni = traitCountI(p); const k = Math.floor(ni / 3) - (p.intel4VgN || 0); if (k > 0) { p.gemsets += k; p.intel4VgN = (p.intel4VgN || 0) + k; log(st, p.id, `${p.name}：祝福+${k}（知性 Lv4：形質${ni}枚${ni !== p.traits.length ? 'ぶん・' + traitCountWhy(p) : ''}）→ 祝福 ${p.gemsets}`); } } // T19 #5：traitCountI＝神経 2 枚ぶんを含む（T18 以前は形質カードだけ）
        if (lv === 5) { if (strong) { p.alwaysStrong = true; if (IK) p.G += IK.g5s; if (IF) flipStart(st, p, RS(p).flip5sMax || 99, RS(p).flip5sG || 0, '5s'); /* T31（O-44）：flip5sMax＝Lv5★ 強の裏返しの上限 */ } else if (IF) flipStart(st, p, 2, sc(p, 3), '5w'); else p.G += IK ? IK.g5w : sc(p, 6); }
      } else {
      if (lv === 4) { if (RS(p).intel4 === 'traitDisc') { if (!temp) p.traitDisc += sc(p, 1); } else p.pending.push({ type: 'bonusAction' }); }
      if (lv === 5) { if (strong) { p.traitDisc = sc(p, 2); p.alwaysStrong = true; } else p.G += sc(p, 6); }
      }
    }
    if (track === 'social') {
      if (RS(p).socialRewards === 'shield') { // T4：協調を報酬から外す（自己参照の解消）
        if (lv === 2) p.P += sc(p, 6);
        if (lv === 3) { if (strong) addShield(st, p, 1, '社会 Lv3★'); else p.P += sc(p, 10); }
        if (lv === 4) { addShield(st, p, 1, '社会 Lv4'); if (RS(p).social4Gem) addGem(st, p, 'social', 1, '社会 Lv4（協調軸）'); }
        if (lv === 5) { if (strong && RS(p).social5Res) { addShield(st, p, 1, '社会 Lv5★'); p.pending.push({ type: 'cvIncome', n: RS(p).social5Res, src: '社会 Lv5★' }); } else addShield(st, p, strong ? 2 : 1, '社会 Lv5★'); } // T42（O-76 追記）social5Res：強＝合流進出 1 回 → 好きな資源（E・G・P）
      } else {
        if (lv === 2) gainRes(p, 'coop', 1);
        if (lv === 3) { if (strong) gainRes(p, 'coop', 2); else { gainRes(p, 'coop', 1); p.G += sc(p, 3); } }
        if (lv === 4) addShield(st, p, 1, '社会 Lv4');
        if (lv === 5) { gainRes(p, 'coop', 1); addShield(st, p, strong ? 2 : 1, '社会 Lv5★'); }
      }
    }
    if (track === 'metab') {
      if (lv === 3) { if (strong) { if (temp) { p.E += sc(p, 1); p.G += sc(p, 1); } else p.inc.E += 0; /* 強の恒久E+1 G+1は income() で参照 */ } else p.E += sc(p, 8); }
      if (lv === 4) { if (RS(p).metab4 === 'organNoG') p.organNoG = true; else if (RS(p).metab4 === 'special') { if (!temp && (st.shared.special || []).length) p.pending.push({ type: 'specialOrgan' }); else if (!temp) log(st, p.id, `${p.name}：特殊器官は場に残っていません`); } else p.freeConv = true; } // T15：特殊器官を 1 枚取る // T10：無料変換を撤去 → 器官の G なし＋後追い料なし
      if (lv === 5 && temp) { const k = strong ? 2 : 1; p.E += k; p.G += k; p.P += k; }
      if (lv === 5 && !temp && RS(p).spFlip) { if (strong) { const sp = p.organs.filter(o => o.special && !o.flip); sp.forEach(o => { o.flip = true; }); log(st, p.id, sp.length ? `${p.name}：代謝 Lv5★ の強で特殊器官 ${sp.map(o => `${G.ORGANS[o.id].name}（${G.spText(RS(p), o.id, true)}）`).join('・')} を裏返す` : `${p.name}：代謝 Lv5★ の強（裏返す特殊器官がない）`); } else { const k = RS(p).metab5Now || 0; p.E += k; p.G += k; p.P += k; } } // T63（O-170）：強＝持っている特殊器官を裏返す／弱＝その場で全種+10
      if (!temp && RS(p).incNow) { if (lv === 2) incomeNow(st, p, 'metab2', '代謝 Lv2'); if (lv === 3) incomeNow(st, p, 'metab3', '代謝 Lv3★'); if (lv === 5 && !RS(p).spFlip) incomeNow(st, p, 'metab5', '代謝 Lv5★'); } // T19（O-13 #3）
    }
  }
  // O-36 計測のみ intelFlip：弱の形質を強に裏返す（先着の記録は変えない・即時の資源／痕跡は受け取り直さない・数／回数の形質は差分を足す）
  const FLIP_OK = ['MC', 'DG', 'NB', 'MB', 'NF', 'DV', 'NM', 'JI', 'JB', 'NP', 'NE', 'NS', 'ND', 'NH', 'NY', 'NG', 'NO', 'NU', 'NT', 'NA', 'NI', 'NQ', 'NJ', 'NX', 'NN', 'KE', 'KI', 'KS', 'KG', 'KB']; // O-227（T71）：回帰 KA は即時だけ＝対象外 // T51（O-99）：脱皮は取得時だけ＝対象外 // T49（O-91）：犠牲・供物・互恵・極致も裏返せる（標本は取得時だけ＝対象外） // T47（O-88）：結実も裏返せる・ 即時だけの形質（群居 NC・長命 NL・星渡 JS・T44 の共鳴 NK・化石 NZ）は対象外・T44（O-79）の分化 ND・渇望 NH は強弱を使うたびに見るので裏返しの差分なし
  function flipNo(p) { return (RS(p).traitPool || G.TRAIT_ORDER).filter(t => !FLIP_OK.includes(t) && G.TRAITS[t]).map(t => G.TRAITS[t].name); } // 強に裏返せない形質の名前（その数値セットにある物）
  function flippable(p) { return p.traits.filter(t => !t.strong && FLIP_OK.includes(t.id)).map(t => t.id); }
  const FLIP_SRC = { '3w': '知性 Lv3★ 弱', '5w': '知性 Lv5★ 弱', '5s': '知性 Lv5★ 強' };
  function flipStart(st, p, n, g, src) { // n＝裏返せる枚数（99＝好きなだけ）／g＝裏返さない 1 枚あたりの G
    if (!flippable(p).length) { if (g && n < 99) { p.G += n * g; if (st._rwInc) st._rwInc.G = (st._rwInc.G || 0) + n * g; /* O-222：G はこの行に出すので Lv の行には添えない */ log(st, p.id, `${p.name}：${FLIP_SRC[src]}で裏返す形質が無い → G+${n * g}（裏返し 0・G ${n} 回）`); } return; }
    p.pending.push({ type: 'flip', n, g, src });
  }
  function flipTrait(st, p, tid) {
    const t = trait(p, tid); if (!t || t.strong || !FLIP_OK.includes(tid)) throw new Error(`強に裏返せるのは弱で持っている形質だけです（即時だけの形質〔群居・長命・星渡・共鳴・化石・標本・脱皮${(RS(p).traitPool || []).includes('KA') ? '・回帰' : ''}〕は対象外）`);
    const R = RS(p); const n0 = traitCountC(p); t.strong = true; let note = '';
    if (tid === 'MC' && R.mcMode === 'freeOnce' && !R.mcStrongPerm) p.mcFree = (p.mcFree || 0) + 1;
    if (tid === 'NB') { if (R.nbAltarL) p.crystalDiscL = R.nbAltarL[0]; p.crystalDiscC = R.nbCoopDisc !== false ? 1 : 0; if (R.nbCrystalInvest) p.crystalInvest = true; }
    if (tid === 'NM') p.mimic = 'free';
    if (tid === 'NP') p.spore = 3;
    if (tid === 'NE') p.altFuel = [1, 1];
    if (tid === 'NS') p.symbiosis = 'free';
    if (tid === 'NF') p.foresight = 'all';
    if (tid === 'DV' && R.dvTriple) { const k = R.dvTriple[0] - R.dvTriple[1]; p.dv3 = (p.dv3 || 0) + k; note = `三段進化 +${k} 回`; }
    if (tid === 'JB' && R.jbInv) { const k = R.jbInv[0] - R.jbInv[1]; p.lInvested = (p.lInvested || 0) + k; if (R.bodyBulkLv4 && R.jbInv[0] >= R.bodyBulkLv4) p.lBulk = true; note = `生命核の投入 +${k}（投入 ${p.lInvested}）`; }
    if (tid === 'JI') note = `形質 ${traitCountC(p) - n0} 枚ぶん増える`;
    log(st, p.id, `${p.name}：形質 ${tid} ${G.TRAITS[tid].name} を強に裏返す${note ? '（' + note + '）' : ''}`);
    const n = traitCountC(p); if (n > n0) { (R.traitCoef || [4, 8]).filter(x => x > n0 && x <= n).forEach(x => addUpgrade(st, p, `形質${x}枚目`)); if (p.intel4Vg) { const k = Math.floor(n / 3) - (p.intel4VgN || 0); if (k > 0) { p.gemsets += k; p.intel4VgN = (p.intel4VgN || 0) + k; log(st, p.id, `${p.name}：祝福+${k}（知性 Lv4：形質${n}枚ぶん）→ 祝福 ${p.gemsets}`); } } }
  } // O-233：自動進化は、選んだ札をすべて裏返してから呼び出し側で 1 回判定する（裏返す順で結果が変わらない）
  // O-38 計測のみ：知性 Lv4 の替え。intel4Mut＝変異（持っている形質 1 枚を返し、持っていない形質 1 枚を無料で受け取る・'same'＝返した形質と同じ面／'strong'＝いつも強・先着は見ない）／intel4Re＝再発動（群居・長命の弱の効果をもう一度）／intel4NoVg＝Lv4 の祝福をやめる
  const MUT_NG = ['JI', 'JB']; // 知的跳躍・身体覚醒は返せず、受け取る側にもできない
  function mutOpts(st, p) { const give = p.traits.map(t => t.id).filter(id => !MUT_NG.includes(id)); const take = traitPool(st).filter(id => !trait(p, id) && !MUT_NG.includes(id) && !(id === 'JS' && starOn(st) && RS(p).star.jump === 'half' && !starJumpOpts(st, p).length)); return { give, take }; } // 星渡は払いが要るので、払えなければ受け取れない
  function mutateTrait(st, p, give, take, mode) {
    const t = trait(p, give); if (!t || MUT_NG.includes(give)) throw new Error('変異で返せない形質です（知的跳躍・身体覚醒は返せない）');
    if (take === give || !mutOpts(st, p).take.includes(take)) throw new Error('変異で受け取れない形質です');
    const R = RS(p), was = t.strong; p.traits.splice(p.traits.indexOf(t), 1);
    if (was && st.shared.traitFirst[give] === p.id) delete st.shared.traitFirst[give]; // 返した強は、ほかの人がまた先着で取れる
    if (give === 'MC') p.mcFree = 0; if (give === 'NB') { p.crystalDiscL = 0; p.crystalDiscC = 0; p.crystalInvest = false; } if (give === 'NM') delete p.mimic; if (give === 'NF') delete p.foresight; if (give === 'NE') delete p.altFuel; if (give === 'NS') delete p.symbiosis; if (give === 'NP') delete p.spore; // 返した形質の効果・残り回数を失う
    if (give === 'DV' && R.dvTriple) p.dv3 = Math.max(0, (p.dv3 || 0) - R.dvTriple[was ? 0 : 1]);
    const strong = mode === 'strong' || was;
    log(st, p.id, `${p.name}：知性 Lv4 の変異で ${give} ${G.TRAITS[give].name}（${was ? '強' : '弱'}）を返し、${take} ${G.TRAITS[take].name} を${strong ? '強' : '弱'}で受け取る`);
    giveTrait(st, p, take, strong, '変異', { weak: !strong, swap: true }); syncGates(st, p); // 枚数は変わらない（成熟度・祝福の数え直しなし）
  }
  function intel4Re(st, p) { const R = RS(p); const got = ['NC', 'NL'].filter(id => trait(p, id)).slice(0, 2);
    got.forEach(id => { if (id === 'NC') { gainRes(p, 'coop', (R.ncCoop || [3, 2])[1]); if (R.weakTraits2) p.P += sc(p, 3); } else { p.L += 1; if (R.weakTraits2) p.E += sc(p, 3); } });
    log(st, p.id, `${p.name}：知性 Lv4 の再発動 ${got.length} 種${got.length ? '（' + got.join('・') + ' の弱の効果）' : '（群居・長命を持っていない）'}`); }
  function reachedMilestones(p) { const out = []; G.TRACKS.forEach(t => { [3, 5].forEach(lv => { if (p.lv[t] >= lv) out.push({ track: t, lv }); }); }); return out; }

  function giveTrait(st, p, tid, forceStrong, how, opt) {
    opt = opt || {};
    const t = G.TRAITS[tid];
    if (trait(p, tid)) throw new Error('同じ形質は1枚まで');
    let strong = forceStrong || st.shared.traitFirst[tid] === undefined || st.shared.traitFirst[tid] === p.id || p.alwaysStrong;
    if (RS(p).traitChoice && opt.weak && !forceStrong) strong = false; // 弱を選んだ（強は残る）
    if (st.shared.traitFirst[tid] === undefined && (strong || !RS(p).traitChoice)) st.shared.traitFirst[tid] = p.id; // traitChoice では強を取った人だけ記録
    const rec = { id: tid, strong };
    if (tid === 'IM') rec.res = opt.res || 'E';
    if (tid === 'DA' && strong) rec.track = opt.track || 'body';
    p.traits.push(rec);
    log(st, p.id, `${p.name}：形質 ${tid} ${t.name}（${strong ? '強' : '弱'}・${how}）`);
    // 即時効果（st._noTraitFx＝枠の見込み表示用。淘汰(知性)はどの形質を選ぶか決まっていないので、形質の効果は数えず枚数だけ数える・2026-11-10 v3.93 ユーザー指摘）
    if (!st._noTraitFx) {
    if (!strong) {
      if (tid === 'IE') p.E += sc(p, 6); if (tid === 'IG') p.G += sc(p, 3); if (tid === 'IP') p.P += sc(p, 9); if (tid === 'IB') { p.E += sc(p, 3); p.G += sc(p, 3); }
      if (tid === 'DB') p.next.body += 2; if (tid === 'DI') p.next.intel += 2; if (tid === 'MC' && RS(p).mcMode !== 'freeOnce') p.next.mass += RS(p).mcDisc; if (tid === 'DA') p.next.any += 1;
    }
    if (tid === 'MC' && strong && RS(p).mcMode === 'freeOnce' && !RS(p).mcStrongPerm) p.mcFree = (p.mcFree || 0) + 1; // 試作 mcMode='freeOnce'：強＝次の大量消費1回を無料
    onceFx(st, p, tid, strong); // 群居・長命・標本・化石・身体覚醒の、取得時の効果（O-227 で関数に・回帰も使う）
    if (tid === 'NB') { p.crystalDiscL = RS(p).nbAltarL ? RS(p).nbAltarL[strong ? 0 : 1] : 1; /* T55（O-147）献身：強 −2・弱 −1 */ p.crystalDiscC = (strong && RS(p).nbCoopDisc !== false) ? 1 : 0; if (strong && RS(p).nbCrystalInvest) p.crystalInvest = true; } // nbCrystalInvest：強は献上（生命核）で払った L も身体の収集物に数える（2026-10-25 案2） // nbCoopDisc=false：群れの結晶側の割引なし
    if (tid === 'NM') p.mimic = strong ? 'free' : (RS(p).weakTraits2 ? 'E2' : 'E3'); // T10 弱：E6
    if (tid === 'NF') p.foresight = strong ? 'all' : RS(p).nfPick ? 'lv3' : (RS(p).weakTraits2 ? 'once' : 'lv5'); // T10 弱：どちらか1回 // T53（O-137）弱＝Lv3★ だけ（回数なし）
    if (tid === 'NR') { const N2 = RS(p).nrTwoN; const nmax = N2 ? N2[strong ? 0 : 1] : (strong && RS(p).nrMode === 'two' ? 1 : 0); // T13：強＝2 枚で完成 1 系統／T14（nrTwoN [2,1]）：強 2 系統・弱 1 系統
      if (nmax) { p.nrTwo = true; p.nrTwoMax = nmax; p.nrTwoLins = p.nrTwoLins || []; // 取得時に 2 枚の系統があれば即時に完成（残り系統数まで）
        st.shared.lineages.filter(l => lineageCount(p, l) === 2 && !lineageDone(p, l)).forEach(l => { if (!nrTwoLeft(p)) return; p.nrTwoLins.push(l); const done = st.shared.lineages.filter(x => lineageDone(p, x)).length; if (RS(p).lineageCoefMax !== undefined && done > RS(p).lineageCoefMax) log(st, p.id, `${p.name}：適応放散で${G.LINEAGES[l]}系統完成（成熟度+1は${RS(p).lineageCoefMax}系統目まで・今回は無し）`); else addUpgrade(st, p, `${G.LINEAGES[l]}系統完成（適応放散・2 枚）`); }); }
      else if (strong) p.lineageCoefAdd = 1; else p.lineageE3 = true; }
    if (tid === 'DV' && RS(p).dvTriple) p.dv3 = (p.dv3 || 0) + RS(p).dvTriple[strong ? 0 : 1]; // T14（第71部 §9 D-a）：三段進行の回数（強 2・弱 1）
    if (tid === 'NE') p.altFuel = strong ? [1, 1] : [5, 3]; // 第42部 N5（2026-10-30 ユーザー採用：強 E1＝P1／弱 E3＝P5。[P, E] の比）
    if (tid === 'NS') p.symbiosis = strong ? 'free' : 'disc'; // 第42部 N8
    if (tid === 'NP') p.spore = strong ? 3 : 2; // 第42部 N9
    if (RS(p).traitCatchUp && (tid === 'NP' || tid === 'NQ' || tid === 'NT')) traitCatchUp(st, p, tid, strong); // O-220（T68）：取る前に着いた分をその場で受け取る
    if (!opt.deferFx) instantFx(st, p, tid, strong, opt); // O-160（T60）：取得時の効果（共鳴・脱皮・星渡）は instantFx に。九腕の初期形質は deferFx で持つだけにし、R1 の収入のときに解く
    const jmax = RS(p).jumpMaxLv || 99; // 試作 jumpMaxLv：跳躍で上がれる上限（Lv6 は飛び越えない）
    // 試作 leapStrong（第68部・2026-11-06 ユーザー所見「JI/JB の強は人が使うと強すぎる」）：'res'＝強は +1 段＋色の資源（JI G+{3}／JB L+1）／'cap4'＝強の 2 段目は Lv4 を超えない（Lv3→5 の跳躍を止める）。未設定＝現行（+2 段）
    const LS = RS(p).leapStrong; const leap2 = (track) => strong && p.lv[track] < jmax && (LS !== 'res') && (LS !== 'gate') && (LS !== 'gem') && !(LS === 'cap4' && p.lv[track] >= 4); // 'gem'（T14・第71部 §12 J-d）＝強は +1 段＋痕跡+1
    if (tid === 'JI' && RS(p).jiCount) log(st, p.id, `${p.name}：知的跳躍（${strong ? '強' : '弱'}）＝形質 ${RS(p).jiCount[strong ? 0 : 1]} 枚として数える`); // T29（O-30 ⑤）：段は上げない・痕跡なし（ゲートに届けば通常の自動進化）
    else if (tid === 'JI') { if (p.lv.intel < jmax) advanceTrack(st, p, 'intel', '知的跳躍'); if (leap2('intel')) advanceTrack(st, p, 'intel', '知的跳躍'); if (strong && LS === 'res') { p.G += sc(p, 3); log(st, p.id, `${p.name}：知的跳躍（強）G+${sc(p, 3)}`); } if (strong && LS === 'gate') { p.gateBonus = p.gateBonus || {}; p.gateBonus.intel = (p.gateBonus.intel || 0) + 1; log(st, p.id, `${p.name}：知的跳躍（強）知性の臨界+1`); } if (strong && LS === 'gem') addGem(st, p, 'intel', 1, '知的跳躍（強）'); } // T12（第69部 3a）：強＝+1 段＋ゲート+1
    if (tid === 'JB' && RS(p).jbInv) { /* onceFx で済み */ }
    else if (tid === 'JB') { if (p.lv.body < jmax) advanceTrack(st, p, 'body', '身体覚醒'); if (leap2('body')) advanceTrack(st, p, 'body', '身体覚醒'); if (strong && LS === 'res') { p.L += 1; log(st, p.id, `${p.name}：身体覚醒（強）L+1`); } if (strong && LS === 'gate') { p.gateBonus = p.gateBonus || {}; p.gateBonus.body = (p.gateBonus.body || 0) + 1; log(st, p.id, `${p.name}：身体覚醒（強）身体の臨界+1`); } if (strong && LS === 'gem') addGem(st, p, 'body', 1, '身体覚醒（強）'); }
    }
    const n = traitCountC(p); if (!opt.swap) { const n0 = n - (tid === 'JI' ? 1 + jiExtra(p) : 1); (RS(p).traitCoef || [4, 8]).filter(t => t > n0 && t <= n).forEach(t => addUpgrade(st, p, `形質${t}枚目`)); } // T29（O-30 ⑤）：知的跳躍は 3／6 枚目を飛び越えることがある（他の形質は 1 枚＝従来の一致と同じ）
    if (p.intel4Vg && !opt.swap) { const k = Math.floor(n / 3) - (p.intel4VgN || 0); if (k > 0) { p.gemsets += k; p.intel4VgN = (p.intel4VgN || 0) + k; log(st, p.id, `${p.name}：祝福+${k}（知性 Lv4：形質${n}枚目）→ 祝福 ${p.gemsets}`); } } // T10 知性 Lv4。2026-11-10 v3.94 O-11：形質の取得で Lv4 に上がった（跳躍）とき、到達時の一括（枚数÷3）とこの「3 の倍数枚目 +1」が同じ枚数で二重に入っていた → 受け取り済みの回数（intel4VgN）との差だけ渡す
  }
  function traitCatchUp(st, p, tid, strong) { // O-220（T68・§159）：胞子・開花・極致は、取ったときにすでに着いている分をその場で受け取る（その後は今と同じく着くたび。神託の「〜するたび」には当たらない）
    const R = RS(p), S = R.star, sLv = (p.star | 0) + (S && S.lv1 ? 1 : 0); // 星海の表示の Lv（lv1＝内部の段＋1）
    if (tid === 'NP') { const k = nySteps(p); for (let i = 0; i < k; i++) sporeHit(p, '取る前に上げた段'); if (k) log(st, p.id, `${p.name}：胞子（${strong ? '強' : '弱'}）＝取る前に上げた繁栄度 ${k} 段ぶんを受け取る`); return; }
    if (tid === 'NQ' && R.nq5) { const k = G.TRACKS.filter(t => p.lv[t] >= 5).length + (S && sLv >= 5 ? 1 : 0); for (let i = 0; i < k; i++) { p.nqN = (p.nqN || 0) + 1; if (strong) addGem(st, p, 'body', R.nq5.gem, '開花（取る前に着いた Lv5★）'); else p.pending.push({ type: 'cvIncome', n: R.nq5.any, src: '開花（取る前に着いた Lv5★）' }); } if (k) log(st, p.id, `${p.name}：開花（${strong ? '強' : '弱'}）＝取る前に着いた Lv5★ ${k} つぶんを受け取る`); return; }
    if (tid === 'NT' && R.ntBless) { const k = G.TRACKS.filter(t => p.lv[t] >= 6).length + (S && starTop(st, p.star | 0) ? 1 : 0); if (k) { const b = R.ntBless[strong ? 0 : 1] * k; p.gemsets += b; p.ntGot = (p.ntGot || 0) + b; log(st, p.id, `${p.name}：極致（${strong ? '強' : '弱'}）＝取る前に着いた Lv6 ${k} つぶん 祝福+${b} → 祝福 ${p.gemsets}`); } }
  }
  function onceFx(st, p, tid, strong) { // 取得時に 1 回だけの効果のうち、選択のないもの
    if (tid === 'NC') { gainRes(p, 'coop', (RS(p).ncCoop || [3, 2])[strong ? 0 : 1]); if (!strong && RS(p).weakTraits2) p.P += sc(p, 3); } // T10 弱：協調+1＋P+9
    if (tid === 'NL') { p.L += strong ? 2 : 1; if (!strong && RS(p).weakTraits2) p.E += sc(p, 3); } // T10 弱：L+1＋E+9
    if (tid === 'NV' && RS(p).nvBless) { const B = RS(p).nvBless, i = strong ? 0 : 1, n0 = gateCount(p, 'metab'), k = Math.min(B.cap[i], Math.floor(n0 / B.per[i])); if (k) { p.gemsets += k; p.nvGot = (p.nvGot || 0) + k; } log(st, p.id, `${p.name}：標本（器官 ${n0} 枚）で 祝福+${k}${k ? ' → 祝福 ' + p.gemsets : ''}`); } /* T49（O-91）標本：器官の数え方は代謝の臨界（gateCount）と同じ */ if (tid === 'NZ' && RS(p).nzGem) addGem(st, p, 'body', RS(p).nzGem[strong ? 0 : 1], '化石'); // T44（O-79）化石：淘汰(身体) と同じ置き場
    if (tid === 'JB' && RS(p).jbInv) { const k = RS(p).jbInv[strong ? 0 : 1]; p.lInvested = (p.lInvested || 0) + k; if (RS(p).bodyBulkLv4 && k >= RS(p).bodyBulkLv4) p.lBulk = true; /* O-30 回答 1＝ア：強 +3 は 3 個を同時に投入した扱い（身体 Lv4 のまとめ払いも満たす）・弱 +2 は満たさない */ log(st, p.id, `${p.name}：身体覚醒（${strong ? '強' : '弱'}）＝生命核の投入 +${k}（投入 ${p.lInvested}・生命核は減らない）`); if (strong && RS(p).leapStrong === 'gem') addGem(st, p, 'body', 1, '身体覚醒（強）'); } // T29（O-30 ⑥）：段は上げない（投入数で通常の自動進化）
  }
  // O-227（T71）回帰：強で持っている即時の形質 1 枚の効果をもう 1 回起こし、弱に裏返す（強＝強の効果・弱＝弱の効果）。場から取った強なら、強は場に戻る
  const RECUR_OK = ['NW', 'NK', 'JS', 'NC', 'NZ', 'NV', 'NL', 'JB']; // 即時の形質のうち、知的跳躍と回帰を除く 8 枚
  function recurOpts(p) { return p.traits.filter(t => t.strong && RECUR_OK.includes(t.id)).map(t => t.id); }
  function recurDo(st, p, strong, tid) {
    if (!recurOpts(p).includes(tid)) throw new Error('回帰で選べるのは、強で持っている即時の形質（知的跳躍と回帰を除く）だけです');
    const t = trait(p, tid), nm = G.TRAITS[tid].name, back = st.shared.traitFirst[tid] === p.id; t.strong = false; if (back) delete st.shared.traitFirst[tid]; p.kaGot = (p.kaGot || []).concat(tid);
    log(st, p.id, `${p.name}：回帰（${strong ? '強' : '弱'}）で ${nm} の${strong ? '強' : '弱'}の効果をもう 1 回・${nm}は弱に裏返す${back ? `（場に ${nm} の強が戻る）` : ''}`);
    onceFx(st, p, tid, strong); instantFx(st, p, tid, strong, {});
  }
  // O-227（T71）早熟：形成した器官・取った特殊器官の収入時の効果を、その場で 1 回（強＝どれでも・弱＝第 1 形態だけ）
  function earlyInc(st, p, id) {
    const ks = trait(p, 'KS'), d = G.ORGANS[id], R = RS(p); if (!ks || (!ks.strong && (d.special || d.tier !== 1))) return;
    const b = income(p, { atIncome: true }).by[d.lin === 'Fk' ? 'org:Fk' : 'org:' + id]; const got = b && (b.E || b.G || b.P || b.coop), hit = () => { p.ksN = (p.ksN || 0) + 1; };
    if (got) { hit(); p.E += b.E; p.G += b.G; p.P += b.P; if (b.coop) gainRes(p, 'coop', b.coop); log(st, p.id, `${p.name}：早熟で ${d.name} の収入時の効果を今すぐ 1 回（${[b.E ? 'E+' + b.E : '', b.G ? 'G+' + b.G : '', b.P ? 'P+' + b.P : '', b.coop ? '協調+' + b.coop : ''].filter(Boolean).join(' ')}）`); }
    if (id === 'Sv3' && R.svInc) { hit(); p.pending.push({ type: 'cvIncome', n: R.svInc.Sv3, src: '早熟（貯蔵核）' }); }
    if ((id === 'Di1' || id === 'Di2') && R.diPay) { hit(); p.pending.push({ type: 'diIncome', only: id, src: '早熟' }); }
  }
  function instantFx(st, p, tid, strong, opt) { // 取得時の効果のうち、選択や払いがあるもの（共鳴・脱皮・星渡）
      if (tid === 'NK') { addShield(st, p, 1, '共鳴'); if (strong && RS(p).nkCoop) gainRes(p, 'coop', RS(p).nkCoop); } // T44（O-79）共鳴：合流進出 1 回（社会 Lv3★ と同じ）＋強は協調+2
      if (tid === 'KA') { if (recurOpts(p).length) p.pending.push({ type: 'recur', strong }); else log(st, p.id, `${p.name}：回帰で選べる形質がない（強で持っている即時の形質）`); } // O-227（T71）
      if (tid === 'NW' && RS(p).nwMolt) { const M = RS(p).nwMolt, mx = M.max[strong ? 0 : 1]; if (opt.molt !== undefined) moltDo(st, p, mx, opt.molt); else if (p.E >= M.E) p.pending.push({ type: 'molt', max: mx }); else log(st, p.id, `${p.name}：脱皮で払える E がない（E${M.E} ごとに痕跡+1）`); } // T51（O-99）脱皮：取った手の中で払う（取得の場で決めるか、保留で選ぶ）
      if (tid === 'JS' && starOn(st) && RS(p).star.jump === 'half') { if (opt.jsPay !== undefined) starJumpDo(st, p, strong, opt.jsPay, opt.jsPros); else if (starJumpOpts(st, p).length) p.pending.push({ type: 'starJump', strong }); else log(st, p.id, `${p.name}：${G.STAR_JUMP_NAME}で${G.STAR_NAME}を進められない（払える額がない・Lv6 には入れない）`); } // T27（O-27）：片方 1.5 倍払い（取得の場で選ぶか、保留で選ぶ）
      else if (tid === 'JS' && starOn(st)) { if ((p.star | 0) + 1 < STAR_MAX || !RS(p).star.top) { if ((p.star | 0) < STAR_MAX) starStep(st, p, [], G.STAR_JUMP_NAME, { noFirst: true }); } if (strong) { addGem(st, p, 'body', 1, `${G.STAR_JUMP_NAME}（強）`); p.starGem = (p.starGem || 0) + 1; } } // T26（O-26）：星渡り＝条件カードの額を払わず +1 段（最上段＝Lv6 には入れない・着いた段の痕跡は得る・先駆は取らない）／強は痕跡+1
  }
  function moltDo(st, p, max, n) { const M = RS(p).nwMolt; n = n | 0; if (n < 0 || n > max) throw new Error(`脱皮で払えるのは ${max} 回までです`); if (p.E < n * M.E) throw new Error(`エネルギーが足りません（脱皮 ${n} 回で E${n * M.E}）`); if (!n) { log(st, p.id, `${p.name}：脱皮で払わない`); return; } p.E -= n * M.E; p.nwN = (p.nwN || 0) + n; addGem(st, p, 'body', n, `脱皮（E${n * M.E}）`); } // T51（O-99）
  function removeTrait(st, p, tid) {
    const i = p.traits.findIndex(t => t.id === tid); if (i < 0) throw new Error('その形質を持っていません');
    const t = p.traits[i]; const def = G.TRAITS[tid];
    if (def.instant || (!t.strong && !def.permWeak)) throw new Error('効果を使い切った形質は手放せません');
    p.traits.splice(i, 1);
  }
  function consumeNext(p, track) { // 「次の1回」軽減の消費
    if (track === 'body') p.next.body = 0; if (track === 'intel') p.next.intel = 0; p.next.any = 0;
  }

  // ---------- アクション実装 ----------
  const ACTIONS = {};

  // 資源獲得スロット： params {slot, coopRes(ALL用), useL, shield}
  ACTIONS.res = (st, p, a) => {
    const s = G.SLOT_BY_ID[a.slot]; if (s.group !== 'res') throw new Error('資源スロットではありません');
    let tok = null;
    const J = !!a.join; if (J && a.shield) throw new Error('合流進出と自由行動は重ねられません'); // T19（O-13 #2）合流進出＝保留 join の解決からだけ呼ぶ（どの資源枠でも・使用済みも自己複製も可・枠を占有しない・手番を使わない）
    if (a.shield) { if (p.shields <= 0) throw new Error('自由行動がありません'); if (a.slot === 'PB') throw new Error('自己複製は対象外'); }
    if (RS(p).herd && (a.slot === 'EG' || a.slot === 'GG')) { const hc = RS(p).herdCost || 6, nc = a.useL && a.launchP && ngCost(p) || 0; if (p.P < hc + nc) throw new Error(nc && p.P >= hc ? `個体数が足りません（群体の P${hc} と犠牲の P${nc} で P${hc + nc}）` : `個体数が足りません（群体はP${hc}を払い資源＋協調+1）`); } // 2026-12-25：犠牲と群体の P を別々に見ていて、合計が足りないと P がマイナスになった
    // Wなし実行はコマを置かないのでスロットを占有しない（使用済みにしない）。既に使用済みのスロットは不可（緊急発進との併用は可）
    const LF = (RS(p).pu3Launch && organ(p, 'Pu3')) ? RS(p).pu3Launch : RS(p).launchFree; // T22b：脈動核を持つと緊急進出の獲得量 3→4 倍（協調の上乗せには掛けない） // T18（O-12・第71部 §38 U7）：緊急進出＝空いている資源枠にワーカーを置くとき、生命核 1 個で獲得量 LF 倍（自己複製・自由行動・神の加護の即時枠は対象外）
    if (LF && a.useL) { if (a.slot === 'PB' && !RS(p).pbLaunch) throw new Error('緊急進出は自己複製には使えません'); /* T32（O-47）pbLaunch：自己複製も緊急進出の対象 */ if (a.shield || a.viaBoost || J) throw new Error('緊急進出はワーカーを置くときだけ使えます'); if (a.launchP) { const nc = ngCost(p); if (nc === null) throw new Error(trait(p, 'NG') && RS(p).ngLaunchP ? '犠牲（P で緊急進出）は 1 ラウンドに 1 回です' : '犠牲を持っていません'); if (p.P < nc) throw new Error(`個体数が足りません（犠牲は P${nc}）`); } else if (p.L <= 0) throw new Error('生命核がありません'); /* T49（O-91）犠牲：launchP＝生命核の代わりに P */ if (st.shared.used[usedKey(st, a.slot)] !== undefined) throw new Error('緊急進出は空いている資源枠にだけ使えます（使用済みの枠は協調進出）'); }
    if (J && (a.useL || a.bypassCoop || a.bypassMimic)) throw new Error('合流進出は緊急進出・協調進出と重ねられません');
    const nuUsed = st.shared.used[usedKey(st, a.slot)] !== undefined; let ngPaid = 0; // T49（O-91）互恵：使う前から使用済みの枠か／犠牲で払った P
    const cl = (a.viaBoost || J) ? { bypass: null } : a.shield ? peekSlot(st, p, a.slot, { useL: LF ? false : a.useL }) : claimSlot(st, p, a.slot, { useL: LF ? false : a.useL, useCoop: a.bypassCoop, mimic: a.bypassMimic });
    const launch = !!(LF && a.useL); if (p.round.boostLock && (launch || cl.bypass === 'coop' || cl.bypass === 'L' || (cl.bypass === 'mimic' && RS(p).nmMul))) throw new Error(cl.bypass === 'mimic' ? '神の加護を取ったこのラウンドは、擬態（獲得量 2 倍）は使えません' : '神の加護を取ったこのラウンドは、緊急進出・協調進出はできません'); /* T53（O-137）：擬態の 2 倍も倍率の 1 つ＝進出と同じ */ /* T40（O-69）lockBypass：資源枠の倍率は 1 つだけ */ if (launch) { if (a.launchP) { ngPaid = ngCost(p); p.P -= ngPaid; p.round.ngUsed = true; p.ngN = (p.ngN || 0) + 1; } else { p.L -= 1; investL(p, st, 1); } oracleHit(st, p, 'OLA'); } // viaBoost：神の加護の即時枠（コマ不要・占有しない・使用済みでも可）
    if (a.viaBoost || J) { /* コマ不要 */ } else if (a.shield) p.shields -= 1; else tok = useToken(p, false);
    const fv = RS(p).finalSlotVg; const finalR = st.round === (RS(p).rounds || G.ROUNDS); // 試作 finalSlotVg（第49部）：最終ラウンドの資源枠で祝福。{mode:'choice'（資源の代わりに祝福）|'add'（資源に加えて祝福）, vg:1}
    if (a.vg) { if (!(fv && fv.mode === 'choice' && finalR)) throw new Error('最終ラウンドの資源枠でだけ祝福を選べます'); if (a.slot === 'PB') throw new Error('自己複製は対象外'); if (fv.noBypass && (cl.bypass || a.shield || a.viaBoost || J)) throw new Error('最終Rの祝福は空いている枠にワーカーを置いたときだけ'); if (fv.once && p.round.finVgUsed) throw new Error('最終Rの祝福は各自1回'); p.round.finVgUsed = true; p.gemsets += fv.vg || 1; afterAction(st, p, `${G.SLOT_BY_ID[a.slot].name}（最終R：資源の代わりに祝福+${fv.vg || 1}）→ 祝福 ${p.gemsets}${cl.bypass ? '・' + bypassDesc(cl.bypass) : ''}`, !a.shield && !a.viaBoost); return !a.shield && !a.viaBoost; }
    const lm = (RS(p).launchMul && (cl.bypass === 'L' || cl.bypass === 'coop') && (G.RES_SLOTS.includes(a.slot) || (a.slot === 'PB' && RS(p).pbCoopBypass))) ? (cl.bypass === 'coop' && RS(p).adLaunch && organ(p, 'Ad3') ? RS(p).adLaunch : RS(p).launchMul) : (cl.bypass === 'mimic' && RS(p).nmMul && (G.RES_SLOTS.includes(a.slot) || (a.slot === 'PB' && RS(p).nmPB))) ? RS(p).nmMul : 1; if (cl.bypass === 'mimic' && RS(p).nmMul) p.nmN = (p.nmN || 0) + 1; /* T53（O-137）擬態：獲得量 2 倍（協調加算・互恵は倍にしない） */ /* T51（O-99）寄生核：協調進出 4 倍 */ // T33（O-51）pbCoopBypass：自己複製の協調進出も基礎が 2 倍 // T12（第69部 K1）：緊急発進・協調発進で使った資源枠は獲得量 2 倍（Pブーストは対象外・協調加算は通常）
    const pt = Math.floor(p.P / sc(p, 10)); const bm = RS(p).boostMax ? Math.max(launch ? LF : 1, p.round.resBoost || 1, lm) : launch ? LF : (p.round.resBoost || 1) * lm; /* T65（O-198・2026-12-07 ユーザー）boostMax：倍率は重ねず高い方 1 つ（加護・緊急進出・協調進出・擬態） */ // T18：緊急進出の 3 倍は神の加護の 2 倍と重ねない // 第35部 神の加護：このラウンドの残り、資源枠の獲得量が倍（協調加算・コストはそのまま）
    const desc = [];
    const cbBase = RS(p).coopBonusCap !== undefined ? Math.min(p.coop, RS(p).coopBonusCap + (p.coopCapAdd || 0)) : p.coop; // 協調加算（T4は上限+4・T7 群心核で上限+）
    let cb = cbBase; if (cl.bypass === 'coop' && RS(p).bypassCoopFull) cb = p.coop; // bypassCoopFull：協調発進で使った枠は上限なし
    const cm = RS(p).coopMode; let spend = 0;
    if (cm === 'tier') cb = p.coop >= 8 ? 3 : p.coop >= 4 ? 2 : p.coop >= 1 ? 1 : 0; // K1 段階制
    if (cm === 'half') cb = p.coopRoundUp ? Math.ceil(cb / 2) : Math.floor(cb / 2);
    if (cm === 'third') cb = RS(p).coopThirdRound ? Math.floor((cb + 1) / 3) : Math.floor(cb / 3); // T9：協調3個につき+1（切り捨て＝印 3・6・9・12／coopThirdRound＝四捨五入＝印 2・5・8・11）
    if (p.coopBonusAdd && p.coop > 0) cb += p.coopBonusAdd; // 群心核（hc3Bonus）：協調を持っていればボーナス+N // 資源全体を倍にした場合の近似（協調加算の相対価値を半分・切り捨て）
    if (RS(p).coopBonusSlots && !RS(p).coopBonusSlots.includes(a.slot)) cb = 0; // K2 ボーナスが付く枠を絞る
    if (cm === 'spend') { cb = 0; if (a.coopSpend && a.slot !== 'PB') { if (p.coop < 1) throw new Error('協調がありません'); p.coop -= 1; spend = RS(p).coopSpendGain || 3; } } // K3 消費型（協調の減少は収集物の数にも反映される）
    const coopTo = (res) => { if (cb > 0) { gainRes(p, res, cb); desc.push(`協調+${cb}${res}`); } if (spend > 0) { gainRes(p, res, spend); desc.push(`協調消費 ${res}+${spend}`); spend = 0; } };
    const herd = !!RS(p).herd, hc = RS(p).herdCost || 6; // T4：群体E/G＝Pを払って資源＋協調+1
    const SA = slotAmt(p, a.slot); // T19 #6：資源枠の基礎の獲得量
    if (a.slot === 'E5') { p.E += SA.E * bm; coopTo('E'); desc.unshift(`熱源吸収 +${SA.E * bm}E`); }
    const hcp = (RS(p).herdCoop || 1) + (p.herdCoopAdd || 0); // 試作 herdCoop／T7 群心網
    if (a.slot === 'EG') { if (herd) { p.P -= hc; p.E += SA.E * bm; gainRes(p, 'coop', hcp); coopTo('E'); desc.unshift(`群体同期 P${hc}→E+${SA.E * bm}・協調+${hcp}`); } else { p.E += sc(p, 2 + pt) * bm; coopTo('E'); desc.unshift(`群体同期 +${sc(p, 2 + pt) * bm}E`); } }
    if (a.slot === 'G3') { p.G += SA.G * bm; coopTo('G'); desc.unshift(`配列解析 +${SA.G * bm}G`); }
    if (a.slot === 'GG') { if (herd) { p.P -= hc; p.G += SA.G * bm; gainRes(p, 'coop', hcp); coopTo('G'); desc.unshift(`群体融合 P${hc}→G+${SA.G * bm}・協調+${hcp}`); } else { p.G += sc(p, 1 + pt) * bm; coopTo('G'); desc.unshift(`群体融合 +${sc(p, 1 + pt) * bm}G`); } }
    if (a.slot === 'P8') { const n8 = (RS(p).p8 || 8) * bm; p.P += n8; coopTo('P'); desc.unshift(`個体培養 +${n8}P`); }
    if (a.slot === 'ALL') { p.E += SA.E * bm; p.G += SA.G * bm; p.P += SA.P * bm; coopTo(a.coopRes || 'E'); desc.unshift(`資源合成 +${SA.E * bm}E+${SA.G * bm}G+${SA.P * bm}P`); }
    if (a.slot === 'PB') { const c = pbCost(p); if (p.G < c) throw new Error('Gが足りません'); p.G -= c; const pa = RS(p).pbBodyLv ? pbAdd(p, Math.max(lvIn(p, 'body'), launch && !ngPaid ? (autoLv(p, 'body') || 0) : 0)) : 0; const pg = pbBase(p) * bm + pa; p.P += pg; if (RS(p).pbCoop) coopTo('P'); desc.unshift(c ? `自己複製 G${c}→P+${pg}` : `自己複製 P+${pg}${pa ? `（${pbBase(p) * bm}＋身体 Lv×${RS(p).pbBodyLv}）` : ''}`); } // T33（O-51）：身体 Lv×5 は倍にしない・緊急進出の生命核で身体が自動で上がるときは上がった後の Lv // 試作 pbCoop：Pブーストも協調加算の対象
    { const nu = trait(p, 'NU'), NUG = RS(p).nuGain; if (nu && NUG && nuUsed && (cl.bypass || J || a.viaBoost)) { const k = NUG[nu.strong ? 0 : 1], r = (a.slot === 'E5' || a.slot === 'EG') ? 'E' : (a.slot === 'G3' || a.slot === 'GG') ? 'G' : a.slot === 'ALL' ? (a.coopRes || 'E') : 'P'; gainRes(p, r, k); p.nuGot = (p.nuGot || 0) + k; desc.push(`互恵 ${r}+${k}`); } } // T49（O-91）互恵：使用済みの資源枠を使ったとき（協調進出・合流進出・擬態・神の加護など）、協調加算と同じ資源に +6／+4（倍率の外・自己複製は P）
    if (RS(p).boostMax) { const rb = p.round.resBoost || 1; if (launch) desc.push(ngPaid ? `緊急進出（犠牲・P${ngPaid}）：獲得量${bm}倍` : `緊急進出（L-1）：獲得量${bm}倍`); else if (rb > 1 && rb >= lm) desc.push(`神の加護：獲得量${bm}倍`); else if (lm > 1) desc.push(cl.bypass === 'mimic' ? `擬態：獲得量${lm}倍` : `進出：獲得量${lm}倍`); } else { if ((p.round.resBoost || 1) > 1 && !launch) desc.push('神の加護：倍'); if (lm > 1) desc.push(cl.bypass === 'mimic' ? `擬態：獲得量${lm}倍` : `進出：獲得量${lm}倍`); if (launch) desc.push(ngPaid ? `緊急進出（犠牲・P${ngPaid}）：獲得量${LF}倍` : `緊急進出（L-1）：獲得量${LF}倍`); }
    if (fv && fv.mode === 'add' && finalR && (!a.viaBoost || (a.boostVg && !fv.noBoost)) && !J && !(fv.noBypass && (cl.bypass || a.shield)) && !(fv.once && p.round.finVgUsed)) { p.round.finVgUsed = true; p.gemsets += fv.vg || 1; desc.push(`最終R：祝福+${fv.vg || 1}（祝福 ${p.gemsets}）`); } // 試作 finalSlotVg add
    if (cl.bypass) desc.push(bypassDesc(cl.bypass));
    if (a.shield) desc.push('自由行動'); if (J) desc.push('合流進出'); if (a.viaBoost) desc.push('神の加護の即時枠');
    afterAction(st, p, desc.join('・'), !a.shield && !a.viaBoost && !J);
    return !a.shield && !a.viaBoost && !J;
  };

  // トラック進行： {track, pay:'E'|'P'|'G', useL, bonus}
  ACTIONS.track = (st, p, a) => {
    if (a.track === 'star') return starTrack(st, p, a); // T25（O-23）：星海
    const c = stepCost(p, a.track, a.bonus); if (c === null) throw new Error('Lv5です');
    if (a.steps === 2) { // T10（第58部 §4-1）二段進行：E 進行は 2 段まとめて払える（手番 1 つ・Lv6 には入らない・E 払いのみ）
      if (!RS(p).doubleStep) throw new Error('この数値セットに二段進化はありません'); if (a.bonus) throw new Error('追加アクションでは二段進化できません');
      const lv0 = p.lv[a.track]; const mt = multiTop(p); if (lv0 >= (mt ? 5 : 4)) throw new Error(mt ? '二段進化は Lv6 までです' : '二段進化は Lv5 までです'); if (a.pay && a.pay !== 'E') throw new Error('二段進化は E 払いのみです');
      const m2 = multiPlan(p, a.track, 2); if (!m2) throw new Error('二段進化できません');
      useToken(p, true); const r = payE(p, m2.E, a.useL); const p6 = m2.lv6 ? lv6PayNow(st, p, a.track, a.useL, 0) : ''; consumeNext(p, a.track);
      afterAction(st, p, `${G.TRACK_INFO[a.track].name}を二段進化（E${r.E}${r.L ? '+L' + r.L : ''}${p6 ? '＋Lv6 ' + p6 : ''}）`, true);
      advanceTrack(st, p, a.track, '進化'); advanceTrack(st, p, a.track, '進化'); return true; }
    if (a.steps === 3) { // T14（第71部 §9 D-a）三段進行：突然変異の回数（強 2・弱 1）を 1 つ使い、3 段分の E を合算して手番 1 つ（Lv5 まで・E 払いのみ・自力扱い）
      const pm = dvPerm(p); if (!can3(p)) throw new Error(pm ? '三段進化は突然変異の強を持っているときだけです' : '三段進化は突然変異の回数が残っているときだけです'); if (a.bonus) throw new Error('追加アクションでは三段進化できません');
      if (p.lv[a.track] >= (pm ? 4 : 3)) throw new Error(pm ? '三段進化は Lv6 までです' : '三段進化は Lv5 までです'); if (a.pay && a.pay !== 'E') throw new Error('三段進化は E 払いのみです');
      const m3 = multiPlan(p, a.track, 3); if (!m3) throw new Error('三段進化できません');
      useToken(p, true); const r = payE(p, m3.E, a.useL); const p6 = m3.lv6 ? lv6PayNow(st, p, a.track, a.useL, 0) : ''; consumeNext(p, a.track); if (!pm) p.dv3 -= 1;
      afterAction(st, p, `${G.TRACK_INFO[a.track].name}を三段進化（E${r.E}${r.L ? '+L' + r.L : ''}${p6 ? '＋Lv6 ' + p6 : ''}${pm ? '' : `・突然変異 残${p.dv3}`}）`, true);
      advanceTrack(st, p, a.track, '進化'); advanceTrack(st, p, a.track, '進化'); advanceTrack(st, p, a.track, '進化'); return true; }
    if (a.track === 'body' && RS(p).bodyNoE && p.lv.body < 5) throw new Error('この数値セットでは身体は生命核の投入でのみ上がります（Lv6はEで可）'); // 試作 bodyNoE
    const g5 = (p.lv[a.track] === 4 && RS(p).lv5G) ? RS(p).lv5G : (p.lv[a.track] === 5 && RS(p).lv6G) ? RS(p).lv6G : 0; if (g5 && p.G < g5) throw new Error(`Lv${p.lv[a.track] + 1}に入るには遺伝子G${g5}が必要です`); // 試作 lv5G／lv6G（Lv6はE＋Gの両方）
    if (!a.bonus) useToken(p, true);
    let paid;
    if ((a.pay === 'P' || a.pay === 'G') && RS(p).noAlt) throw new Error('この数値セットでは代替払い（P／G）はありません');
    if (p.lv[a.track] === 5 && lv6PayDef(p, a.track)) paid = lv6PayNow(st, p, a.track, a.useL, 0); // 案B：Lv6 はその色の資源で払う（P/G 代替払いは不可）
    else if (a.pay === 'P') { if (a.track !== 'body') throw new Error('Pで払えるのは身体のみ'); if (p.P < c * 3) throw new Error('Pが足りません'); p.P -= c * 3; paid = `P${c * 3}`; }
    else if (a.pay === 'G') { if (a.track !== 'intel') throw new Error('Gで払えるのは知性のみ'); if (p.G < c) throw new Error('Gが足りません'); p.G -= c; paid = `G${c}`; }
    else { const r = payE(p, c, a.useL); paid = `E${r.E}${r.L ? '+L' + r.L : ''}`; }
    if (g5) { p.G -= g5; paid += `+G${g5}`; }
    consumeNext(p, a.track);
    { const ca2 = organ(p, 'Ca2'); if (ca2 && !ca2.strong && p.uses.ca2 < 3) p.uses.ca2 += 1; }
    afterAction(st, p, `${G.TRACK_INFO[a.track].name}を進化（${paid}${a.bonus ? '・追加アクション' : ''}）`, !a.bonus);
    advanceTrack(st, p, a.track, '進化');
    return !a.bonus;
  };

  // 繁殖変換： {nP, nL, bonus}（旧形式 {pay:'P'|'L'|'E'} も受ける）。T14（第71部 §19 S-c）：P 払いの段と L 払いの段を同時に行える（それぞれ 1 段・増殖暴走の強で 2 段）。旧セットは 1 段ずつ
  ACTIONS.breed = (st, p, a) => {
    const R = RS(p); const multi = R.mbMode === 'multi';
    if (!R.gauge && !p.tokens.includes('AT')) throw new Error('活性化できる追加ワーカー（AT）がありません');
    if (a.pay === 'E') { // 試作 breedE：Eでも払える（旧）
      const c = breedCost(p); if (c === null) throw new Error('繁殖は上限です'); const eAlt = R.breedE ? R.breedE[p.breed] : null; if (eAlt === null) throw new Error('この数値セットでは E で繁殖できません');
      if (p.E < eAlt) throw new Error(`エネルギーが足りません（必要E${eAlt}）`); if (!a.bonus) useToken(p, true); p.E -= eAlt; p.breed += 1;
      afterAction(st, p, `繁殖（E${eAlt}）`, !a.bonus); addUpgrade(st, p, `繁殖×${3 + p.breed}`); return !a.bonus; }
    let nP, nL; if (a.nP !== undefined || a.nL !== undefined) { nP = a.nP | 0; nL = a.nL | 0; } else { nP = a.pay === 'L' ? 0 : 1; nL = a.pay === 'L' ? 1 : 0; }
    const total = nP + nL; if (total < 1) throw new Error('繁殖：段数を選んでください');
    const left = breedLeft(p); if (left <= 0) throw new Error('繁殖は上限です'); if (total > left) throw new Error(`繁殖はあと ${left} 段です`);
    if (nL && !R.breedL) throw new Error('この数値セットでは生命核で繁殖できません');
    if (!multi && total > 1) throw new Error('繁殖は 1 段ずつです');
    const mx = breedMaxN(p); if (nP > mx || nL > mx) throw new Error(`繁殖：P 払い・生命核払いはそれぞれ ${mx} 段まで${mx === 1 && multi ? '（増殖暴走の強で 2 段）' : ''}`);
    let costP = 0; { const b0 = p.breed; for (let i = 0; i < nP; i++) { costP += breedCost(p); p.breed += 1; } p.breed = b0; } const costL = nL * (R.breedL || 0);
    if (p.P < costP) throw new Error(`個体数が足りません（必要P${costP}・所持P${p.P}）`); if (p.L < costL) throw new Error(`生命核が足りません（必要L${costL}）`);
    if (!a.bonus) useToken(p, true);
    if (nP) { p.P -= costP; p.pInv = (p.pInv || 0) + nP; p.pInvBody = (p.pInvBody || 0) + nP; }
    if (nL) { p.L -= costL; for (let i = 0; i < nL; i++) investL(p, st, R.breedL); if (R.bodyBulkLv4 && R.breedL >= R.bodyBulkLv4) p.lBulk = true; }
    const b1 = p.breed; p.breed += total;
    afterAction(st, p, `繁殖（${[nP ? `P${costP}${total > 1 ? ' で ' + nP + ' 段' : ''}` : '', nL ? `L${costL}${total > 1 ? ' で ' + nL + ' 段' : ''}` : ''].filter(Boolean).join('＋')}）`, !a.bonus); // v3.104（O-21）：合計の額と段数を取り違えない書き方（2 段以上のとき「P300 で 2 段」）
    for (let i = 1; i <= total; i++) addUpgrade(st, p, `繁殖×${3 + b1 + i}`);
    return !a.bonus;
  };

  // 器官建造： {organ, useL, li2Res, li3Res, bonus}
  ACTIONS.organ = (st, p, a) => doOrgan(st, p, a, null);
  // O-163（2026-12-03）：急速形成・器官の恩寵（系統）で連結の資源を 1 枚ごとに＝liResBy {Li2:'E', Li3:'G'}。無ければ liRes 1 つ（前の版の保存）
  const liResOf = (a, id) => (a.liResBy && a.liResBy[id]) || a.liRes;
  // 急速形成の並び（系統ごとに 2 枚・3 枚）。異形（O-227）を持つ人は、今できる順番をすべて
  function burstSeqs(st, p) {
    const B = RS(p).burst; if (!B) return []; const mx = B.max || 3, out = [], F = st.shared.organField;
    st.shared.lineages.forEach(lin => { const n = lineageCount(p, lin); if (!trait(p, 'KG')) { const seq = [1, 2, 3].filter(t => t > n).map(t => lin + t).filter(id => F.includes(id)); for (let k = 2; k <= Math.min(seq.length, mx); k++) out.push(seq.slice(0, k)); return; }
      const ids = [1, 2, 3].map(t => lin + t).filter(id => F.includes(id)), go = (seq) => { if (seq.length >= 2) out.push(seq); if (seq.length >= mx) return; const q = Object.assign({}, p, { organs: p.organs.concat(seq.map(id => ({ id, strong: true }))) }); ids.forEach(id => { if (formOk(q, id)) go(seq.concat(id)); }); }; go([]); });
    return out;
  }
  // 一気立て（T14・第71部 §7・§14・ユーザー決定「制限なし」）： {organs:[id,...]（同じ系統・階層順・2〜max 枚）, useL, liRes}。各々の値段・後追い料・建造時効果あり。W は 1 個（1 枚目で使用）
  ACTIONS.burst = (st, p, a) => {
    const B = RS(p).burst; if (!B) throw new Error('この数値セットに急速形成はありません'); const mx = B.max || 3;
    const ids = a.organs || []; if (ids.length < 2) throw new Error('急速形成は 2 枚以上を続けて形成します'); if (ids.length > mx) throw new Error(`急速形成は ${mx} 枚までです`);
    if (ids.some(id => !G.ORGANS[id])) throw new Error('器官が不正です'); const lin = G.ORGANS[ids[0]].lin; if (ids.some(id => G.ORGANS[id].lin !== lin)) throw new Error('急速形成は同じ系統の器官だけです');
    if (new Set(ids).size !== ids.length) throw new Error('同じ器官は 1 枚までです');
    if (!trait(p, 'KG')) for (let i = 1; i < ids.length; i++) if (G.ORGANS[ids[i]].tier !== G.ORGANS[ids[i - 1]].tier + 1) throw new Error('急速形成は系統内の形態の順に続けます');
    if (ids.some(id => !st.shared.organField.includes(id))) throw new Error('器官の場にない器官です'); if (a.bonus) throw new Error('追加アクションでは急速形成できません');
    if (B.perGame && (p.uses.burst || 0) >= B.perGame) throw new Error(`急速形成は 1 人 ${B.perGame} 回です`); if (B.perRound && (p.round.burst || 0) >= B.perRound) throw new Error(`急速形成は 1 ラウンド ${B.perRound} 回です`); // 計測用の回数制限（既定なし）
    p.uses.burst = (p.uses.burst || 0) + 1; p.round.burst = (p.round.burst || 0) + 1;
    const fd = !!RS(p).burstFirstDiff; const bmu = RS(p).burstMul || 0; /* T55（O-147）：1 枚目は 1 枚の額・2 枚目から burstMul 倍 */ // O-62（T34）：1 枚目は通常の形成と同じ額（形成済みの続きなら差額）・2 枚目からは定価
    let useL = a.useL | 0; const e0 = p.E, g0 = p.G, L0 = useL; let totE = 0, totG = 0; { const q = clone(p); ids.forEach((id, i) => { const c = organCost(st, q, id, !(fd && !i), false, i ? bmu : 0); if (c) { totE += c.E; totG += c.G; q.organs.push({ id, strong: true }); } }); } // 2026-11-09 ユーザー指摘：不足のメッセージが 1 枚ぶんの値段だった → 合計で出す
    let at = ids[0]; try { ids.forEach((id, i) => { at = id; const c = organCost(st, p, id, !(fd && !i), false, i ? bmu : 0); if (!c) throw new Error(`${id} は今は形成できません（系統内は形態の順）`); const lk = Math.min(useL, Math.ceil(Math.max(0, c.E - p.E) / (p.lValue || sc(p, 3)))); useL -= lk; const lr = liResOf(a, id); doOrgan(st, p, { organ: id, useL: lk, li2Res: lr || a.li2Res, liRes: lr, li3Res: lr || a.li3Res, full: !(fd && !i), mul: i ? bmu : 0, burstHead: !i }, i ? 'chain' : null); }); }
    catch (e) { if (!/が足りません/.test(e.message)) throw e; const lv = p.lValue || sc(p, 3); throw new Error(`急速形成（${ids.join('→')}）は合計 E${totE}+G${totG}${bmu ? `（2 枚目から ${bmu} 倍）` : fd ? '' : '（定価）'}。所持 E${e0}・G${g0}${L0 ? `＋生命核${L0}（=E${L0 * lv}）` : ''}では ${at} の形成で${/遺伝子/.test(e.message) ? 'G' : 'E'}が足りません${!/遺伝子/.test(e.message) && p.L > L0 && !RS(p).noLSub ? `（生命核1=E${lv}で補えます）` : ''}`); }
    log(st, p.id, `${p.name}：急速形成（${G.LINEAGES[lin]}系統 ${ids.length} 枚・ワーカー 1）`);
    return true;
  };
  // mode：null＝通常／'free'＝無料（恩寵枠・器官の恩寵の1枚目。コマは呼び出し側が使用済み）／'half'＝半額（同・2枚目。コマ不要）
  function doOrgan(st, p, a, mode) {
    const c = organCost(st, p, a.organ, !!a.full, false, a.mul); if (!c) throw new Error('その器官は今は形成できません（系統内は形態の順）');
    if (organ(p, a.organ)) throw new Error('形成済みです');
    if (RS(st).organExcl) { const u = st.shared.organUsed[a.organ]; if (u !== undefined && u !== p.id) throw new Error(`このカードは今ラウンド ${P(st, u).name} が形成しました（1ラウンド1人）`); }
    if (!mode || mode === 'half') { const nd = trait(p, 'ND'); if (nd && RS(p).ndDisc) { const c0 = organCost(st, Object.assign({}, p, { traits: p.traits.filter(t => t.id !== 'ND') }), a.organ, !!a.full, false, a.mul); if (c0) p.ndSaved = (p.ndSaved || 0) + Math.max(0, c0.E - c.E); } } // T44（O-79）計測用：分化で安くなった E の合計
    let e = c.E, g = c.G; if (mode === 'free' || mode === 'freeChain' || mode === 'boon') { e = 0; g = 0; } else if (mode === 'half') { e = ceilHalf(e); g = ceilHalf(g); } // 'freeChain'＝T15 器官の恩寵の 2 枚目以降（無料・コマ不要）。追加アクションの E 半額は削除（O-03）
    if (a.payP) { if (!p.altFuel) throw new Error('代替燃料がありません'); const need = altFuelP(p, e); if (p.P < need) throw new Error(`Pが足りません（E${e}＝P${need}）`); }
    if (!a.bonus && !mode) useToken(p, false);
    if (a.payP) { const need = altFuelP(p, e); p.P -= need; log(st, p.id, `${p.name}：代替燃料でE${e}ぶんをP${need}で支払い`); e = 0; } // 第42部 N5 代替燃料（強 E1＝P1／弱 E1＝P2）
    const r = payE(p, e, a.useL); if (g) { if (p.G < g) throw new Error(`遺伝子が足りません（必要G${g}・所持G${p.G}）`); p.G -= g; }
    let bCoop = 0; const logAt = st.log.length; // O-24：形成時の効果のログは「形成」の行の後に出す
    let ampE = 0; if (a.amp) { const AM = RS(p).amplify; if (!AM) throw new Error('この数値セットに増幅はありません'); if (p.uses.amplify >= 1) throw new Error('増幅は1人1回です'); if (!ampOk(p, a.organ, false)) throw new Error(`増幅できるのは${ampTargetText(p)}の器官です`); ampE = G.ampE(p); if (p.E < ampE) throw new Error(`エネルギーが足りません（増幅の E${ampE}）`); p.E -= ampE; p.uses.amplify += 1; } // 2026-11-05 v3.66 ユーザー提案：建造と同時に増幅（+E24・手番は建造の 1 つだけ）
    if (c.first) st.shared.organFirst[a.organ] = p.id;
    { const ca1 = organ(p, 'Ca1'); if (ca1 && !ca1.strong && p.uses.ca1 < 3) p.uses.ca1 += 1; }
    // 建造前の連結効果（既存の器官が反応）
    if (RS(p).organFx !== 2) { const li1 = organ(p, 'Li1'); if (li1) p.E += sc(p, li1.strong ? 2 : 1) * (li1.amp ? 2 : 1); // 2026-10-22 弱も恒久（E+1）・v3.70 増幅で 2 倍
      const li2 = organ(p, 'Li2'); if (li2) gainRes(p, a.li2Res || 'E', sc(p, li2.strong ? 3 : 2) * (li2.amp ? 2 : 1)); } // T13（organFx 2）では連結は建造時だけの効果（下）
    { const amp = p.ampReserve === a.organ || !!a.amp; p.organs.push(amp ? { id: a.organ, strong: c.strong, amp: true } : { id: a.organ, strong: c.strong }); if (p.ampReserve === a.organ) { p.ampReserve = null; log(st, p.id, `${p.name}：${a.organ} は増幅の予約により効果2倍`); } else if (a.amp) log(st, p.id, `${p.name}：${a.organ} を形成と同時に増幅（E${ampE}）→ 効果2倍`); } if (RS(st).organExcl) st.shared.organUsed[a.organ] = p.id; // v3.65 増幅の予約
    { const gb = (t) => { p.gateBonus = p.gateBonus || {}; p.gateBonus[t] = (p.gateBonus[t] || 0) + 1; }; const o = a.organ, sg = c.strong; const am = p.organs[p.organs.length - 1].amp ? 2 : 1; const gc = (n) => { const b0 = p.coop; gainRes(p, 'coop', n); bCoop += p.coop - b0; }; /* O-32：形成時に増えた協調は「形成」の行に書く */ // T7 器官の建造時効果（v3.70：建造と同時の増幅なら数の効果 2 倍）
      if (o === 'Hc1') gc((RS(p).hc1Coop || [2, 1])[sg ? 0 : 1] * am); if (o === 'Hc2' && !RS(p).hc3Herd) p.herdCoopAdd = (RS(p).hc2Herd || (sg ? 2 : 1)) * am; /* T28（O-29）hc2Herd */ if (o === 'Hc3' && RS(p).hc3Herd) p.herdCoopAdd = (p.herdCoopAdd || 0) + RS(p).hc3Herd * am; /* T55（O-147）群心核：群体同期・群体融合のたび協調+1 */ if (o === 'Hc3') { if (RS(p).hc3Bonus) p.coopBonusAdd = (p.coopBonusAdd || 0) + sc(p, RS(p).hc3Bonus); else if (RS(p).hc3RoundUp) p.coopRoundUp = true; else p.coopCapAdd = sg ? 2 : 1; if (sg && !RS(p).noOrganGate) gb('social'); if (RS(p).hc3Shield) { if (RS(p).joinNow) addShield(st, p, RS(p).hc3Shield, '群心核'); else { p.shields += RS(p).hc3Shield; log(st, p.id, `${p.name}：群心核で自由行動+${RS(p).hc3Shield}`); } } } // T14（第71部 §11 H3-e）：ゲート+1 の代わりに建造時 Wなし実行権+1
      const PI = RS(p).pulseInc; // T22（O-18）：脈動点・脈動腺は収入 P（形成時の生命核・産出+3 はなし）・脈動核は緊急進出 4 倍（pu3Launch）
      if (o === 'Pu1' && !PI) p.L += am; if (o === 'Pu2' && !PI) p.yieldAdd = (p.yieldAdd || 0) + sc(p, 1) * am; if (o === 'Pu3' && !PI) { p.lValue = Math.max(p.lValue || sc(p, 3), sc(p, RS(p).pu3Rate || 4)); if (sg && !RS(p).noOrganGate) gb('body'); if (RS(p).pu3L) { p.L += RS(p).pu3L * am; log(st, p.id, `${p.name}：脈動核で 生命核+${RS(p).pu3L * am}`); } } // T14（第71部 §11 P3-a）：建造時 L+1 ＋ 1L＝18（pu3Rate 6）
      if (o === 'Mg3' && sg && !RS(p).mg3NoGate) gb('metab'); if (o === 'Tl3' && sg && (RS(p).tlGateTier || 3) === 3) gb('intel'); // mg3NoGate＝試作：呼吸核のゲート+1なし／tlGateTier＝T13 では知性のゲート+1 を 2 段目に
      if (RS(p).organFx === 2) { const R2 = RS(p), d = G.ORGANS[o]; // T13（第70部 §6）：器官効果の第2版＝建造時の効果（数の効果は建造と同時の増幅で 2 倍）
        if (d.lin === 'Li') { const lm2 = R2.liMode === 'lineage'; const n = lm2 ? (d.tier === 3 ? st.shared.lineages.filter(l => lineageDone(p, l)).length : 1) : Math.min(R2.liCap || 99, p.organs.length); const per = (R2.liPer || [0, 0, 0])[d.tier - 1] || 0; const res = (R2.liRes || [])[d.tier - 1] ? (a.liRes || a.li2Res || 'E') : 'E'; const k = per * n; if (k) { gainRes(p, res, k); log(st, p.id, `${p.name}：${d.name}で ${res}+${k}（${lm2 ? (d.tier === 3 ? `完成した系統 ${n}×${per}` : '形成時') : `器官 ${n} 枚×${per}`}）`); } } // T18（O-12）liMode 'lineage'：連結膜・連結網は固定、連結核は完成した系統 1 つにつき（連結自身を含む）
        if (d.lin === 'Tl') { const gk = ((R2.tlBuild || [])[d.tier - 1] || 0) * am; if (gk) { p.G += gk; log(st, p.id, `${p.name}：${d.name}で G+${gk}`); } if (sg && d.tier === (R2.tlGateTier || 3) && d.tier !== 3 && !R2.noOrganGate) gb('intel'); if (R2.tlBasic) { if (d.tier === 2 || (d.tier === 3 && !R2.tl3NoFree)) p.pending.push({ type: 'rewardTrait', freeMax: R2.basicMax, basic: true, weakOnly: d.tier === 2, src: d.name }); } /* T55（O-147）：転写腺＝弱の基本形質・転写核＝基本形質（強が残っていれば強） */ else { if (d.tier === 2 && R2.tlFreeTier2) p.pending.push({ type: 'rewardTrait', freeMax: R2.tlFreeTier2, weakOnly: true }); if (d.tier === 3 && R2.tlFreeMax) p.pending.push({ type: 'rewardTrait', freeMax: R2.tlFreeMax }); } } // T14（第71部 §11 T2-c）：転写腺＝弱の形質 1 枚を無料（弱の値段 G12 以下）
        if (o === 'Hc2' && R2.hc2Coop) gc(R2.hc2Coop * am); if (o === 'Hc2' && R2.hc2Join) addShield(st, p, R2.hc2Join, '群心網'); /* T55（O-147）群心網：形成時 合流進出 */
        if (o === 'Mg2' && R2.mg2Build) { p.E += R2.mg2Build * am; log(st, p.id, `${p.name}：呼吸腺で E+${R2.mg2Build * am}`); }
        if (o === 'Pu2' && R2.pu2L && !R2.pulseInc) p.L += R2.pu2L * am; } }
    { const R5 = RS(p), o = a.organ; // T15（第71部 §25・§26）：新系統の建造時効果
      if (o === 'Fk2' && R5.fk2Build) { p.P += R5.fk2Build; log(st, p.id, `${p.name}：孵化腺で P+${R5.fk2Build}`); } if (R5.yrInc && o === 'Yr2') { p.G += R5.yrInc.Yr2G; log(st, p.id, `${p.name}：年輪腺で G+${R5.yrInc.Yr2G}`); } if (R5.yrInc && o === 'Yr3') p.pending.push({ type: 'cvIncome', n: R5.yrInc.Yr3 * st.round, src: `年輪核（ラウンド ${st.round}）` }); /* T49（O-91）年輪 */
      if (o === 'Ad1' && R5.adCoop) { const b0 = p.coop; gainRes(p, 'coop', R5.adCoop * (p.organs[p.organs.length - 1].amp ? 2 : 1)); bCoop += p.coop - b0; } /* T56（O-149）寄生膜：形成時 協調+1（合流進出より先・上限なら増えない） */
      if (o === 'Ad1' && R5.adJoin) addShield(st, p, R5.adJoin, '寄生膜'); // T51（O-99）寄生膜：形成時 合流進出
      if (o === 'Ad1' && R5.adRes) p.pending.push({ type: 'cvIncome', n: R5.adRes * (p.organs[p.organs.length - 1].amp ? 2 : 1), src: '寄生膜', pick: 1 }); /* T57（O-151）寄生膜：合流進出の後に好きな資源（E・G・P）+9（合流進出を見送っても受け取る） */
      if (o === 'Fk3') { if (R5.fk3P) { p.P += R5.fk3P; log(st, p.id, `${p.name}：孵化核で P+${R5.fk3P}`); } p.pending.push({ type: 'fkBreed' }); } // T42（O-76）fk3P：P を先に受け取ってから繁殖
      if (o === 'Pr2' && R5.propel && R5.propel.pr2Star && starOn(st) && (p.star | 0) < STAR_MAX) { const e = { type: 'prStar', src: '遊泳腺' }, i = p.pending.findIndex(x => x.type === 'prJump'); if (i >= 0) p.pending.splice(i, 0, e); else p.pending.push(e); } // T42（O-76）：遊泳腺＝形成時に星海の進化 1 回（今までの遊泳核の動き）・同じ手番の遊泳核より先
      if (o === 'Pr3' && R5.propel && R5.propel.pr3Jump && starOn(st)) p.pending.push({ type: 'prJump' }); // T42（O-76）：遊泳核＝星渡と同じ払い方で 1 段（払えなければ解決のときに何も起きない）
      else if (o === 'Pr3' && R5.propel && starOn(st) && (p.star | 0) < STAR_MAX) p.pending.push({ type: 'prStar' }); // T27（O-27）：遊泳核＝手番なしで星海の進化 1 回
      if (G.ORGANS[o].lin === 'Nv' && R5.nvTrait) { const n = traitCountC(p); if (R5.nvTrait === 2) { const n0 = n - nvWeight(p, o); (R5.traitCoef || [4, 8]).filter(t => t > n0 && t <= n).forEach(t => addUpgrade(st, p, `形質${t}枚目（神経を含む）`)); // T19（O-13 #5）：神経は 2 枚ぶん＝3／6 枚目を飛び越える場合も数える
          if (p.intel4Vg) { const k = Math.floor(traitCountI(p) / 3) - (p.intel4VgN || 0); if (k > 0) { p.gemsets += k; p.intel4VgN = (p.intel4VgN || 0) + k; log(st, p.id, `${p.name}：祝福+${k}（知性 Lv4：形質${traitCountI(p)}枚ぶん・${traitCountWhy(p)}）→ 祝福 ${p.gemsets}`); } } }
        else if ((R5.traitCoef || [4, 8]).includes(n)) addUpgrade(st, p, `形質${n}枚目（神経を含む）`); }
      if (R5.incNow && !R5.noIncNowOrg) incomeNow(st, p, G.ORGANS[o].lin === 'Fk' ? 'org:Fk' : 'org:' + o, G.ORGANS[o].name); /* O-14 noIncNowOrg（計測用 T19b 以降）：器官の形成時の即時はなし */ // T19（O-13 #3）：形成したその場で、その器官自身の収入 1 回ぶん
      if (o === 'Nv2' && R5.nv2Vg) { p.gemsets += R5.nv2Vg; log(st, p.id, `${p.name}：神経網で 祝福+${R5.nv2Vg} → 祝福 ${p.gemsets}`); } /* T55（O-147） */
      if (o === 'Nv3' && R5.nv3Vg) { p.gemsets += R5.nv3Vg; log(st, p.id, `${p.name}：神経核で 祝福+${R5.nv3Vg} → 祝福 ${p.gemsets}`); }
      if (o === 'Lm2' && R5.lm2Vg) { p.gemsets += R5.lm2Vg; log(st, p.id, `${p.name}：発光腺で 祝福+${R5.lm2Vg} → 祝福 ${p.gemsets}`); }
      if (o === 'Lm3') { if (R5.lm3Real) addGem(st, p, 'metab', R5.lm3Real, '発光核'); if (R5.lm3Vg) { p.gemsets += R5.lm3Vg; log(st, p.id, `${p.name}：発光核で 祝福+${R5.lm3Vg} → 祝福 ${p.gemsets}`); } } }
    if (trait(p, 'KG')) { const d = G.ORGANS[a.organ]; let low = true; for (let t = 1; t < d.tier; t++) if (!organ(p, d.lin + t)) low = false; if (lineageCount(p, d.lin) === 1) p.kgFirst = (p.kgFirst || []).concat(a.organ); if (!low) { p.kgSkip = (p.kgSkip || []).concat(a.organ); log(st, p.id, `${p.name}：異形で ${G.ORGANS[a.organ].name} を形態の順を飛ばして形成`); } }
    earlyInc(st, p, a.organ);
    if (a.organ === 'Rh1' && RS(p).rhLife) { p.L += 1; if (c.strong) p.lValue = (p.lValue || sc(p, 3)) + sc(p, 1); log(st, p.id, `${p.name}：先導（生命核版）で L+1${c.strong ? '・1Lの価値+1' : ''}`); } // 試作 rhLife
    afterAction(st, p, `${mode === 'boon' ? '未踏の糧：' : mode === 'free' || mode === 'freeChain' ? '恩寵枠（器官の恩寵）：' : mode === 'half' ? '恩寵枠（器官の恩寵・半額）：' : mode === 'chain' || a.burstHead ? '急速形成：器官 ' : '器官 '}${a.organ} ${G.ORGANS[a.organ].name} を形成（${RS(st).organSameEffect ? '' : c.strong ? '強・' : '弱・'}E${r.E}${r.L ? '+L' + r.L : ''}${g ? '+G' + g : ''}${c.diff && !mode ? `・差額＝定価 E${c.list.E}+G${c.list.G} から前の段 E${c.diff.E}+G${c.diff.G} を引く` : ''}${bCoop ? `・協調+${bCoop}` : ''}）`, !a.bonus && mode !== 'half' && mode !== 'chain' && mode !== 'freeChain' && mode !== 'boon'); { const fx = st.log.splice(logAt, st.log.length - 1 - logAt); st.log.push(...fx); } // mode 'chain'＝一気立ての 2 枚目以降（コマは 1 枚目で使用済み）
    if (G.ORGANS[a.organ].tier >= 1 && !G.ORGANS[a.organ].special && lineageCount(p, G.ORGANS[a.organ].lin) === 3) oracleHit(st, p, 'OLI'); // T51（O-99）神託：系統の完成（O-227：3 枚そろったとき＝順に形成する人は第 3 形態の形成と同じ）
    const lin = G.ORGANS[a.organ].lin; const cnt = lineageCount(p, lin);
    let complete = cnt === 3 && !nrTwoHas(p, lin); // T13 適応放散（強）で 2 枚完成済みの系統は 3 枚目で再完成しない
    if (!complete && cnt === 2 && nrTwoLeft(p)) { complete = true; p.nrTwoLins = p.nrTwoLins || []; p.nrTwoLins.push(lin); log(st, p.id, `${p.name}：適応放散で${G.LINEAGES[lin]}系統は 2 枚で完成`); } // T14：強 2 系統・弱 1 系統まで
    if (complete) {
      const done = st.shared.lineages.filter(l => lineageDone(p, l)).length; // 完成済み系統数（今回を含む）
      if (p.lineageE3) { p.E += sc(p, 3); log(st, p.id, `${p.name}：適応放散（弱）で E+${sc(p, 3)}`); }
      if (RS(p).lineageCoefAt) { if (RS(p).lineageCoefAt.includes(done)) addUpgrade(st, p, `${G.LINEAGES[lin]}系統完成（${done}系統目）`); else log(st, p.id, `${p.name}：${G.LINEAGES[lin]}系統完成（${done}系統目・成熟度+1は ${RS(p).lineageCoefAt.join('・')} 系統目だけ）`); } // T15 係数 B
      else if (RS(p).lineageCoefMax !== undefined && done > RS(p).lineageCoefMax + (p.lineageCoefAdd || 0)) log(st, p.id, `${p.name}：${G.LINEAGES[lin]}系統完成（成熟度+1は${RS(p).lineageCoefMax}系統目まで・今回は無し）`); else addUpgrade(st, p, `${G.LINEAGES[lin]}系統完成`);
      if (RS(p).organFx !== 2) { const li3 = organ(p, 'Li3'); if (li3) gainRes(p, a.li3Res || 'E', sc(p, li3.strong ? 6 : 4) * (li3.amp ? 2 : 1)); }
    }
    const lins = new Set(p.organs.map(o => G.ORGANS[o.id].lin));
    if (!RS(st).noRegime && lins.size >= 4 && !p.regime) { p.regime = true; p.inc[a.regimeRes || 'E'] += 1; log(st, p.id, `${p.name}：体制完成（収入+1・終了時+${RS(st).regimePt}点）`); }
    // 収斂T2：3/6/9枚（弱4枚ごと）で協調+1（遡って算入）
    const cv2 = organ(p, 'Cv2'); if (cv2) { const step = cv2.strong ? 3 : 4; const due = Math.floor(p.organs.length / step); while (p.cv2Granted < due) { p.cv2Granted += 1; gainRes(p, 'coop', 1); log(st, p.id, `${p.name}：群心器で協調+1`); } }
    // 感応系：建造時の再発動／ワイルド色
    if (a.organ === 'Re1' || a.organ === 'Re3') { const reached = reachedMilestones(p); if (reached.length) p.pending.push({ type: 'reMilestone', organ: a.organ, strong: c.strong }); else log(st, p.id, `${p.name}：再発動できる到達済み報酬がありません`); }
    if (a.organ === 'Re2' && c.strong) p.pending.push({ type: 'wildColor' });
    return !a.bonus;
  }

  // 大量消費： {kind:'MB'|'MI'|'MS'|'MM', traits:[2], free}
  ACTIONS.mass = (st, p, a) => {
    const c = a.free ? 0 : massCost(p, a.kind);
    let byp = null, bPaid = null; // bPaid：淘汰の 2 人目の払い（ログ用）
    const lm = (!a.free && a.kind === 'MB' && a.pay === 'L' && RS(p).massL) ? RS(p).massL : null; // 試作 massL：大量消費(身体)を生命核でも
    if (lm !== null) { if (p.L < lm) throw new Error(`生命核が足りません（必要L${lm}）`); { const cr = claimSlot(st, p, a.kind, { bodyMass: true, useL: a.bypassL, useCoop: a.bypassCoop, second: a.second, secondPay: a.secondPay }); byp = cr.bypass; bPaid = cr.paid; } useToken(p, false); p.L -= lm; investL(p, st, lm); if (RS(p).bodyBulkLv4 && lm >= RS(p).bodyBulkLv4) p.lBulk = true; }
    const nMM = a.kind === 'MM' && !a.free && lm === null ? (a.n || 1) : 1; let cAll = c; // O-34 計測のみ：淘汰（代謝）の口数（2 口目以降は耐性の強・一度きりの軽減なし）
    if (nMM > 1) { if (nMM > mmMax(p)) throw new Error(`淘汰（代謝）は ${mmMax(p)} 口までです`); const f0 = p.mcFree, n0 = p.next.mass; p.mcFree = 0; p.next.mass = 0; const cR = massCost(p, 'MM'); p.mcFree = f0; p.next.mass = n0; cAll = c + cR * (nMM - 1); }
    if (lm === null && !a.free) { if (p.P < cAll) throw new Error(`個体数が足りません（必要P${cAll}・所持P${p.P}）`); { const cr = claimSlot(st, p, a.kind, { bodyMass: a.kind === 'MB', useL: a.bypassL, useCoop: a.bypassCoop, second: a.second, secondPay: a.secondPay }); byp = cr.bypass; bPaid = cr.paid; } useToken(p, false); p.P -= cAll; p.next.mass = 0; if (p.mcFree && RS(p).mcMode === 'freeOnce' && c === 0) p.mcFree -= 1; }
    const ret = massRet(p); // O-36 計測のみ massRetMetab：淘汰 4 種を実行したあと P が（代謝 Lv−1）×massRetMetab 返る（実行した時点の Lv）
    const mmG = a.kind === 'MM' ? mmGainOf(p) : null; const mmX = !!(RS(p).mmLv || RS(p).mmMulti || RS(p).mmLvMetab); // 実行した時点の Lv
    const desc = `${G.SLOT_BY_ID[a.kind].name}${nMM > 1 ? ` ${nMM} 口` : ''}（${a.free ? (a.src || '無料・報酬') : lm !== null ? 'L' + lm : 'P' + cAll}${mmX && mmG ? `→E+${mmG.E * nMM} G+${mmG.G * nMM}` : ''}）${byp ? '・' + bypassDesc(byp) + (bPaid ? `（${bPaid}）` : '') : ''}${ret > 0 ? `・P+${ret} が返る` : ''}`;
    if (ret > 0) p.P += ret;
    afterAction(st, p, desc, !a.free);
    if (a.kind === 'MB') { if (RS(p).massBodyVirtual) { p.gemsets += 1; log(st, p.id, `${p.name}：淘汰(身体)→ 祝福 ${p.gemsets}`); } else addGem(st, p, 'body', RS(p).massBodyGem || 1, '淘汰'); if (RS(p).massBodyL) { p.L += RS(p).massBodyL; p.mbL = (p.mbL || 0) + RS(p).massBodyL; log(st, p.id, `${p.name}：淘汰(身体)→ 生命核+${RS(p).massBodyL}`); } } /* T42（O-76）massBodyGem・T45（O-83）massBodyL＝生命核（mbL は計測用） */ // massBodyVirtual：C2 の手当て(a)
    if (a.kind === 'MS') { gainRes(p, 'coop', RS(p).msCoop !== undefined ? RS(p).msCoop : (st.ext === 'x1' ? 3 : 2)); if (RS(p).msGem) addGem(st, p, 'social', 1, '淘汰(社会)'); }
    p.pInv = (p.pInv || 0) + 1; if (a.kind === 'MB') p.pInvBody = (p.pInvBody || 0) + 1;
    if (a.kind === 'MM') { p.E += mmG.E * nMM; p.G += mmG.G * nMM; } // T18：mmGain＝E/G の量（既定 E30+G30）／O-34：mmLv・口数
    if (a.kind === 'MI') {
      const ids = (a.traits || []).slice(0, RS(p).miCount || 2); const mx = RS(p).miMaxCost || 4;
      ids.forEach(t => { if (!traitPool(st).includes(t) || baseTraitCost(st, t) > mx) throw new Error(RS(p).basicMax ? '基本形質（強の値段が G' + mx + ' 以下）のみ' : `G${mx}以下の形質のみ`); });
      if (ids.length === 2 && ids[0] === ids[1]) throw new Error('異なる2種');
      const wk = Array.isArray(a.weak) ? a.weak : []; ids.forEach(t => giveTrait(st, p, t, false, '淘汰(知性)', { weak: wk.includes(t) })); // O-72（2026-11-20 ユーザー）：traitChoice の数値セットでは形質ごとに強／弱を選べる
    }
    if (RS(p).diPay && organ(p, 'Di3')) p.pending.push({ type: 'cvIncome', n: RS(p).diPay.Di3, src: '消化核' }); oracleHit(st, p, 'OCU'); // T51（O-99）神託 // T49（O-91）消化核：淘汰のたび好きな資源+9（2 人目・無料・淘汰の恩寵の 2 回も）
    return !a.free;
  };

  // 形質購入枠の確保（拡張x1：slot='TRT2'＝割増枠＝ラウンド数ぶんのEを追加で支払う／bypassL・bypassCoop＝使用済み枠の突破）
  function claimTraitSlot(st, p, a) {
    if (RS(p).traitShared) { if (a.slot === 'TRT2') throw new Error('この数値セットでは形質獲得は共用（割増枠なし）です'); return ''; } // T4：形質購入は排他なし
    const slot = a.slot === 'TRT2' ? 'TRT2' : 'TRT';
    if (slot === 'TRT2' && st.ext !== 'x1') throw new Error('割増枠は拡張ルールでのみ使えます');
    const extra = slot === 'TRT2' ? st.round : 0;
    if (p.E < extra) throw new Error(`割増枠はラウンド数ぶんのE（E${extra}）が必要です`);
    const cl = claimSlot(st, p, slot, { useL: a.bypassL, useCoop: a.bypassCoop });
    p.E -= extra;
    return (extra ? `・割増枠E${extra}` : '') + (cl.bypass ? '・' + bypassDesc(cl.bypass) : '');
  }
  // 形質購入： {trait, useL, res, track, viaDG, viaReward, slot, bypassL, bypassCoop}
  ACTIONS.trait = (st, p, a) => {
    if (!traitPool(st).includes(a.trait)) throw new Error('この数値セットの形質プールにありません');
    let disc = 0, tok = true, how = '';
    if (a.viaDG) { disc = a.viaDG; tok = false; }
    else if (a.viaReward) { disc = a.viaReward; tok = false; }
    else { how = claimTraitSlot(st, p, a); useToken(p, false); }
    const c = traitCost(st, p, a.trait, disc, a.weak);
    const r = payG(p, c.G, a.useL);
    if (p.nextTraitFree) p.nextTraitFree = false; else if (p.nextTraitDisc) p.nextTraitDisc = 0; // T10 知性 Lv3★ の「次の形質」を消費
    const tr1 = organ(p, 'Tr1'); if (tr1 && !tr1.strong && p.uses.tr1 < 3) p.uses.tr1 += 1;
    const fd = p.round.firstDone; afterAction(st, p, `形質獲得 ${a.trait}（G${r.G}${r.L ? '+L' + r.L : ''}${a.viaDG ? '・遺伝記憶' : a.viaReward ? '・報酬' : ''}${how}）`, tok); if (a.viaDG) p.round.firstDone = fd; // v3.63：遺伝記憶の手番前購入は脈動系（Rh2／Rh3）の「初手」に数えない
    giveTrait(st, p, a.trait, false, '獲得', { res: a.res, track: a.track, weak: !!a.weak, jsPay: a.jsPay, jsPros: a.jsPros, molt: a.molt });
    return tok;
  };

  // 形質アップグレード： {from, to, useL, res, track}
  ACTIONS.upgrade = (st, p, a) => {
    if (RS(st).noUpgrade) throw new Error('この数値セットでは形質強化はありません');
    const from = trait(p, a.from); if (!from) throw new Error('手放す形質を持っていません');
    const defF = G.TRAITS[a.from], defT = G.TRAITS[a.to];
    if (trait(p, a.to)) throw new Error('取得済みの形質へは強化できません');
    const toStrong = st.shared.traitFirst[a.to] === undefined || st.shared.traitFirst[a.to] === p.id || p.alwaysStrong;
    const dispTo = defT.cost[toStrong ? 0 : 1], dispFrom = defF.cost[from.strong ? 0 : 1];
    if (dispTo <= dispFrom) throw new Error('コストの高い形質へのみ');
    let c = dispTo - dispFrom + 1;
    const tr2 = organ(p, 'Tr2'); if (tr2) c -= tr2.strong ? 2 : 1;
    const tr3 = organ(p, 'Tr3'); if (tr3) c -= tr3.strong ? 3 : 2;
    c = Math.max(1, c);
    const how = claimTraitSlot(st, p, a); useToken(p, false);
    removeTrait(st, p, a.from);
    const r = payG(p, c, a.useL);
    afterAction(st, p, `形質強化 ${a.from}→${a.to}（G${r.G}${r.L ? '+L' + r.L : ''}${how}）`, true);
    // 枚数不変なので係数判定を避ける：一時的に枚数を保つ
    const n0 = p.traits.length;
    giveTraitNoCount(st, p, a.to, '強化', { res: a.res, track: a.track });
    return true;
  };
  function giveTraitNoCount(st, p, tid, how, opt) {
    // giveTrait と同じだが 4/8 枚目判定をしない（アップグレードは枚数不変）
    const save = p.traits.length; giveTrait(st, p, tid, false, how, opt);
  }

  // 宝石セット： {useL}
  ACTIONS.gemset = (st, p, a) => {
    if (RS(p).altar) throw new Error('この数値セットの献上は祭壇の払い口です');
    const bk = a.bulk && RS(p).tributeBulk; if (a.bulk && !bk) throw new Error('この数値セットにまとめ献上はありません'); // 試作 tributeBulk（第48部）：{mult, vg}＝コスト×mult で祝福 vg
    const c = bk ? Math.ceil(gemsetPrice(p) * bk.mult) : gemsetPrice(p); const cl = RS(p).gemsetShared ? { bypass: null } : claimSlot(st, p, 'GEM', { useL: a.bypassL }); tribOnce(st, p, 'G', '遺伝子'); useToken(p, false);
    if (RS(p).noLTribute && a.useL > 0) throw new Error('献上（遺伝子）は生命核で払えません'); // T21（2026-11-11 ユーザー指示）
    const r = payG(p, c, a.useL); const outG = bk ? (p.gemsets += bk.vg, `→ 祝福 ${p.gemsets}`) : tribOut(st, p, 'G', 'intel', '遺伝子'); if (bk) log(st, p.id, `${p.name}：まとめ献上（遺伝子）→ 祝福+${bk.vg}`); // 試作 tributeVg（第47部）：献上1回の祝福数（数値＝全品目／{G,L,coop,E,P}＝品目別）
    afterAction(st, p, `献上（遺伝子G${r.G}${r.L ? '+L' + r.L : ''}${cl.bypass ? '・' + bypassDesc(cl.bypass) : ''}）${outG}`, true);
    return true;
  };

  // 環境スキャン： {target:{pid, track}, useL, bonus}
  ACTIONS.scan = (st, p, a) => {
    if (RS(p).noScan) throw new Error('この数値セットに探索はありません'); // T32（O-47）
    const cands = scanCandidates(st, p); if (!cands.length) throw new Error('参照できる他プレイヤーがいません（全員Lv1）');
    const t = cands.find(c => c.pid === a.target.pid && c.track === a.target.track); if (!t) throw new Error('その対象は最高Lvではありません');
    let e = Math.max(sc(p, 1), sc(p, 5) - p.scanDisc - cxDisc(p, 'E')); e = applyRh2(p, e); // T13 促進の割引
    if (!a.bonus) useToken(p, false);
    const r = payE(p, e, a.useL);
    const res = G.TRACK_INFO[t.track].res; let n = t.lv * sc(p, 2); if (res === 'coop' && RS(p).scanCoop !== undefined) n = RS(p).scanCoop; // T4：協調は白ゲートの収集物なので参照では+1のみ
    gainRes(p, res, n);
    afterAction(st, p, `探索（E${r.E}${r.L ? '+L' + r.L : ''}）→ ${P(st, t.pid).name}の${G.TRACK_INFO[t.track].name}Lv${t.lv}参照：${res}+${n}`, !a.bonus);
    return !a.bonus;
  };
  function scanCandidates(st, p) {
    let max = 1; const out = [];
    st.players.forEach(q => { if (q.id === p.id) return; G.TRACKS.forEach(t => { if (q.lv[t] > max) max = q.lv[t]; }); });
    if (max <= 1) return [];
    st.players.forEach(q => { if (q.id === p.id) return; G.TRACKS.forEach(t => { if (q.lv[t] === max) out.push({ pid: q.id, track: t, lv: max }); }); });
    return out;
  }

  // 適応進化： {track}
  ACTIONS.adapt = (st, p, a) => {
    if (RS(p).noAdapt) throw new Error('この数値セットに適応進化はありません');
    if (p.L <= 0) throw new Error('生命核がありません');
    const base = RS(p).lv0 ? 0 : 1; const lows = G.TRACKS.filter(t => p.lv[t] === base); if (!lows.length) throw new Error(`Lv${base}のトラックがありません`);
    if (!lows.includes(a.track)) throw new Error('Lv1のトラックを選んでください');
    useToken(p, true); p.L -= 1; investL(p, null);
    afterAction(st, p, `適応進化（L1）`, true);
    advanceTrack(st, p, a.track, '適応進化');
    return true;
  };

  // 資源変換： {kind:'EG'|'GE'|'PE'|'PG', n, bonus}
  ACTIONS.convert = (st, p, a) => {
    if (RS(p).noConvert) throw new Error('この数値セットに資源変換はありません');
    const n = Math.max(1, a.n | 0);
    const tbl0 = { EG: ['E', 2, 'G', 1], GE: ['G', 2, 'E', 1], PE: ['P', 8, 'E', 3], PG: ['P', 8, 'G', 2] }[a.kind]; const tbl = tbl0 && [tbl0[0], sc(p, tbl0[1]), tbl0[2], sc(p, tbl0[3])];
    if (!tbl) throw new Error('変換種別が不正');
    let need = tbl[1] * n;
    if (a.kind === 'EG') { const ca3 = organ(p, 'Ca3'); if (ca3) need = Math.max(sc(p, n), need - sc(p, ca3.strong ? 2 : 1)); }
    if (p[tbl[0]] < need) throw new Error(`${tbl[0]}が足りません`);
    if (!a.bonus) useToken(p, false);
    p[tbl[0]] -= need; p[tbl[2]] += tbl[3] * n;
    afterAction(st, p, `資源変換 ${tbl[0]}${need}→${tbl[2]}${tbl[3] * n}`, !a.bonus);
    return !a.bonus;
  };

  // 予備動員： {res:'E'|'G', bonus}
  // T10（第59部）：パス（置ける場所が無いときの逃げ道・何も得ない）／復元／増幅
  ACTIONS.gather = (st, p, a) => { // 2026-11-05 v3.65 採集：E／G／P／協調 のどれか 1 つを少し得る（パスの置き換え・手番 1 つ）
    const GT = RS(p).gather; if (!GT) throw new Error('この数値セットに採集はありません');
    const res = ['E', 'G', 'P', 'coop'].includes(a.res) ? a.res : 'E'; const n = GT[res] || 0; if (n <= 0) throw new Error('その資源は採集できません');
    const cp = res === 'coop' ? (GT.coopCostP || 0) : 0; if (cp && p.P < cp) throw new Error(`個体数が足りません（協調の採集は P${cp}）`); // coopCostP＝協調を選ぶときに払う P（無料だと AI が 14 回/戦 使う＝第65部）
    useToken(p, false); if (cp) p.P -= cp; gainRes(p, res, n); afterAction(st, p, `採集 ${res === 'coop' ? '協調' : res}+${n}${cp ? `（P${cp}）` : ''}`, true); return true;
  };
  ACTIONS.pass = (st, p, a) => { if (!RS(p).noReserve) throw new Error('この数値セットにパスはありません（予備動員を使ってください）'); useToken(p, false); afterAction(st, p, 'パス', true); return true; };
  ACTIONS.restore = (st, p, a) => {
    const RT = RS(p).restore; if (!RT) throw new Error('この数値セットに復元はありません');
    if (p.uses.restore >= 1) throw new Error('復元は1人1回です');
    const tid = a.trait; if (!traitPool(st).includes(tid)) throw new Error('この数値セットの形質プールにありません');
    if (trait(p, tid)) throw new Error('同じ形質は1枚まで');
    if (st.shared.traitFirst[tid] === undefined || st.shared.traitFirst[tid] === p.id) throw new Error('復元できるのは他の人が強で取った形質だけです');
    const t = G.TRAITS[tid]; const tw = (RS(p).traitCosts || {})[tid] || t.cost; const weakNow = traitCost(st, p, tid, 0, true).G; const cG = weakNow + Math.max(0, tw[0] - tw[1]); // 弱の現在値＋強と弱の差額＝割引込みの強の値段
    const cE = restoreE(p); if (p.E < cE) throw new Error(`エネルギーが足りません（必要E${cE}）`); // T13 促進の割引込み
    useToken(p, false); const r = payG(p, cG, a.useL); p.E -= cE; p.uses.restore += 1;
    afterAction(st, p, `復元 ${tid}（G${r.G}${r.L ? '+L' + r.L : ''}+E${cE}）`, true);
    giveTrait(st, p, tid, true, '復元', { res: a.res, track: a.track });
    return true;
  };
  ACTIONS.amplify = (st, p, a) => {
    const AM = RS(p).amplify; if (!AM) throw new Error('この数値セットに増幅はありません');
    if (p.uses.amplify >= 1) throw new Error('増幅は1人1回です');
    const o = p.organs.find(x => x.id === a.organ);
    if (!ampOk(p, a.organ, !!o)) throw new Error(`増幅できるのは${ampTargetText(p)}の器官です`);
    const cE = ampE(p); if (p.E < cE) throw new Error(`エネルギーが足りません（必要E${cE}）`); // T13 促進の割引込み
    if (o) { if (o.amp) throw new Error('その器官は増幅済みです'); useToken(p, false); p.E -= cE; o.amp = true; p.uses.amplify += 1; if (o.id === 'Hc2' && !RS(p).hc3Herd) p.herdCoopAdd = (p.herdCoopAdd || 0) + (RS(p).hc2Herd || (o.strong ? 2 : 1)); if (o.id === 'Pu2') p.yieldAdd = (p.yieldAdd || 0) + sc(p, 1); /* v3.70：恒久効果の器官は増幅時に加算 */ afterAction(st, p, `増幅 ${o.id} ${G.ORGANS[o.id].name}（E${cE}）→ 効果2倍`, true); }
    else { // 2026-11-05 v3.65 ユーザー要望：まだ建てていない（今から建造できる）器官も対象に＝予約して、建造したときから 2 倍
      if (!st.shared.organField.includes(a.organ) || !organCost(st, p, a.organ)) throw new Error('その器官はいま形成できません（場にあり、系統の順番が来ているものだけ）');
      useToken(p, false); p.E -= cE; p.ampReserve = a.organ; p.uses.amplify += 1; afterAction(st, p, `増幅 ${a.organ} ${G.ORGANS[a.organ].name}（E${cE}・未形成）→ 形成したときから効果2倍`, true); }
    return true;
  };
  ACTIONS.reserve = (st, p, a) => {
    if (RS(p).noReserve) throw new Error('この数値セットに予備動員はありません（パスを使ってください）');
    if (!a.bonus) useToken(p, false);
    const rE = RS(p).reserveE || 2, rG = RS(p).reserveG || 1; if (a.res === 'G') p.G += rG; else p.E += rE;
    afterAction(st, p, `予備動員（${a.res === 'G' ? 'G+' + rG : 'E+' + rE}）`, !a.bonus);
    return !a.bonus;
  };

  // 個人カード： {card, choice, bonus, shield}  shield＝Wなし実行（社会性の権利・コマを置かず手番も消費しない）
  ACTIONS.card = (st, p, a) => {
    if (!p.cards.includes(a.card)) throw new Error('そのカードを持っていません');
    if (a.shield) { if (p.shields <= 0) throw new Error('自由行動がありません'); if (a.bonus) throw new Error('追加アクション中は自由行動できません'); }
    const c = a.card; const pt = Math.floor(p.P / 20); let desc = '';
    const before = { E: p.E, G: p.G, P: p.P };
    if (c === 'F' || c === 'G') { if (p.P < 5) throw new Error('Pが足りません'); }
    if (c === 'J') { if (a.choice === 'G') { if (p.G < 1) throw new Error('Gが足りません'); } else if (p.E < 2) throw new Error('Eが足りません'); }
    if (c === 'P') { if (p.E < 3) throw new Error('Eが足りません'); }
    if (a.shield) p.shields -= 1; else if (!a.bonus) useToken(p, false);
    switch (c) {
      case 'A': p.E += 3; break; case 'B': p.G += 2; break; case 'C': p.E += 2; p.G += 1; break;
      case 'D': p.E += 2 + Math.min(3, pt); break; case 'E': p.G += 1 + Math.min(3, pt); break;
      case 'F': p.P -= 5; p.E += 3; break; case 'G': p.P -= 5; p.G += 2; break; case 'H': p.P += 5; break;
      case 'I': p.E += 1; p.G += 1; p.P += 2; break;
      case 'J': if (a.choice === 'G') { p.G -= 1; p.P += 5; } else { p.E -= 2; p.P += 6; } break;
      case 'K': p.E += 2 + p.coop; break; case 'L': p.P += 3 + realGems(p) * 2; break;
      case 'M': p.E += 1 + Math.min(5, p.traits.length); break; case 'N': p.G += 1 + p.lv.intel; break;
      case 'O': { const e = p.E; p.E = 0; p.P += e * 2; break; }
      case 'P': p.E -= 3; p.G += 2; break; case 'Q': p.E += 1; p.G += 1; break;
      case 'R': p.P += 3 + pt; break; case 'S': p.G += p.lv.intel <= 2 ? 3 : 1; break;
      case 'T': p.P += p.breed >= 1 ? 10 : 6; break;
    }
    if (RS(p).cardBoost) ['E', 'G', 'P'].forEach(k => { const v = p[k] - before[k]; if (v > 0) p[k] += Math.ceil(v * (RS(p).cardBoost - 1)); }); // 試作 cardBoost：獲得量×倍率（切上）
    const d = ['E', 'G', 'P'].map(k => { const v = p[k] - before[k]; return v ? `${k}${v > 0 ? '+' : ''}${v}` : null; }).filter(Boolean).join(' ');
    afterAction(st, p, `カード${c} ${G.CARDS[c].name}（${d}）${a.shield ? '・自由行動' : ''}`, !a.bonus && !a.shield);
    return !a.bonus && !a.shield;
  };

  // 応力系：器官アクション {organ:'St1'|'St2'|'St3', pe:n(P), pg:n(P), bonus}
  ACTIONS.stAct = (st, p, a) => {
    const o = organ(p, a.organ); if (!o) throw new Error('その器官を持っていません');
    if (a.organ === 'St1') { const cap = G.ST_CAPS.St1[o.strong ? 0 : 1]; const n = Math.min(cap, (a.pe | 0) - ((a.pe | 0) % 2)); if (n < 2) throw new Error('P2以上'); if (p.P < n) throw new Error('Pが足りません'); if (!a.bonus) useToken(p, false); p.P -= n; p.E += n / 2; afterAction(st, p, `放出腺 P${n}→E${n / 2}`, !a.bonus); return !a.bonus; }
    if (a.organ === 'St2') { const cap = G.ST_CAPS.St2[o.strong ? 0 : 1]; const n = Math.min(cap, (a.pg | 0) - ((a.pg | 0) % 3)); if (n < 3) throw new Error('P3以上'); if (p.P < n) throw new Error('Pが足りません'); if (!a.bonus) useToken(p, false); p.P -= n; p.G += n / 3; afterAction(st, p, `爆発腔 P${n}→G${n / 3}`, !a.bonus); return !a.bonus; }
    // St3
    const pe = Math.min(G.ST_CAPS.St3[0], (a.pe | 0) - ((a.pe | 0) % 2)), pg = Math.min(G.ST_CAPS.St3[1], (a.pg | 0) - ((a.pg | 0) % 3));
    if (pe + pg <= 0) throw new Error('変換量を指定してください'); if (p.P < pe + pg) throw new Error('Pが足りません');
    const free = o.strong; if (free && p.st3Used) throw new Error('臨界炉（強）は1ラウンド1回');
    if (!free && !a.bonus) useToken(p, false); if (free) p.st3Used = true;
    p.P -= pe + pg; p.E += pe / 2; p.G += pg / 3;
    afterAction(st, p, `臨界炉 P${pe + pg}→E${pe / 2} G${pg / 3}${free ? '（ワーカー不要）' : ''}`, !free && !a.bonus);
    return !free && !a.bonus;
  };

  // 試作 coopCrystal：共用アクション「群れの結晶」＝協調 N → 祝福+1（排他なし・W）
  ACTIONS.coopCrystal = (st, p, a) => {
    let n = RS(p).coopCrystal; if (!n) throw new Error('この数値セットに群れの結晶はありません'); n = Math.max(1, n - (p.crystalDiscC || 0)); // T7 献身
    if (p.coop < n) throw new Error(`協調が足りません（必要${n}）`);
    tribOnce(st, p, 'coop', '協調'); useToken(p, false); p.coop -= n; const outC = tribOut(st, p, 'coop', 'social', '協調');
    afterAction(st, p, `献上（協調${n}）${outC}`, true); return true;
  };
  // T6 S3：結晶化（生命核）＝身体Lv4で解放。L N個 → 祝福+1（排他なし・W・投入回数には数えない）
  ACTIONS.lCrystal = (st, p, a) => {
    let n = RS(p).lCrystal; if (!n) throw new Error('この数値セットに結晶化（生命核）はありません');
    if (RS(p).crystalLv4Rate && p.lv.body >= 4) n = RS(p).crystalLv4Rate; // 試作 crystalLv4Rate
    n = Math.max(1, n - (p.crystalDiscL || 0)); // T7 献身
    const unlock = RS(p).lCrystalLv || 4; if (p.lv.body < unlock) throw new Error(`献上（生命核）は身体Lv${unlock}で解放されます`); // 試作 lCrystalLv
    if (p.L < n) throw new Error(`生命核が足りません（必要L${n}）`);
    tribOnce(st, p, 'L', '生命核'); useToken(p, false); p.L -= n; if (p.crystalInvest) investL(p, st, n); const ce = RS(p).crystalE || 0; if (ce) p.E += ce;
    if (RS(p).lCrystalReal) { addGem(st, p, 'body', 1, '献上'); afterAction(st, p, `献上（生命核${n}）→ 痕跡+1${ce ? '・E+' + ce : ''}`, true); return true; } // 試作 lCrystalReal：生命核ルート固有の痕跡
    const outL = tribOut(st, p, 'L', 'body', '生命核');
    afterAction(st, p, `献上（生命核${n}）${outL}${ce ? '・E+' + ce : ''}`, true); return true;
  };
  // T23（O-19・第71部 §62）：祭壇＝払い口 5 つ（E／G／P／協調／生命核）。各払い口は 1 ゲーム 1 回・1 手番。報酬は払い口によらず「その人の何個目の献上か」で祝福（altar.vg）。割引・代用なし（献身の生命核 −1 だけ今と同じ形で掛ける）
  const ALTAR_KEYS = ['E', 'G', 'P', 'coop', 'L']; const ALTAR_JP = { E: 'E', G: 'G', P: 'P', coop: '協調', L: '生命核' };
  const altarAdj = (a, b) => { const i = ALTAR_KEYS.indexOf(a), j = ALTAR_KEYS.indexOf(b); return i >= 0 && j >= 0 && Math.abs(i - j) === 1; }; // T35（O-63）：並びで隣り合う 2 つ（一列・輪ではない）
  function altarCount(p) { return ALTAR_KEYS.filter(k => p.tribGame && p.tribGame[k]).length; }
  function altarHalfCost(p, k) { if (!ALTAR_KEYS.includes(k) || (p.tribGame && p.tribGame[k])) return null; const c = altarCost(p, k); if (c === null) return null; if (k === 'L' && p.lv.body < (RS(p).lCrystalLv || 4)) return null; if (RS(p).payOrder) return Math.max(RS(p).noFloor ? 0 : 1, altarDisc(p, k, Math.ceil(RS(p).altar.cost[k] / 2))); /* T62（O-168）：定価の半額（倍率は 1 つ＝供物の半額は重ねない）→ 共生・献身の値引き → 下限 1 */ return Math.max(1, Math.ceil(c / 2)); } // T32（O-47）祭壇の恩寵の額（未払い・解放済みの払い口だけ）
  const btR = (R) => R.breedTrib || { num: 1, den: 2 }; // T37（O-65）：繁殖の恩寵の割合（T35 以前は半額・片方だけ）
  const breedTribCost = (R, k, i) => { const b = btR(R); if (k === 'L') return R.breedL ? Math.ceil(R.breedL * b.num / b.den) : null; return Math.ceil(R.breed[i | 0] * b.num / b.den); }; // 段 i の P・生命核の額
  const breedTribJp = (R) => { const b = btR(R); return b.num === 1 && b.den === 2 ? '半額' : `${b.normal ? '額' : '定価'}の ${b.num}/${b.den}`; };
  const breedTribMax = (p) => btR(RS(p)).normal ? breedMaxN(p) : 1; // T38（O-67）：P の段・生命核の段それぞれの上限＝通常の繁殖と同じ（増殖暴走の強で 2）。T37 は 1
  function breedTribP(p, n) { const R = RS(p), b = btR(R); if (!b.normal) return n * breedTribCost(R, 'P', p.breed); let c = 0; const b0 = p.breed; for (let i = 0; i < n; i++) { c += R.payOrder ? Math.max(R.noFloor ? 0 : sc(p, 10), Math.ceil(R.breed[p.breed] * b.num / b.den) - breedSub(p)) : Math.ceil(breedCost(p) * b.num / b.den); p.breed += 1; } p.breed = b0; return c; } // T62（O-168）：段ごとに 定価の 2/3（切り上げ）→ 増殖暴走の値引き → 下限 P30
  function breedSub(p) { const R = RS(p), mb = trait(p, 'MB'); if (!mb) return 0; if (!mb.strong) return R.mbBreedDiscWeak !== undefined ? R.mbBreedDiscWeak : 0; return R.mbMode !== 'multi' && R.mbBreedDisc !== undefined ? sc(p, R.mbBreedDisc) : 0; } // 増殖暴走の繁殖の値引き（引く分だけ。強の半額の作りは T62 に無い） // T38：段ごとに「その人の払う額（増殖暴走の弱の割引込み）」の 2/3（切り上げ）
  function breedHalfCost(p, pay) { const R = RS(p); if (breedLeft(p) <= 0) return null; if (pay !== 'L' && btR(R).normal) return breedTribP(p, 1); return breedTribCost(R, pay === 'L' ? 'L' : 'P', p.breed); } // T32（O-47）繁殖の恩寵の額（定価の半額・切り上げ）
  function altarCost(p, k) { const A = RS(p).altar; if (!A || A.cost[k] === undefined) return null; let c = A.cost[k]; { const no = trait(p, 'NO'); if (no && RS(p).noAltarHalf && (k === 'P' || (no.strong && (k === 'E' || k === 'G')))) c = Math.ceil(c / 2); } /* T49（O-91）供物：強＝E・G・P の口・弱＝P の口を半額（祭壇の恩寵の半額と重なる） */ return altarDisc(p, k, c); }
  function toLinCost(p, lin) { let [e, g] = ((RS(p).organCostBy || {})[lin] || RS(p).organCost || G.ORGAN_COST)[0]; if (RS(p).payOrder) { const nd = trait(p, 'ND'); if (nd && RS(p).ndDisc) e = Math.max(0, e - RS(p).ndDisc[nd.strong ? 0 : 1]); } return [e, g]; } // 器官の恩寵（系統）の払う 1 枚ぶん。T62（O-168）：分化を効かせる
  function altarDisc(p, k, c) { const f = RS(p).noFloor ? 0 : 1; if (k === 'L') return Math.max(f, c - (p.crystalDiscL || 0)); if (k === 'coop') return coopCost(p, Math.max(f, c - (p.crystalDiscC || 0)), 'altar'); return c; } // 祭壇の口の値引き（献身・共生）・下限 1 // T51（O-99）共生（強）
  function altarNextVg(p) { const A = RS(p).altar; if (!A) return 0; const n = altarCount(p); return n < A.vg.length ? A.vg[n] : 0; }
  ACTIONS.altar = (st, p, a) => {
    const A = RS(p).altar; if (!A) throw new Error('この数値セットに祭壇の払い口はありません');
    const D = RS(p).altarDouble; const ks = [a.res].concat(a.res2 ? [a.res2] : []); // O-43 計測のみ altarDouble：1 手で払い口を 2 つまで（extraL＝2 個目に生命核／perRound＝祭壇の手は 1 人 1 R に 1 回）
    if (ks.length > 1 && !D) throw new Error('この数値セットでは祭壇は 1 手に 1 個です');
    if (ks.length > 1 && ks[0] === ks[1]) throw new Error('別々の払い口を選んでください');
    if (D && D.perRound && p.round.altarDone) throw new Error('祭壇の手は 1 ラウンドに 1 回です');
    const rL = D && D.repeatL && (p.round.altarN || 0) > 0 ? D.repeatL : 0; // T31（O-44）repeatL：同じ R の自分の 2 回目以降の祭壇の手は、手ごとに生命核を足す（投入に数える）
    const need = {}; ks.forEach(k => {
      if (!ALTAR_KEYS.includes(k) || A.cost[k] === undefined) throw new Error('払い口を選んでください');
      if (p.tribGame && p.tribGame[k]) throw new Error(`祭壇（${ALTAR_JP[k]}）は使用済みです（各払い口は 1 ゲームに 1 回）`);
      if (k === 'L') { const unlock = RS(p).lCrystalLv || 4; if (p.lv.body < unlock) throw new Error(`祭壇（生命核）は身体Lv${unlock}で解放されます`); }
      need[k] = (need[k] || 0) + altarCost(p, k); });
    if (ks.length > 1 && D.adjacent && !altarAdj(ks[0], ks[1])) throw new Error('1 手で払える 2 つは隣り合う払い口だけです（並び：E・G・P・協調・生命核）'); // T35（O-63）
    const xL = (ks.length > 1 && D && D.extraL ? D.extraL : 0) + rL; if (xL) need.L = (need.L || 0) + xL;
    Object.keys(need).forEach(k => { if (p[k] < need[k]) throw new Error(`${ALTAR_JP[k]}が足りません（必要${need[k]}）`); });
    useToken(p, false); p.tribGame = p.tribGame || {}; const parts = [];
    ks.forEach(k => { const c = altarCost(p, k); p.tribGame[k] = true; p[k] -= c; if (k === 'L' && (p.crystalInvest || RS(p).altarLInvest)) investL(p, st, c); // 献身（強）：払った生命核を身体の素材に（今と同じ）
      const nth = altarCount(p), vg = A.vg[nth - 1] || 0; p.gemsets += vg; parts.push(`祭壇（${ALTAR_JP[k]}）祝福+${vg}（${nth} 個目）`); });
    altarHit(st, p, ks.length); // T51（O-99）巡礼・神託
    if (xL) { p.L -= xL; investL(p, st, xL); } if (D && D.perRound) p.round.altarDone = true; if (D) p.round.altarN = (p.round.altarN || 0) + 1;
    afterAction(st, p, parts.join('＋') + (rL ? `・このラウンド ${p.round.altarN} 回目で生命核${xL}` : xL ? `・2 個目に生命核${xL}` : ''), true); return true; // O-40：T23 以降のログは「祭壇（E）祝福+2（1 個目）」
  };
  // T24（O-20・第71部 §65）：試練＝いまの R の試練に、その R の額を払う（1 人 1 回・排他なし・解放条件なし・後払いなし）。報酬は R で決まる痕跡（trial.gem）。割引・代用・献身なし。払った生命核・P は投入に数えない
  function trialKey(st, r) { return RS(st).trial && st.shared.trials ? st.shared.trials[(r || st.round) - 1] || null : null; }
  function trialCost(st, r) { const k = trialKey(st, r); return k ? RS(st).trial.cost[k][(r || st.round) - 1] : null; }
  function trialGem(st, r) { const T = RS(st).trial; return T ? T.gem[(r || st.round) - 1] || 0 : 0; }
  function trialDone(st, p, r) { const b = st.shared.trialBy && st.shared.trialBy[r || st.round]; return !!(b && b.includes(p.id)); }
  function trialCount(st, p) { return Object.values(st.shared.trialBy || {}).filter(b => b.includes(p.id)).length; }
  ACTIONS.trial = (st, p, a) => {
    if (!RS(p).trial) throw new Error('この数値セットに試練はありません'); const k = trialKey(st); if (!k) throw new Error('このラウンドに試練はありません');
    if (trialDone(st, p)) throw new Error(`試練（${ALTAR_JP[k]}）は打ち済みです（1 人 1 回）`);
    const c = trialCost(st); if (p[k] < c) throw new Error(`${ALTAR_JP[k]}が足りません（必要${c}）`);
    useToken(p, false); st.shared.trialBy[st.round] = (st.shared.trialBy[st.round] || []).concat(p.id); p[k] -= c; const n = trialGem(st); addGem(st, p, 'body', n, `試練（${ALTAR_JP[k]}）`); p.trialGem = (p.trialGem || 0) + n; /* bot の評価用 */
    afterAction(st, p, `試練（${ALTAR_JP[k]}）痕跡+${n}`, true); return true;
  };
  // T25（O-23・第71部 §71〜§75）：星海＝進化で進める 5 本目のトラック（0〜5 段）。段のコスト＝着く段の条件カードの額（2 種とも払う）。割引・代用・献身なし。払った生命核・P は投入に数えない
  //   報酬＝着いた段の痕跡（star.gem）。3・5 段目に最初に着いた人（先駆）は「痕跡 gem+1」か「痕跡 first[段].pros・繁栄度 +1」を選ぶ（a.pros＝繁栄度を選ぶ段の配列）。繁栄度の上限は今のまま
  const STAR_MAX = 5;
  function starLvText(st, lv) { return RS(st).star && RS(st).star.lv1 ? 'Lv' + (lv + 1) : lv + ' 段目'; } // T26（O-26）：内部の段 0〜5 を Lv1〜Lv6 で表示
  function starTop(st, lv) { return lv === STAR_MAX && !!(RS(st).star && RS(st).star.top); } // T26：最上段＝4 本の Lv6 と同じ扱い
  function starOn(st) { return !!(RS(st).star && st.shared.starCards); }
  function starCardName(st, k) { return Object.keys(RS(st).star.cards[k]).map(r => ALTAR_JP[r]).join('＋'); }
  function starCost(st, lv, p) { const S = RS(st).star; const k = st.shared.starCards[lv - 1]; const c = S.cards[k]; const o = {}; Object.keys(c).forEach(r => { o[r] = c[r][lv - 1]; }); if (p && o.coop) o.coop = coopCost(p, o.coop, 'star'); return o; } // T51（O-99）p＝払う人（共生の強で協調 −1） // {E:10, G:5}
  function starCostText(c) { return Object.keys(c).map(r => (r === 'coop' ? '協調' : r === 'L' ? '生命核' : r) + c[r]).join('＋'); }
  function starGem(st, lv) { return RS(st).star.gem[lv - 1] || 0; }
  function starTopGems(R) { return (R.star && R.star.top && R.star.top.gems) || R.lv6Gems || { first: 1, later: 1 }; } // 星海 Lv6 の即時の痕跡（先駆／追随）。O-223（T69）star.top.gems があればそれ・なければ 4 本の Lv6 と同じ
  function starFirstDef(st, lv) { return (RS(st).star.first || {})[lv] || null; }
  function starFirstGem(st, lv) { const F = starFirstDef(st, lv); return starGem(st, lv) + (F && F.add !== undefined ? F.add : 1); } // T29（O-30 ②）：先駆の痕跡（add＝上乗せ・既定 +1）
  function starIsFirst(st, lv) { return !!starFirstDef(st, lv) && st.shared.starFirst[lv] === undefined; }
  function prosRoom(p) { const c2 = RS(p).coef2; return c2 ? (c2.breedMax || 4) - (p.breedUps || 0) : 0; } // 繁栄度をあと何上げられるか（上限 ×7）
  function starFollowOk(st, lv) { const fp = (RS(st).star || {}).followPros; return fp !== undefined && starGem(st, lv) - fp >= 0; } // T67（O-209・§158 の 11. B）：先駆でなくても、その段の痕跡のうち followPros を繁栄度+1 に替えられる
  function starProsOk(st, p, lv) { const F = starFirstDef(st, lv); return !!F && F.pros !== undefined && (starIsFirst(st, lv) || starFollowOk(st, lv)) && prosRoom(p) > 0; }
  function starProsN(st, lv) { return starIsFirst(st, lv) ? starFirstDef(st, lv).pros : starGem(st, lv) - RS(st).star.followPros; } // 繁栄度を選んだときの痕跡（先駆／追随）
  function starGemN(st, lv) { return starIsFirst(st, lv) ? starFirstGem(st, lv) : starGem(st, lv); } // 選ばないときの痕跡
  function starPlan(st, p, from, n) { const out = []; for (let lv = from + 1; lv <= from + n; lv++) { if (lv > STAR_MAX) return null; out.push({ lv, c: starCost(st, lv, p) }); } return out; } // n 段ぶんの各段の額
  function starCheckPros(st, p, lvs, pros) { // 繁栄度を選ぶ段の検証（先駆の段で・上限に余地があるとき）
    const ps = (pros || []).map(Number); let room = prosRoom(p);
    ps.forEach(lv => { if (!lvs.includes(lv)) throw new Error(`${G.STAR_NAME}：${starLvText(st, lv)}には着きません`); const F = starFirstDef(st, lv); if (!F || F.pros === undefined || !(starIsFirst(st, lv) || starFollowOk(st, lv))) throw new Error(`${G.STAR_NAME}：${starLvText(st, lv)}の先駆ではないので繁栄度は選べません`); if (room <= 0) throw new Error('繁栄度は上限です'); room -= 1; });
    return ps;
  }
  function starPay(p, c, eDisc) { // c＝1 段の額。eDisc＝E の部分から引く額（跳躍）。足りなければ例外
    const need = Object.assign({}, c); let used = 0; if (need.E && eDisc) { used = Math.min(eDisc, need.E); need.E -= used; }
    Object.keys(need).forEach(r => { if (p[r] < need[r]) throw new Error(`${ALTAR_JP[r]}が足りません（必要${need[r]}・所持${p[r]}）`); });
    Object.keys(need).forEach(r => { p[r] -= need[r]; }); if (need.L && RS(p).starLInvest) investL(p, null, need.L); /* T28（O-29）：星海で払った生命核を投入に数える */ return { txt: starCostText(need), used };
  }
  function starStep(st, p, pros, why, opt) { // 1 段進めて報酬（支払いは済み）。opt.noFirst＝先駆を取らない（星渡り：先駆は次に進化か跳躍で着いた人に残る）
    const lv = (p.star | 0) + 1; p.star = lv; const LT = starLvText(st, lv);
    { const pr1 = organ(p, 'Pr1'), PR = RS(p).propel; if (pr1 && PR && PR.pr1E) { p.E += PR.pr1E; log(st, p.id, `${p.name}：遊泳膜で E+${PR.pr1E}（${G.STAR_NAME} ${LT}）`); } else if (pr1 && PR && PR.pr1Any) p.pending.push({ type: 'cvIncome', n: PR.pr1Any, src: '遊泳膜' }); } /* T42（O-76）pr1Any：段ごとに好きな資源（E・G・P） */ // T27（O-27）：上げ方を問わず 1 段ごと（額を払った後）
    if (starTop(st, lv)) { // T26（O-26）：最上段＝Lv6。先着 痕跡 lv6Gems.first＋祝福 1／後着 lv6Gems.later（4 本と同じ出どころ）
      const first = st.shared.starFirst[lv] === undefined; if (first) st.shared.starFirst[lv] = p.id; const LG = starTopGems(RS(p)); const n = first ? LG.first : LG.later;
      addGem(st, p, 'body', n, `${G.STAR_NAME} ${LT}${first ? '・先駆' : ''}`); p.starGem = (p.starGem || 0) + n;
      if (first) { p.gemsets += 1; log(st, p.id, `${p.name}：祝福+1（${G.STAR_NAME} ${LT} 先駆の報酬）→ 祝福 ${p.gemsets}`); }
      log(st, p.id, `${p.name}：${G.STAR_NAME} ${LT}（${why}）`); apexBless(st, p, `${G.STAR_NAME} ${LT}`); oracleHit(st, p, 'OST'); return; }
    let n = starGem(st, lv); let first = false, tookPros = false;
    if (!(opt && opt.noFirst) && starIsFirst(st, lv)) { /* T27 の星渡は noFirst を付けない（先駆になる） */ first = true; const F = starFirstDef(st, lv); if (pros.includes(lv) && F.pros !== undefined && prosRoom(p) > 0) { n = F.pros; tookPros = true; } else n = starFirstGem(st, lv); st.shared.starFirst[lv] = p.id; }
    else if (pros.includes(lv) && starFollowOk(st, lv) && (starFirstDef(st, lv) || {}).pros !== undefined && prosRoom(p) > 0) { n = starGem(st, lv) - RS(st).star.followPros; tookPros = true; } // T67（O-209）追随：痕跡 followPros を繁栄度+1 に
    if (n) addGem(st, p, 'body', n, `${G.STAR_NAME} ${LT}${first ? '・先駆' : ''}`); p.starGem = (p.starGem || 0) + n; // starGem：bot の評価用
    if (tookPros) { p.breedUps = (p.breedUps || 0) + 1; p.upgrades += 1; p.starPros = (p.starPros || 0) + 1; log(st, p.id, `${p.name}：${G.STAR_NAME} ${LT}・${first ? '先駆' : '追随'} → 繁栄度 ×${coefB(p)}`); sporeHit(p, `${G.STAR_NAME}の${first ? '先駆' : '追随'}`); if (RS(p).obrStar) oracleHit(st, p, 'OBR'); } // O-194（T65〜）：神託：繁殖も胞子と同じく星海の先駆の繁栄度を数える
    log(st, p.id, `${p.name}：${G.STAR_NAME} ${LT}（${why}）`);
    if (RS(p).star.lv1) lvHit(st, p, lv + 1, G.STAR_NAME); oracleHit(st, p, 'OST'); // T51（O-99）：多能・開花（内部の段＋1＝表示の Lv）・神託
    boonHit(st, p, 'star', RS(p).star.lv1 ? lv + 1 : lv); // O-190 開拓の報酬（表示の Lv）
  }
  function starJumpLv(st, p) { const lv = (p.star | 0) + 1; return lv > STAR_MAX || starTop(st, lv) ? null : lv; } // T27：星渡で着ける Lv（Lv6 には入れない）
  function starJumpCost(st, p, res) { const lv = starJumpLv(st, p); if (!lv) return null; const mul = (RS(st).star && RS(st).star.jumpMul) || 1.5; if (RS(p).payOrder) { const c0 = starCost(st, lv); if (c0[res] === undefined) return null; const n = Math.ceil(c0[res] * mul); return res === 'coop' ? coopCost(p, n, 'star') : n; } /* T62（O-168）：倍率 → 共生の −1 */ const c = starCost(st, lv, p); return c[res] === undefined ? null : Math.ceil(c[res] * mul); } // T55（O-147）jumpMul 1＝定価
  function starJumpOpts(st, p) { const lv = starJumpLv(st, p); if (!lv) return []; return Object.keys(starCost(st, lv, p)).map(r => ({ res: r, n: starJumpCost(st, p, r) })).filter(o => p[o.res] >= o.n); } // 払える選択肢
  function starJumpDo(st, p, strong, res, pros, nm) { // res＝払う 1 種（'skip'／null＝進まない）。nm＝遊泳核（T42・O-76：星渡と同じ払い方・痕跡なし）
    const NM = nm || G.STAR_JUMP_NAME;
    if (!res || res === 'skip') { log(st, p.id, `${p.name}：${NM}で${G.STAR_NAME}を進めるのを見送り`); return; }
    const lv = starJumpLv(st, p); if (!lv) throw new Error(`${NM}では ${starLvText(st, STAR_MAX)} に入れません`);
    const n = starJumpCost(st, p, res); if (n === null) throw new Error(`${starLvText(st, lv)} の${G.STAR_CARD_NAME}に ${ALTAR_JP[res]} はありません`); if (p[res] < n) throw new Error(`${ALTAR_JP[res]}が足りません（必要${n}・所持${p[res]}）`);
    const ps = starCheckPros(st, p, [lv], pros); p[res] -= n; if (res === 'L' && RS(p).starLInvest) investL(p, st, n); /* T28（O-29） */
    log(st, p.id, `${p.name}：${NM}で${G.STAR_NAME}を進める（${ALTAR_JP[res]}${n}${(RS(p).star && RS(p).star.jumpMul) === 1 ? '・定価' : '＝1.5 倍'}）`); starStep(st, p, ps, NM);
    if (strong) { addGem(st, p, 'body', 1, `${G.STAR_JUMP_NAME}（強）`); p.starGem = (p.starGem || 0) + 1; }
  }
  function starTrack(st, p, a, free) { // ACTIONS.track の track:'star'（steps 1／2／3）。free＝遊泳核（手番なし・1 段か二段）
    if (!starOn(st)) throw new Error(`この数値セットに${G.STAR_NAME}はありません`); if (a.bonus && !free) throw new Error(`追加アクションでは${G.STAR_NAME}を進められません`); if (free && ![1, 2].includes(a.steps || 1)) throw new Error(`${a.src || '遊泳核'}の進化は 1 段か二段進化です`);
    const n = a.steps || 1; if (![1, 2, 3].includes(n)) throw new Error('段数が不正です'); if (n === 2 && !RS(p).doubleStep) throw new Error('この数値セットに二段進化はありません'); if (n === 3 && !can3(p)) throw new Error(dvPerm(p) ? '三段進化は突然変異の強を持っているときだけです' : '三段進化は突然変異の回数が残っているときだけです');
    const plan = starPlan(st, p, p.star | 0, n); if (n > 1 && RS(st).star.top && (p.star | 0) + n >= STAR_MAX && !multiTop(p)) throw new Error(`${n === 2 ? '二' : '三'}段進化は ${starLvText(st, STAR_MAX - 1)} までです（${starLvText(st, STAR_MAX)} は 1 段の進化か進化の恩寵で）`); const sp = RS(st).star.lv1 ? ' ' : ''; if (!plan) throw new Error(n === 1 ? `${G.STAR_NAME}は ${starLvText(st, STAR_MAX)}${sp}です` : `${G.STAR_NAME}は ${starLvText(st, STAR_MAX)}${sp}までです`);  // T26（O-26）：4 本の Lv6 と同じ
    const pros = starCheckPros(st, p, plan.map(x => x.lv), a.pros);
    const tot = {}; plan.forEach(x => Object.keys(x.c).forEach(r => { tot[r] = (tot[r] || 0) + x.c[r]; })); Object.keys(tot).forEach(r => { if (p[r] < tot[r]) throw new Error(`${ALTAR_JP[r]}が足りません（必要${tot[r]}・所持${p[r]}）`); });
    if (!free) useToken(p, true); const paid = plan.map(x => starPay(p, x.c, 0).txt); const pm = dvPerm(p); if (n === 3 && !pm) p.dv3 -= 1;
    if (free) log(st, p.id, `${p.name}：${a.src || '遊泳核'}で${G.STAR_NAME}を${n === 2 ? '二段' : ''}進化（${paid.join('・')}・手番なし）`, 'act'); else afterAction(st, p, `${G.STAR_NAME}を${n === 2 ? '二段' : n === 3 ? '三段' : ''}進化（${paid.join('・')}${n === 3 && !pm ? '・突然変異 残' + p.dv3 : ''}）`, true);
    plan.forEach(() => starStep(st, p, pros, '進化')); return true;
  }
  // 試作 crystal：共用アクション「結晶化」＝E または G を払って祝福+1（排他なし・W）
  ACTIONS.crystal = (st, p, a) => {
    const cfg = RS(p).crystal; if (!cfg) throw new Error('この数値セットに結晶化はありません');
    const res = a.res === 'G' ? 'G' : 'E'; const c = cfg[res]; if (!c) throw new Error('その資源では結晶化できません');
    if (p[res] < c) throw new Error(`${res}が足りません（必要${res}${c}）`);
    useToken(p, false); p[res] -= c; p.gemsets += 1;
    afterAction(st, p, `結晶化（${res}${c}）→ 祝福 ${p.gemsets}`, true); return true;
  };
  // T7 第21部：G を払う先取り枠。模倣 {effect, useL, free}／発現 {track, useL, free}。free＝知性Lv3★学習（枠・トークン・Gを使わない）
  function mimicOptions(st, p) { if (!RS(st).gSlots) return []; return G.MIMIC_EFFECTS.filter(e => st.players.some(q => q.lv[e.track] >= e.lv)); }
  function gSlotCost(p, base) { return Math.max(0, base - (p.gSlotDisc || 0)); }
  ACTIONS.mimic = (st, p, a) => {
    if (!RS(p).gSlots) throw new Error('この数値セットに模倣はありません');
    const e = mimicOptions(st, p).find(x => x.id === a.effect); if (!e) throw new Error('模倣できる !効果にまだ誰も到達していません（Lv2 の身体＝◆L+1 は対象外）');
    let paid = '';
    if (!a.free) { claimSlot(st, p, 'MIM', {}); useToken(p, false); const r = payG(p, gSlotCost(p, RS(p).mimicCost || 4), a.useL); paid = `G${r.G}${r.L ? '+L' + r.L : ''}`; }
    if (e.id === 'intel2') p.G += sc(p, 3); if (e.id === 'social2') p.P += sc(p, 6); if (e.id === 'social3s') addShield(st, p, 1, '模倣（社会 Lv3★）'); if (e.id === 'social3w') p.P += sc(p, 10); if (e.id === 'metab3w') p.E += sc(p, 8);
    afterAction(st, p, `模倣（${a.free ? '学習・G0' : paid}）→ ${txt(st, e.label)}`, !a.free); return !a.free;
  };
  ACTIONS.express = (st, p, a) => {
    if (!RS(p).gSlots) throw new Error('この数値セットに発現はありません');
    if (!G.TRACKS.includes(a.track)) throw new Error('色を選んでください');
    let paid = '';
    if (!a.free) { const cl = claimSlot(st, p, 'EXP', { useCoop: a.bypassCoop }); useToken(p, false); const r = payG(p, gSlotCost(p, RS(p).expressCost || 10), a.useL); paid = `G${r.G}${r.L ? '+L' + r.L : ''}${cl.bypass ? '・' + bypassDesc(cl.bypass) : ''}`; }
    addGem(st, p, a.track, 1, '発現');
    afterAction(st, p, `発現（${a.free ? '学習・G0' : paid}）→ 痕跡+1`, !a.free); return !a.free;
  };
  // 献上（第33部）：共用の換金は各品目1ラウンド1回（献上表に自分のコマ）。研究（gemsetNoEsc）は遺伝子の行だけ回数制限なし
  function tribOnce(st, p, key, label) { const T = RS(p).tribute; if (!T || !T.onceEach || RS(p).tributeNoLimit) return; /* 試作 tributeNoLimit（2026-11-05 ユーザー質問「献上は 1R1回に限定する必要があるか」の計測用・既定 無効） */ if (key === 'G' && p.gemsetNoEsc) return;
    if (RS(p).tributeOnceGame) { p.tribGame = p.tribGame || {}; if (p.tribGame[key]) throw new Error(`献上（${label}）は使用済みです（祭壇は 1 ゲームに 1 回）`); p.tribGame[key] = true; return; } // 試作 tributeOnceGame（第67部）：祭壇＝各品目 1 ゲーム 1 回
    p.round.trib = p.round.trib || {}; if (p.round.trib[key]) throw new Error(`献上（${label}）はこのラウンドに使用済みです（1ラウンド1回）`); p.round.trib[key] = true; }
  function tribOpen(st, p) { const T = RS(p).tribute; if (!T) throw new Error('この数値セットに献上はありません'); if (st.round < (T.openRound || 6)) throw new Error(`この献上はラウンド${T.openRound || 6}から（神の到来）`); return T; }
  // 試作 tributeAll（第48部）：全種の資源（E・G・P〔・L〕）をまとめて払い、大きめの祝福。{E,G,P,L?,vg}（E/G/P は規模前の値）・献上と同じ開始R・各自1R1回
  ACTIONS.tributeAll = (st, p, a) => {
    const A = RS(p).tributeAll; if (!A) throw new Error('この数値セットに全資源の献上はありません'); const T = tribOpen(st, p);
    const need = { E: sc(p, A.E || 0), G: sc(p, A.G || 0), P: sc(p, A.P || 0), L: A.L || 0 };
    ['E', 'G', 'P', 'L'].forEach(r => { if (p[r] < need[r]) throw new Error(`${r}が足りません（必要${r}${need[r]}）`); });
    tribOnce(st, p, 'all', '全資源'); useToken(p, false); ['E', 'G', 'P', 'L'].forEach(r => { p[r] -= need[r]; }); p.gemsets += A.vg;
    afterAction(st, p, `献上（全資源 E${need.E}+G${need.G}+P${need.P}${need.L ? '+L' + need.L : ''}）→ 祝福 ${p.gemsets}（+${A.vg}）`, true); return true;
  };
  // 共用の献上（エネルギー／個体数）： {res:'E'|'P'}
  ACTIONS.tribute = (st, p, a) => {
    const T = tribOpen(st, p); if (!T.shared) throw new Error('この数値セットに献上（エネルギー／個体数）はありません（最終ラウンドの祝福枠に一本化）'); const res = a.res === 'P' ? 'P' : 'E'; const bk = a.bulk && RS(p).tributeBulk; if (a.bulk && !bk) throw new Error('この数値セットにまとめ献上はありません'); const c = bk ? Math.ceil(sc(p, T.shared[res]) * bk.mult) : sc(p, T.shared[res]);
    if (p[res] < c) throw new Error(`${res === 'E' ? 'エネルギー' : '個体数'}が足りません（必要${res}${c}）`);
    tribOnce(st, p, res, res === 'E' ? 'エネルギー' : '個体数'); useToken(p, false); p[res] -= c; p.gemsets += bk ? bk.vg : tribVg(p, res); if (bk) log(st, p.id, `${p.name}：まとめ献上（${res}）→ 祝福+${bk.vg}`);
    afterAction(st, p, `献上（${res === 'E' ? 'エネルギー' : '個体数'}${c}）→ 祝福 ${p.gemsets}`, true); return true;
  };
  // 早取りの恩寵枠（第33部 TE/TP/TR＝点数化・第35部 TO/TT/TA/TB/TJ＝多彩な一手）： {slot, track | organ, organ2 | traits[], weak{} | changes[{from,to}] | tracks[]}
  function tribSlots(st) { const T = RS(st).tribute; if (!T) return []; return st.shared.tribSlots || Object.keys(T.slots || {}); } // この卓で開いている恩寵枠（pool から抽選した分。pool が無ければ全部）
  // O-227（T71）祈願：最終ラウンドの自分の手番に 1 回、手番を使わずに恩寵枠 1 つの効果（使用済みでもよい・枠は埋まらない）。使うのはワーカーを置く前か、置いた後（手番の終わりに保留 pray を出す）。弱は使うときに協調 2（共生〔強〕で 1）か生命核 1
  function prayReady(st, p) { return !!trait(p, 'KI') && !p.kiUsed && st.phase === 'play' && !st.prePhase && st.round === (RS(p).rounds || G.ROUNDS) && !!RS(p).tribute; }
  function prayCost(p) { const t = trait(p, 'KI'); if (!t || t.strong) return null; const K = RS(p).kiPay || { coop: 2, L: 1 }; return { coop: coopCost(p, K.coop, 'pray'), L: K.L }; } // null＝払いなし
  function prayCan(st, p) { if (!prayReady(st, p)) return false; const c = prayCost(p); return !c || p.coop >= c.coop || p.L >= c.L; }
  ACTIONS.pray = (st, p, a) => {
    if (!trait(p, 'KI')) throw new Error('祈願を持っていません'); if (p.kiUsed) throw new Error('祈願は使用済みです（1 ゲームに 1 回）'); if (!prayReady(st, p)) throw new Error(`祈願を使えるのはラウンド ${RS(p).rounds || G.ROUNDS} の自分の手番です`);
    const atEnd = !!(p.pending[0] && p.pending[0].type === 'pray'); if (atEnd) p.pending.shift(); const s = trait(p, 'KI').strong, c = prayCost(p); let paid = '';
    if (c) { const k = a.kiPay || (p.coop >= c.coop ? 'coop' : 'L'); if (!['coop', 'L'].includes(k)) throw new Error('祈願（弱）の払いは協調か生命核です'); if (p[k] < c[k]) throw new Error(`祈願（弱）には協調${c.coop}か生命核${c.L}が要ります`); p[k] -= c[k]; if (k === 'L') investL(p, st, c.L); paid = `・${ALTAR_JP[k]}${c[k]} を払う`; }
    p.kiUsed = a.slot; if (!tribSlots(st).includes(a.slot)) throw new Error('この卓にその恩寵枠はありません');
    log(st, p.id, `${p.name}：祈願（${s ? '強' : '弱'}）で ${G.SLOT_BY_ID[a.slot].name} を使う（手番なし${paid}）`);
    ACTIONS.tributeSlot(st, p, Object.assign({}, a, { type: 'tributeSlot' }), true);
    return atEnd; // 置く前に使ったら手番は続く
  };
  const claimSlot0 = claimSlot, useToken0 = useToken, afterAction0 = afterAction;
  ACTIONS.tributeSlot = (st, p, a, viaPray) => {
    const claimSlot = viaPray ? () => ({ bypass: null }) : claimSlot0, useToken = viaPray ? () => null : useToken0, afterAction = viaPray ? (x, q, d) => afterAction0(x, q, d, false) : afterAction0; // 祈願：枠を埋めない・ワーカーを置かない
    const T = tribOpen(st, p); const def = (T.slots || {})[a.slot]; if (!def || !tribSlots(st).includes(a.slot)) throw new Error('この卓にその恩寵枠はありません');
    const name = G.SLOT_BY_ID[a.slot].name;
    if (!def.kind) { // 点数化（旧枠）：E／P→祝福、E+P→痕跡
      const ce = def.E ? sc(p, def.E) : 0, cp = def.P ? sc(p, def.P) : 0;
      if (p.E < ce) throw new Error(`エネルギーが足りません（必要E${ce}）`); if (p.P < cp) throw new Error(`個体数が足りません（必要P${cp}）`);
      if (def.real && !G.TRACKS.includes(a.track)) throw new Error('色を選んでください');
      claimSlot(st, p, a.slot, {}); useToken(p, false); p.E -= ce; p.P -= cp;
      if (def.real) { addGem(st, p, a.track, 1, '恩寵枠'); afterAction(st, p, `恩寵枠（E${ce}+P${cp}）→ 痕跡+1`, true); }
      else { p.gemsets += 1; afterAction(st, p, `恩寵枠（${ce ? 'E' + ce : 'P' + cp}）→ 祝福 ${p.gemsets}`, true); }
      return true;
    }
    if (def.kind === 'organ' && RS(p).toLineage) { // T15（第71部 §26）：系統 1 つを 1 段目の定価 1 回で 3 段目まで（後追い料なし・建造時効果あり・既に 1〜2 枚持つ系統にも）
      const lin = a.lin || (a.organ && G.ORGANS[a.organ] ? G.ORGANS[a.organ].lin : null); if (!lin || !st.shared.lineages.includes(lin)) throw new Error('系統を選んでください');
      const have = lineageCount(p, lin); if (have >= 3) throw new Error('その系統は 3 段目まで形成済みです');
      const ids = [1, 2, 3].map(t => lin + t).filter(id => !organ(p, id)); /* O-227：持っていない形態をすべて（順に形成する人は今までと同じ） */ if (ids.some(id => !st.shared.organField.includes(id))) throw new Error('器官の場にない器官です');
      const [e1, g1] = toLinCost(p, lin);
      if (p.G < g1) throw new Error(`Gが足りません（G${g1}）`);
      claimSlot(st, p, a.slot, {}); useToken(p, false); const r = payE(p, e1, a.useL); p.G -= g1; { const e0 = (((RS(p).organCostBy || {})[lin] || RS(p).organCost || G.ORGAN_COST)[0])[0]; if (e0 > e1) p.ndSaved = (p.ndSaved || 0) + (e0 - e1); } /* O-168：分化で軽くなった E（計測用） */
      log(st, p.id, `${p.name}：器官の恩寵（${G.LINEAGES[lin]}・${RS(p).organCumulative ? '1 段目の定価 ' : ''}E${r.E}${r.L ? '+L' + r.L : ''}+G${g1}）で ${ids.join('・')} を形成`);
      ids.forEach((id, i) => { const lr = liResOf(a, id); doOrgan(st, p, { organ: id, li2Res: lr || a.li2Res, liRes: lr, li3Res: lr || a.li3Res, regimeRes: a.regimeRes }, i ? 'freeChain' : 'free'); });
      return true;
    }
    if (def.kind === 'organ') { // 器官の恩寵：器官1枚を無料（後追い料なし）＋同じ手番にもう1枚を半額
      if (!organCost(st, p, a.organ)) throw new Error('その器官は今は形成できません（系統内は形態の順・形成済み）');
      claimSlot(st, p, a.slot, {}); useToken(p, false);
      doOrgan(st, p, { organ: a.organ, li2Res: a.li2Res, li3Res: a.li3Res, regimeRes: a.regimeRes }, 'free');
      if (a.organ2) { if (!def.half) throw new Error('2枚目はありません'); if (!organCost(st, p, a.organ2)) throw new Error('2枚目の器官は今は形成できません（系統内は形態の順・形成済み）'); doOrgan(st, p, { organ: a.organ2, useL: a.useL, li2Res: a.li2Res, li3Res: a.li3Res, regimeRes: a.regimeRes }, 'half'); }
      return true;
    }
    if (def.kind === 'trait') { // 形質の恩寵：G を払って形質を n 枚まで無料（強が残っていれば強）
      const ids = (a.traits || []).slice(0, def.n || 2); if (!ids.length) throw new Error('形質を選んでください'); if (new Set(ids).size !== ids.length) throw new Error('同じ形質は1枚まで');
      ids.forEach(t => { if (!traitPool(st).includes(t)) throw new Error('この数値セットの形質プールにありません'); if (trait(p, t)) throw new Error(`${t} は取得済みです`); });
      const c = sc(p, def.G || 0); claimSlot(st, p, a.slot, {}); useToken(p, false); const r = payG(p, c, a.useL);
      afterAction(st, p, `恩寵枠（${name}）G${r.G}${r.L ? '+L' + r.L : ''}：${ids.map(t => t + ' ' + G.TRAITS[t].name).join('・')} を無料で取得`, true);
      ids.forEach(t => giveTrait(st, p, t, false, name, { res: a.res || 'E', track: a.track || 'intel', weak: !!((a.weak || {})[t]) }));
      return true;
    }
    if (def.kind === 'alchemy') { // 錬金：痕跡の色を n 個まで替える
      const ch = (a.changes || []).slice(0, def.n || 2); if (!ch.length) throw new Error('替える宝石を選んでください');
      ch.forEach(x => { if (!G.TRACKS.includes(x.from) || !G.TRACKS.includes(x.to) || x.from === x.to) throw new Error('色の指定が不正です'); });
      claimSlot(st, p, a.slot, {}); useToken(p, false); const parts = [];
      ch.forEach(x => { if (p.gems[x.from] < 1) throw new Error(`痕跡がありません`); p.gems[x.from] -= 1; p.gems[x.to] += 1; parts.push(`${G.TRACK_INFO[x.from].jp}→${G.TRACK_INFO[x.to].jp}`); });
      afterAction(st, p, `恩寵枠（${name}）：宝石の色替え ${parts.join('・')}`, true); return true;
    }
    if (def.kind === 'altarHalf' && def.pair) { // T39（O-68）祭壇の恩寵：祭壇の手を 1 回・額は口ごとに半額（切り上げ）。口数と組み合わせは通常の祭壇の手と同じ（altarDouble＝隣り合う 2 口まで・1 口でもよい）。祭壇の手の回数（altarN）には数えない
      const D = RS(p).altarDouble; const ks = [a.res].concat(a.res2 ? [a.res2] : []);
      if (ks.length > 1 && !D) throw new Error('この数値セットでは祭壇は 1 手に 1 個です'); if (ks.length > 1 && ks[0] === ks[1]) throw new Error('別々の払い口を選んでください');
      const cs = ks.map(k => { const c = altarHalfCost(p, k); if (c === null) throw new Error('払い口を選んでください（まだ払っていない払い口）'); return c; });
      if (ks.length > 1 && D.adjacent && !altarAdj(ks[0], ks[1])) throw new Error('1 手で払える 2 つは隣り合う払い口だけです（並び：E・G・P・協調・生命核）');
      ks.forEach((k, i) => { if (p[k] < cs[i]) throw new Error(`${ALTAR_JP[k]}が足りません（必要${cs[i]}）`); });
      claimSlot(st, p, a.slot, {}); useToken(p, false); p.tribGame = p.tribGame || {}; const parts = [];
      ks.forEach((k, i) => { const c = cs[i]; p.tribGame[k] = true; p[k] -= c; if (k === 'L' && (p.crystalInvest || RS(p).altarLInvest)) investL(p, st, c); const nth = altarCount(p), vg = RS(p).altar.vg[nth - 1] || 0; p.gemsets += vg; parts.push(`祭壇（${ALTAR_JP[k]}）を半額 ${c} で → 祝福+${vg}（${nth} 個目）`); });
      afterAction(st, p, `${name}：${parts.join('＋')}`, true); altarHit(st, p, ks.length); return true;
    }
    if (def.kind === 'altarHalf') { // T32（O-47）祭壇の恩寵：自分の祭壇の未払いの払い口 1 つを半額（切り上げ）。報酬は通常どおり（投入の数に数える）。祭壇の手の回数（altarDouble）には数えない
      const k = a.res; const c = altarHalfCost(p, k); if (c === null) throw new Error('払い口を選んでください（まだ払っていない払い口）');
      if (p[k] < c) throw new Error(`${ALTAR_JP[k]}が足りません（必要${c}）`);
      claimSlot(st, p, a.slot, {}); useToken(p, false); p.tribGame = p.tribGame || {}; p.tribGame[k] = true; p[k] -= c; if (k === 'L' && (p.crystalInvest || RS(p).altarLInvest)) investL(p, st, c);
      const nth = altarCount(p), vg = RS(p).altar.vg[nth - 1] || 0; p.gemsets += vg;
      afterAction(st, p, `${name}：祭壇（${ALTAR_JP[k]}）を半額 ${c} で → 祝福+${vg}（${nth} 個目）`, true); altarHit(st, p, 1); return true;
    }
    if (def.kind === 'life') { // T32（O-47）命の恩寵：生命核+N（払いなし）
      claimSlot(st, p, a.slot, {}); useToken(p, false); p.L += def.L || 3;
      afterAction(st, p, `${name}：生命核+${def.L || 3} → 生命核 ${p.L}`, true); return true;
    }
    if (def.kind === 'breedHalf' && btR(RS(p)).both) { // T37（O-65）：P の段と生命核の段を 1 段ずつ・合わせて 2 段まで（片方だけでもよい）。額は T37＝定価×割合（増殖暴走の値引き・2 段ずつは掛からない）／T38 以降（normal）＝段ごとに breedTribP（T61 までは値引き後の額の 2/3・T62 から 2/3 の後に値引き）・増殖暴走の強で 2 段ずつ
      const R = RS(p); const left = breedLeft(p); if (left <= 0) throw new Error('繁殖は上限です');
      let nP, nL; if (a.nP !== undefined || a.nL !== undefined) { nP = a.nP | 0; nL = a.nL | 0; } else { nP = a.pay === 'L' ? 0 : 1; nL = a.pay === 'L' ? 1 : 0; }
      const mx = breedTribMax(p); if (nP < 0 || nL < 0 || nP > mx || nL > mx) throw new Error(`繁殖の恩寵：P の段・生命核の段はそれぞれ ${mx} 段まで`); const total = nP + nL; if (total < 1) throw new Error('繁殖の恩寵：段数を選んでください'); if (total > left) throw new Error(`繁殖はあと ${left} 段です`);
      if (nL && !R.breedL) throw new Error('この数値セットでは生命核で繁殖できません'); const cP = nP ? breedTribP(p, nP) : 0, cL1 = nL ? breedHalfCost(p, 'L') : 0, cL = cL1 * nL;
      if (p.P < cP) throw new Error(`個体数が足りません（必要P${cP}・所持P${p.P}）`); if (p.L < cL) throw new Error(`生命核が足りません（必要L${cL}）`);
      claimSlot(st, p, a.slot, {}); useToken(p, true);
      if (nP) { p.P -= cP; p.pInv = (p.pInv || 0) + nP; p.pInvBody = (p.pInvBody || 0) + nP; } if (nL) { p.L -= cL; for (let i = 0; i < nL; i++) investL(p, st, cL1); }
      const b1 = p.breed; p.breed += total; afterAction(st, p, `${name}：繁殖 ${total} 段（${[nP ? 'P' + cP : '', nL ? '生命核' + cL : ''].filter(Boolean).join('＋')}・${breedTribJp(R)}）`, true);
      for (let i = 1; i <= total; i++) addUpgrade(st, p, `繁殖×${3 + b1 + i}`); return true;
    }
    if (def.kind === 'breedHalf') { // T32（O-47）繁殖の恩寵：繁殖 1 段をその段の定価の半額（切り上げ）で。P か生命核のどちらかで 1 段。通常の繁殖の枠とは別（ワーカー必須は通常の繁殖と同じ）
      const R = RS(p); if (breedLeft(p) <= 0) throw new Error('繁殖は上限です'); const c = breedHalfCost(p, a.pay); if (c === null) throw new Error('この数値セットでは生命核で繁殖できません');
      const k = a.pay === 'L' ? 'L' : 'P'; if (p[k] < c) throw new Error(`${k === 'L' ? '生命核' : '個体数'}が足りません（必要${k}${c}）`);
      claimSlot(st, p, a.slot, {}); useToken(p, true); p[k] -= c;
      if (k === 'P') { p.pInv = (p.pInv || 0) + 1; p.pInvBody = (p.pInvBody || 0) + 1; } else investL(p, st, c);
      p.breed += 1; afterAction(st, p, `${name}：繁殖 1 段（${k === 'L' ? '生命核' : 'P'}${c}・半額）`, true); addUpgrade(st, p, `繁殖×${3 + p.breed}`); return true;
    }
    if (def.kind === 'star') { // T49（O-91）星の恩寵：星海を 1 段・着く段の条件 2 種のうち好きな 1 種だけを定価で（Lv6 にも入れる・報酬と先駆は普段どおり）
      if (!starOn(st)) throw new Error(`この数値セットに${G.STAR_NAME}はありません`); const lv = (p.star | 0) + 1; if (lv > STAR_MAX) throw new Error(`${G.STAR_NAME}は ${starLvText(st, STAR_MAX)} です`);
      const c = starCost(st, lv, p), k = a.res; if (c[k] === undefined) throw new Error(`${starLvText(st, lv)} の${G.STAR_CARD_NAME}から払う 1 種を選んでください（${starCostText(c)}）`); if (p[k] < c[k]) throw new Error(`${ALTAR_JP[k]}が足りません（必要${c[k]}・所持${p[k]}）`);
      const ps = starCheckPros(st, p, [lv], a.pros); claimSlot(st, p, a.slot, {}); useToken(p, true); p[k] -= c[k]; if (k === 'L' && RS(p).starLInvest) investL(p, st, c[k]);
      afterAction(st, p, `${name}：${G.STAR_NAME}を 1 段（${ALTAR_JP[k]}${c[k]} だけ払う）`, true); starStep(st, p, ps, name); p.tstN = (p.tstN || 0) + 1; return true; }
    if (def.kind === 'cull') { // T49（O-91）淘汰の恩寵：P を払い、異なる淘汰 n 種を続けて（淘汰の枠に入らない・2 人目の払いなし・値引きの札は効かない・P の返りと消化核は回数ぶん）
      const n = def.n || 2, ks = (a.kinds || []).slice(); if (ks.length !== n || new Set(ks).size !== n || ks.some(k => !['MB', 'MI', 'MS', 'MM'].includes(k))) throw new Error(`異なる淘汰を ${n} 種選んでください`);
      const c = def.P || 100; if (p.P < c) throw new Error(`個体数が足りません（必要P${c}・所持P${p.P}）`);
      claimSlot(st, p, a.slot, {}); useToken(p, false); p.P -= c; afterAction(st, p, `${name}：P${c} → ${ks.map(k => G.SLOT_BY_ID[k].name).join('・')}`, true);
      ks.forEach(k => ACTIONS.mass(st, p, { kind: k, traits: a.traits, weak: a.weak, free: true, src: name })); p.tcuN = (p.tcuN || 0) + 1; return true; }
    if (def.kind === 'boost') { // 神の加護：このラウンドの残りの手番、資源枠の獲得量が倍（p.round はラウンド開始でリセット）
      if (def.instant && a.res) { const s2 = G.SLOT_BY_ID[a.res]; if (!s2 || s2.group !== 'res') throw new Error('資源枠を選んでください'); }
      claimSlot(st, p, a.slot, {}); useToken(p, false); p.round.resBoost = def.mul || 2; if (def.lockBypass) p.round.boostLock = true;
      afterAction(st, p, `恩寵枠（${name}）：このラウンドの残り、資源枠の獲得量が${def.mul || 2}倍`, true);
      if (def.instant && a.res) ACTIONS.res(st, p, { slot: a.res, coopRes: a.coopRes || 'E', viaBoost: true, boostVg: !!def.instantVg }); // 即時の資源枠（使用済みでも可・占有しない）。T39（O-68）instantVg：最終 R の祝福+1 も付く
      return true;
    }
    if (def.kind === 'leap') { // 跳躍：トラック進行を n 回（同じでも別でも）・合計コストから −disc（W必須。2回目は1回目を進めた後の Lv の値段）
      const n = def.n || 2; const ts = (a.tracks || []).slice(0, n); if (ts.length < (def.min || n)) throw new Error(def.min ? '進めるトラックを選んでください' : `進めるトラックを${n}つ選んでください（同じでも可）`);
      ts.forEach(t => { if (!G.TRACKS.includes(t) && !(t === 'star' && starOn(st))) throw new Error('トラックが不正です'); });
      const nStar = ts.filter(t => t === 'star').length; const s0 = p.star | 0; let pros = [];
      if (nStar) { const plan = starPlan(st, p, s0, nStar); if (!plan) throw new Error(`${G.STAR_NAME}はこれ以上進めません`); pros = starCheckPros(st, p, plan.map(x => x.lv), a.pros); }
      claimSlot(st, p, a.slot, {}); useToken(p, true);
      let d = sc(p, def.disc || 0); const paid = []; const lv0 = Object.assign({}, p.lv);
      try {
        ts.forEach((t, i) => {
          if (t === 'star') { const lv = (p.star | 0) + 1; const r = starPay(p, starCost(st, lv, p), d); d -= r.used; p.star = lv; paid.push(`${G.STAR_NAME} ${starLvText(st, lv)}（${r.txt || 'なし'}）`); return; } // T25（O-23）：各段の額・割引は E の部分にだけ
          const c = stepCost(p, t); if (c === null) throw new Error(`${G.TRACK_INFO[t].name}はこれ以上進めません`);
          if (t === 'body' && RS(p).bodyNoE && p.lv.body < 5) throw new Error('身体は生命核の投入でのみ上がります');
          const g5 = (p.lv[t] === 4 && RS(p).lv5G) ? RS(p).lv5G : (p.lv[t] === 5 && RS(p).lv6G) ? RS(p).lv6G : 0; if (g5 && p.G < g5) throw new Error(`Lv${p.lv[t] + 1}に入るには遺伝子G${g5}が必要です`);
          if (p.lv[t] === 5 && lv6PayDef(p, t)) { const e0 = (lv6PayDef(p, t).E || 0); const useD = Math.min(d, e0); d -= useD; const txt = lv6PayNow(st, p, t, i === 0 ? a.useL : 0, useD); consumeNext(p, t); p.lv[t] += 1; paid.push(`${G.TRACK_INFO[t].name} Lv6（${txt}）`); return; } // 案B：Lv6 は色別コスト（割引は E の部分にだけ効く）
          const pay = Math.max(0, c - d); d -= (c - pay); const r = payE(p, pay, i === 0 ? a.useL : 0); if (g5) p.G -= g5; consumeNext(p, t);
          p.lv[t] += 1; paid.push(`${G.TRACK_INFO[t].name} Lv${p.lv[t]}（E${r.E}${r.L ? '+L' + r.L : ''}${g5 ? '+G' + g5 : ''}）`);
        });
      } finally { Object.assign(p.lv, lv0); if (nStar) p.star = s0; } // 本番の進行は advanceTrack（報酬・先着の処理）
      const used = sc(p, def.disc || 0) - d; afterAction(st, p, `恩寵枠（${name}）：${paid.join('・')}${used > 0 ? '・割引E' + used : ''}`, true); // v3.104（O-21）：実際に引いた額だけ出す（E の支払いがない段には効かない）
      ts.forEach(t => t === 'star' ? starStep(st, p, pros, name) : advanceTrack(st, p, t, name));
      return true;
    }
    throw new Error('恩寵枠の種別が不正です');
  };
  // 試作 premium：上位形質の購入（G。排他なし・W。形質として数える）
  ACTIONS.premium = (st, p, a) => {
    if (!RS(p).premium) throw new Error('この数値セットに上位形質はありません');
    const t = G.TRAITS[a.trait]; if (!t || !t.premium) throw new Error('上位形質ではありません');
    if (trait(p, a.trait)) throw new Error('取得済みです');
    const strong = st.shared.traitFirst[a.trait] === undefined || st.shared.traitFirst[a.trait] === p.id || p.alwaysStrong;
    const tone = !!RS(p).premiumTone; // 試作 premiumTone：控えめ版（コスト+2・結晶核は強弱とも祝福+1・超進化は係数でなく祝福+1）
    const c = Math.max(1, t.cost[strong ? 0 : 1] + (tone ? 2 : 0) - p.traitDisc);
    useToken(p, false); const r = payG(p, c, a.useL);
    if (st.shared.traitFirst[a.trait] === undefined) st.shared.traitFirst[a.trait] = p.id;
    p.traits.push({ id: a.trait, strong });
    if (a.trait === 'XA') p.gemsets += (strong && !tone) ? 2 : 1;
    if (a.trait === 'XB') { if (strong && !tone) addUpgrade(st, p, '超進化'); else p.gemsets += 1; }
    if (a.trait === 'XC') { p.inc.E += strong ? 3 : 2; p.inc.G += strong ? 2 : 1; }
    // XD は stepCost で参照
    afterAction(st, p, `上位形質 ${a.trait} ${t.name}（${strong ? '強' : '弱'}・G${r.G}${r.L ? '+L' + r.L : ''}）`, true);
    const n = traitCountC(p); if ((RS(p).traitCoef || [4, 8]).includes(n)) addUpgrade(st, p, `形質${n}枚目`);
    return true;
  };
  ACTIONS.cheat = (st, p, a) => { ['E', 'G', 'P', 'L'].forEach(k => { if (typeof a[k] === 'number') p[k] = Math.max(0, a[k]); }); if (typeof a.coop === 'number') p.coop = Math.min(RS(p).coopMax || G.COOP_MAX, Math.max(0, a.coop)); log(st, p.id, `[DEBUG] ${p.name} の資源を設定 E${p.E} G${p.G} P${p.P} L${p.L} 協調${p.coop}`); return false; };

  // 無料アクション（トークン・手番を消費しない）
  ACTIONS.gToE = (st, p, a) => { // 試作 gToE：いつでも G→E（無料・手番消費なし）。レートは RS.gToE=[G, E]
    const r = RS(p).gToE; if (!r) throw new Error('この数値セットにG→E変換はありません');
    const n = Math.max(1, a.n | 0); if (p.G < r[0] * n) throw new Error('Gが足りません');
    p.G -= r[0] * n; p.E += r[1] * n; log(st, p.id, `${p.name}：G→E変換 G${r[0] * n}→E${r[1] * n}`); return false;
  };
  ACTIONS.lToRes = (st, p, a) => { // 2026-11-05 v3.64 ユーザー要望：生命核はいつでも資源に換えられる（手番消費なし・アクションの前でも可）。1L＝E／G lValue（身体 Lv3★ で 12・Lv5★ 強で 15）。払った個数は身体の収集物に数える（代用払いと同じ）
    if (RS(p).noLToRes) throw new Error('この数値セットに生命核→資源はありません（T18 で廃止・代用払いは使えます）');
    const n = Math.max(1, a.n | 0); if (n > p.L) throw new Error(`生命核が足りません（指定L${n}・所持L${p.L}）`); const res = a.res === 'G' ? 'G' : 'E'; const lv = p.lValue || sc(p, 3);
    p.L -= n; p[res] += n * lv; investL(p, st, n); if (RS(p).bodyBulkLv4 && n >= RS(p).bodyBulkLv4) p.lBulk = true;
    log(st, p.id, `${p.name}：生命核→資源 L${n}→${res}${n * lv}（手番消費なし）`); return false;
  };
  ACTIONS.freeConv = (st, p, a) => { // 代謝Lv4 / 万象炉強
    const fl3 = organ(p, 'Fl3');
    if (!p.freeConv && !(fl3 && fl3.strong)) throw new Error('無料変換の権利がありません');
    const n = Math.max(1, a.n | 0);
    if (a.dir === 'EG') { if (p.E < n) throw new Error('Eが足りません'); p.E -= n; p.G += n; } else { if (p.G < n) throw new Error('Gが足りません'); p.G -= n; p.E += n; }
    log(st, p.id, `${p.name}：無料変換 ${a.dir === 'EG' ? 'E→G' : 'G→E'} ${n}`); return false;
  };
  function doFlSwap(st, p, a, max) { // 転流（収入時の振替・保留経由のみ）
    const n = Math.max(1, Math.min(max, a.n | 0));
    if (a.dir === 'EG') { if (p.E < n) throw new Error('Eが足りません'); p.E -= n; p.G += n; } else { if (p.G < n) throw new Error('Gが足りません'); p.G -= n; p.E += n; }
    log(st, p.id, `${p.name}：転流（収入時）で振替 ${a.dir === 'EG' ? 'E→G' : 'G→E'} ${n}`);
  }

  // pending 解決
  ACTIONS.resolve = (st, p, a) => {
    const pd = p.pending[0]; if (!pd) throw new Error('解決すべき選択がありません');
    if (pd.type === 'join') { // T19（O-13 #2）合流進出：得たその場で 1 回ずつ使う（見送ると残りは消える）
      if (a.skip) { p.pending.shift(); log(st, p.id, `${p.name}：合流進出を見送り（残り${pd.n}回は消える）`); return false; }
      if (!G.RES_SLOTS.includes(a.slot) && a.slot !== 'PB') throw new Error('合流進出は資源枠（自己複製を含む）を選んでください');
      ACTIONS.res(st, p, { slot: a.slot, coopRes: a.coopRes, join: true }); pd.n -= 1; if (pd.n <= 0) { const i = p.pending.indexOf(pd); if (i >= 0) p.pending.splice(i, 1); } return false; }
    if (pd.type === 'flip') { // O-36 計測のみ intelFlip：{traits:[id…]}（pd.n 枚まで）／skip＝裏返さない（裏返さない 1 枚につき G+pd.g・好きなだけの段は G なし）
      const ids = a.skip ? [] : (a.traits || []); if (ids.length > pd.n) throw new Error(`裏返せるのは ${pd.n} 枚までです`); if (new Set(ids).size !== ids.length) throw new Error('同じ形質は 1 回だけ');
      p.pending.shift(); ids.forEach(t => flipTrait(st, p, t)); if (ids.length) syncGates(st, p); const rest = pd.n >= 99 ? 0 : pd.n - ids.length; if (rest && pd.g) p.G += rest * pd.g;
      log(st, p.id, `${p.name}：${FLIP_SRC[pd.src]}で強に裏返し ${ids.length} 枚${ids.length ? '（' + ids.join('・') + '）' : ''}${rest && pd.g ? `・G+${rest * pd.g}（G ${rest} 回）` : ''}`); return false; }
    if (pd.type === 'mutate') { p.pending.shift(); if (a.skip) { log(st, p.id, `${p.name}：知性 Lv4 の変異を見送り`); return false; } mutateTrait(st, p, a.give, a.take, pd.mode); return false; } // O-38 計測のみ
    if (pd.type === 'freeMass') { p.pending.shift(); ACTIONS.mass(st, p, { kind: a.kind, traits: a.traits, weak: a.weak, free: true }); return false; }
    if (pd.type === 'rewardTrait') { p.pending.shift(); if (a.skip) { if (!pd.freeMax) p.nextTraitFree = false; log(st, p.id, `${p.name}：報酬の形質獲得を見送り`); return false; } // 2026-11-10 v3.89（ユーザー指示）：知性 Lv3★ の「弱なら無料・強は差額」は見送ると消える（次の形質へ持ち越さない＝管理が大変） if (pd.freeMax) { const tw = (RS(p).traitCosts || {})[a.trait] || G.TRAITS[a.trait].cost; if ((pd.weakOnly ? tw[1] : tw[0]) > pd.freeMax) throw new Error(pd.weakOnly ? `転写腺で無料にできるのは弱の値段が G${pd.freeMax} 以下の形質だけです` : `転写核で無料にできるのは G${pd.freeMax} 以下の形質だけです`); } // T13 転写核／T14 転写腺（weakOnly＝弱で受け取る）
      if (pd.basic) { if (!a.trait || !G.TRAITS[a.trait]) throw new Error('形質を選んでください'); if (!isBasic(st, a.trait)) throw new Error(`${pd.src || '報酬'}で無料にできるのは基本形質（強の値段が G${RS(p).basicMax} 以下）だけです`); log(st, p.id, `${p.name}：${pd.src || '報酬'}で基本形質 ${a.trait} ${G.TRAITS[a.trait].name} を${pd.weakOnly ? '弱で' : ''}無料`); ACTIONS.trait(st, p, { trait: a.trait, useL: a.useL, res: a.res, track: a.track, viaReward: 'free', weak: pd.weakOnly ? 'force' : false, jsPay: a.jsPay, jsPros: a.jsPros, molt: a.molt }); return false; } /* T55（O-147）：基本形質の無料口（エンジンでも確かめる・転写核と知性 Lv3★ は強が残っていれば強） */ if (pd.weakOnly) log(st, p.id, `${p.name}：転写腺で ${a.trait} ${G.TRAITS[a.trait].name} を弱で無料`); ACTIONS.trait(st, p, { trait: a.trait, useL: a.useL, res: a.res, track: a.track, viaReward: pd.freeMax ? 'free' : pd.disc, weak: pd.weakOnly ? 'force' : a.weak }); return false; } // 'force'＝traitChoice が無い数値セットでも弱で受け取る // 2026-11-07：T10 の「弱なら無料」を選べるように weak を渡す
    if (pd.type === 'bonusAction') { if (!a.skip) throw new Error('追加アクションは対象アクションを直接実行してください'); p.pending.shift(); log(st, p.id, `${p.name}：追加アクションを見送り`); return false; }
    if (pd.type === 'boonPick') { const i = +a.pick; if (a.skip || !boonMultiLeft(st, pd.key).includes(i)) { if (!boonMultiLeft(st, pd.key).length) { p.pending.shift(); log(st, p.id, `${p.name}：開拓の報酬（${G.STAR_NAME}）＝残りがない`); return false; } throw new Error('残っている印・札から 1 枚選んでください'); } p.pending.shift(); boonMultiTake(st, p, pd.key, i); return false; } // T67（O-209）星海の開拓の報酬：残りから 1 枚（手番なし）
    if (pd.type === 'boonOrgan') { p.pending.shift(); if (a.skip) { log(st, p.id, `${p.name}：未踏の糧の器官の形成を見送り`); return false; } if (!boonOrganOpts(st, p).includes(a.organ)) throw new Error('場の器官のうち、今形成できるもの（系統内は形態の順）を選んでください'); doOrgan(st, p, { organ: a.organ, li2Res: a.li2Res, liRes: a.liRes, li3Res: a.li3Res, regimeRes: a.regimeRes }, 'boon'); return false; } // O-190 未踏の糧：器官 1 枚を無料で形成（手番なし・形成時の効果あり）
    if (pd.type === 'specialOrgan') { const id = a.organ; if (!(st.shared.special || []).includes(id)) throw new Error('場に残っている特殊器官を選んでください'); p.pending.shift(); st.shared.special.splice(st.shared.special.indexOf(id), 1); p.organs.push({ id, strong: true, special: true }); log(st, p.id, `${p.name}：代謝 Lv4 で特殊器官 ${G.ORGANS[id].name}（${G.spText(RS(p), id)}）を取得`); incomeNow(st, p, 'org:' + id, G.ORGANS[id].name); earlyInc(st, p, id); return false; } // T15
    if (pd.type === 'starJump') { p.pending.shift(); starJumpDo(st, p, pd.strong, a.skip ? 'skip' : a.res, a.pros); return false; } // T27（O-27）
    if (pd.type === 'prStar') { p.pending.shift(); if (a.skip) { log(st, p.id, `${p.name}：${pd.src || '遊泳核'}の進化を見送り`); return false; } starTrack(st, p, { track: 'star', steps: a.steps || 1, pros: a.pros, src: pd.src }, true); return false; } // pd.src＝遊泳腺（T42）
    if (pd.type === 'prJump') { p.pending.shift(); if (!a.skip && !starJumpOpts(st, p).length) { log(st, p.id, `${p.name}：遊泳核で${G.STAR_NAME}を進められない（払えないか ${starLvText(st, STAR_MAX)} の手前）`); return false; } starJumpDo(st, p, false, a.skip ? 'skip' : a.res, a.pros, '遊泳核'); return false; } // T42（O-76）：遊泳核＝星渡と同じ払い方で 1 段（痕跡なし・見送れる） // T27（O-27）
    if (pd.type === 'fkBreed') { p.pending.shift(); if (a.skip) { log(st, p.id, `${p.name}：孵化核の繁殖を見送り`); return false; } log(st, p.id, `${p.name}：孵化核で繁殖（手番なし）`); ACTIONS.breed(st, p, { nP: a.nP, nL: a.nL, pay: a.pay, bonus: true }); return false; } // T15 孵化核
    if (pd.type === 'flSwap') { p.pending.shift(); if (a.skip) return false; doFlSwap(st, p, a, pd.max); return false; }
    if (pd.type === 'diIncome') { p.pending.shift(); const D = RS(p).diPay; if (pd.only && ((a.e && pd.only !== 'Di1') || (a.g && pd.only !== 'Di2'))) throw new Error('早熟で受け取るのは、今形成した器官の分だけです'); if (a.e && !organ(p, 'Di1')) throw new Error('消化膜を持っていません'); if (a.g && !organ(p, 'Di2')) throw new Error('消化腺を持っていません'); const e = !!a.e, g = !!a.g, need = (e ? D.Di1.P : 0) + (g ? D.Di2.P : 0); if (!need) return false; if (p.P < need) throw new Error(`個体数が足りません（必要P${need}・所持P${p.P}）`); p.P -= need; if (e) p.E += D.Di1.E; if (g) p.G += D.Di2.G; p.diN = (p.diN || 0) + (e ? 1 : 0) + (g ? 1 : 0); log(st, p.id, `${p.name}：消化 P${need} → ${[e ? 'E+' + D.Di1.E : '', g ? 'G+' + D.Di2.G : ''].filter(Boolean).join(' ')}`); return false; } // T49（O-91）消化膜・消化腺：{e, g}＝払う方（両方でも・払わなくてもよい）
    if (pd.type === 'foresee') { if (!['s', 'w'].includes(a.pick)) throw new Error('強の報酬か弱の報酬を選んでください'); p.pending.shift(); const sg = a.pick === 's', key = pd.track + pd.lv; p.flags.strong[key] = sg; if (!pd.star) p.nfN = (p.nfN || 0) + 1; else if (!sg) p.starWeakN = (p.starWeakN || 0) + 1; log(st, p.id, pd.star ? `${p.name}：${G.TRACK_INFO[pd.track].name} Lv${pd.lv}★ は${sg ? '強' : '弱（強の代わりに選ぶ）'}の報酬` : `${p.name}：先見で${G.TRACK_INFO[pd.track].name} Lv${pd.lv}★ は${sg ? '強' : '弱'}の報酬`); /* T63（O-170）star＝★の強を受ける人の選択 */ const ent = st.log[st.log.length - 1], K = [['E', 'E'], ['G', 'G'], ['P', 'P'], ['L', '生命核'], ['coop', '協調']], b0 = K.map(([k]) => p[k] || 0), inc0 = st._rwInc; st._rwInc = {}; try { applyReward(st, p, pd.track, pd.lv, sg, false); } finally { const inc = st._rwInc; st._rwInc = inc0; const t = K.map(([k, n], i) => [n, (p[k] || 0) - b0[i] - (inc[k] || 0)]).filter(([, d]) => d > 0).map(([n, d]) => `${n}+${d}`).join(' '); if (t) ent.msg += ` → ${t}`; } return false; } // T53（O-137）先見：選んだ側の報酬
    if (pd.type === 'recur') { if (!recurOpts(p).length) { p.pending.shift(); return false; } if (!recurOpts(p).includes(a.trait)) throw new Error('回帰で選べるのは、強で持っている即時の形質（知的跳躍と回帰を除く）だけです'); p.pending.shift(); recurDo(st, p, pd.strong, a.trait); return false; } // O-227（T71）
    if (pd.type === 'pray') { if (!a.skip) throw new Error('祈願は恩寵を選んで使うか、見送ってください'); p.pending.shift(); return false; } // O-227（T71）手番の終わりの祈願：使わずに手番を終える
    if (pd.type === 'molt') { p.pending.shift(); moltDo(st, p, pd.max, a.skip ? 0 : a.n); return false; } // T51（O-99）脱皮
    if (pd.type === 'cvIncome') { p.pending.shift(); const r = a.res || 'E'; if (!['E', 'G', 'P'].includes(r)) throw new Error('E・G・P から選んでください'); const n = pd.amt ? pd.amt[r] : pd.n; gainRes(p, r, n); if (pd.spore) { p.npN = (p.npN || 0) + 1; p.npGot = p.npGot || { E: 0, G: 0, P: 0 }; p.npGot[r] += n; } log(st, p.id, `${p.name}：${pd.src || '収斂膜'}で${r}+${n}`); return false; } /* T54（O-145）pd.amt＝資源ごとの額（胞子）・npN／npGot は計測用 */ // pd.src＝遊泳膜（T42）
    if (pd.type === 'lYield') { const r = a.res || 'E'; if (!pd.opts.includes(r)) throw new Error(`産出で選べる資源は ${pd.opts.join('/')} です`); p.pending.shift(); gainRes(p, r, pd.n); log(st, p.id, `${p.name}：生命核の産出 ${r}+${pd.n}`); return false; }
    if (pd.type === 'wildColor') { p.pending.shift(); if (!G.TRACKS.includes(a.track)) throw new Error('色を選んでください'); p.wild = a.track; log(st, p.id, `${p.name}：共鳴膜のワイルド色＝${G.TRACK_INFO[a.track].jp}`); return false; }
    if (pd.type === 'reMilestone') {
      const ok = reachedMilestones(p).some(m => m.track === a.track && m.lv === a.lv); if (!ok) throw new Error('到達済みの報酬を選んでください');
      p.pending.shift();
      const strongVer = pd.organ === 'Re3' && pd.strong; const temp = pd.organ === 'Re1' && !pd.strong;
      applyReward(st, p, a.track, a.lv, strongVer, temp || (pd.organ === 'Re3' && !pd.strong));
      if (pd.organ === 'Re3') p.scanDisc += pd.strong ? 2 : 1;
      log(st, p.id, `${p.name}：${G.ORGANS[pd.organ].name}で ${G.TRACK_INFO[a.track].name}Lv${a.lv} の${strongVer ? '強' : '弱'}版を再発動`);
      return false;
    }
    if (pd.type === 'learn') { p.pending.shift(); if (a.skip) { log(st, p.id, `${p.name}：学習を見送り`); return false; } if (a.kind === 'express') ACTIONS.express(st, p, { track: a.track, free: true }); else ACTIONS.mimic(st, p, { effect: a.effect, free: true }); return false; }
    if (pd.type === 'dgBuy') { p.pending.shift(); if (a.skip) return false; ACTIONS.trait(st, p, { trait: a.trait, useL: a.useL, res: a.res, track: a.track, viaDG: pd.disc, weak: a.weak }); return false; } // 2026-11-08：強／弱を選べるように weak を渡す（ユーザー指摘）
    throw new Error('不明な保留');
  };

  // 試し打ちの卓だけ：ほかの人の手番を、何もせずコマを 1 つ使って飛ばす（本物の対局では断る）
  ACTIONS.sitout = function (st, p) { if (!st.trial) throw new Error('試し打ちだけの手です'); if (p.left.AT > 0) p.left.AT -= 1; else if (p.left.W > 0) p.left.W -= 1; else throw new Error('コマが残っていません'); log(st, p.id, `${p.name}：（飛ばす）`); return true; };

  // ---------- 公開API ----------
  const BONUS_OK = { track: 1, breed: 1, organ: 1, scan: 1, convert: 1, reserve: 1, card: 1, stAct: 1, crystal: 1, premium: 1, lCrystal: 1, coopCrystal: 1 };
  function apply(st, action, noSnap) { // noSnap＝巻き戻し用の複製を作らない（O-113・試しの適用 tryApply 専用＝例外のとき状態ごと捨てるので要らない）
    if (st.ended) throw new Error('ゲームは終了しています');
    const pid = action.pid; assertTurn(st, pid); const p = P(st, pid);
    const pd = p.pending[0]; let viaBonus = false;
    if (pd && action.type !== 'resolve' && action.type !== 'freeConv' && action.type !== 'gToE' && action.type !== 'lToRes' && action.type !== 'cheat' && !(pd.type === 'pray' && action.type === 'pray')) {
      if (pd.type === 'bonusAction' && BONUS_OK[action.type]) { action = Object.assign({}, action, { bonus: true }); viaBonus = true; }
      else throw new Error(pd.type === 'bonusAction' ? '追加アクション（排他なしアクション）を今すぐ実行するか見送ってください' : '先に保留中の選択（収入時の振替・遺伝記憶・報酬）を解決してください');
    }
    // 例外時の巻き戻し用スナップショット（log/history/roundStart は複製しない）
    const lg = st.log, hist = st.history, rs = st.roundStart, logLen = lg.length;
    let snap = null; if (!noSnap) { st.log = []; st.history = []; st.roundStart = null; snap = clone(st); st.log = lg; st.history = hist; st.roundStart = rs; }
    try {
      const wasPre = action.type === 'resolve' && !!(pd && pd.pre); // 手番前の保留（収入時）の解決か
      const consumed = ACTIONS[action.type](st, p, action);
      if (p._coop8Due) { p._coop8Due = false; if (RS(p).coop8Gem) addGem(st, p, 'social', 1, `協調${RS(p).coopGemAt || 8}到達`); if (RS(p).coop8Coef) addUpgrade(st, p, '協調8到達'); }
      syncGates(st, p);
      if (wasPre) p.pending.forEach(x => { if (x.pre === undefined) x.pre = true; }); // 手番前の解決から派生した保留（例：遺伝記憶の購入で知性 Lv3★ に到達→報酬の形質）も手番前。v3.101（ユーザー指摘・手番がずれた）：自動進化（syncGates）で生まれる報酬の保留も含めるため syncGates の後に移した
      if (action.type === 'pray' && consumed === false) p.pending.forEach(x => { if (x.pre === undefined) x.pre = true; }); // O-227（T71）：置く前の祈願で生まれた選択は、解決しても手番を進めない
      if (viaBonus) { const i = p.pending.findIndex(x => x.type === 'bonusAction'); if (i >= 0) p.pending.splice(i, 1); }
      if (st.prePhase) preTurn(st); // 収入時の選択の間：済んだら次の人へ・全員済んだら最初の手番へ
      if ((consumed !== false || action.type === 'resolve' || viaBonus) && !wasPre) advanceTurn(st); // 追加アクション（知性Lv4↗）を実行したら手番は次へ（本体のアクションで既にトークンを消費している）。手番前の保留の解決後はそのまま本人の手番（v3.63）
      else if (!p.pending.length && p.left.W + p.left.AT === 0) advanceTurn(st);
      return st;
    } catch (e) { if (snap) { Object.assign(st, snap, { log: lg, history: hist, roundStart: rs }); lg.length = logLen; } throw e; }
  }
  function stripHistory(st) { const h = st.history; st.history = []; const c = clone(st); st.history = h; return c; }
  function undo() { throw new Error('アンドゥはエントリ列（rebuild）で行います'); }
  function undoRound() { throw new Error('アンドゥはエントリ列（rebuild）で行います'); }

  // ---------- エントリ列（セットアップ＋アクション＋アンドゥ）からの再構築 ----------
  function applyEntry(st, e) {
    st._at = e && e.at; // O-48：ログに時刻を付ける
    switch (e.type) {
      case 'species': chooseSpecies(st, e.pid, e.species); return;
      case 'startTrait': chooseStartTrait(st, e.pid, e.trait); return;
      case 'draft': draftCards(st, e.pid, e.cards); return;
      case 'finish': finishSetup(st); return;
      default: { const b = st.phase === 'play' ? st.players.map(q => score(st, q).total) : null, n0 = st.log.length; st._tag = !!b; try { apply(st, e); } finally { st._tag = false; } if (b) tagLog(st, n0, b); delete st._pre; }
    }
  }
  // O-120：その手で出たログの行に、行の人の手の後の点と資源（s）を付け、人ごとに 1 行（その人の act の行・無ければ最初の行）にその手で増えた点（d）を付ける。CSV と画面のログが読む。rebuild（applyEntry）だけが通る＝AI の試しには掛からない
  function snapRow(st, q) { const sc0 = score(st, q); return { t: sc0.total, E: q.E, G: q.G, P: q.P, L: q.L, g: sc0.real, v: sc0.vg, pr: sc0.coef2 ? sc0.cfB : sc0.cf, ma: sc0.coef2 ? sc0.cfC : '' }; }
  function tagLog(st, n0, b) { // O-166：ラウンドの終わりより前の行は、ラウンドの終わりと次の収入の前の値（st._pre）
    const after = {}, done = {}, pre = st._pre; const snapAt = (i, id) => { if (pre && i < pre.n) return pre.s[id]; if (!after[id]) after[id] = snapRow(st, st.players[id]); return after[id]; };
    for (let i = n0; i < st.log.length; i++) { const l = st.log[i], id = l.p; if (id === null || id === undefined || !st.players[id]) continue; l.s = snapAt(i, id); }
    for (let i = n0; i < st.log.length; i++) { const l = st.log[i], id = l.p; if (id === null || id === undefined || !st.players[id] || done[id]) continue; const first = st.log.slice(n0).find(x => x.p === id && x.kind === 'act') || st.log.slice(n0).find(x => x.p === id); first.d = first.s.t - b[id]; done[id] = true; }
  }
  // meta.undoMode: 'free'（誰でも即時）／'approve'（他の参加者全員の undoOk で成立）
  // opts.otherUids(uid) => そのuid以外の参加者uid一覧。opts.oks(entryId) => そのアンドゥ要求に対する承認uid一覧
  function rebuild(meta, entries, opts) { const c = replayCore(meta, opts || {}); entries.forEach(e => c.step(e)); return c.finish(); }
  // 2026-12-25：再生の本体。step＝1 件ずつ足す・finish＝今の状態。戻す（undo）ときに先頭から打ち直さないよう、有効な手 MARK 件ごとの写しを持ち、近い写しから打ち直す
  const MARK = 10;
  const copyState = (s) => { const lg = s.log, hh = s.hist; s.log = []; if (hh) s.hist = []; let c; try { c = clone(s); } finally { s.log = lg; if (hh) s.hist = hh; } c.log = lg.slice(); if (hh) c.hist = hh.slice(); return c; }; // ログと推移の行は足すだけで書き換えないので共有する
  function replayCore(meta, opts) {
    const eff = [], rejected = [], marks = [], chats = [], lens = []; let st = null, playAt = null, pendingUndo = null, undoInfo = null, n = 0;
    const from = (len, keep) => { // 有効な手の先頭 len 件の状態を作る（近い写しから）。keep＝見るだけ（後ろの写しを捨てない）
      if (!keep) while (marks.length && marks[marks.length - 1].n > len) marks.pop();
      const m = keep ? marks.filter(x => x.n <= len).pop() : marks[marks.length - 1]; let s, k = 0, lastRound = 0;
      if (m) { s = copyState(m.st); k = m.n; lastRound = m.round; } else { s = newGame(meta); s.roundStarts = []; }
      for (let i = k; i < len; i++) { applyEntry(s, eff[i]); if (s.round > lastRound) { s.roundStarts.push(i + 1); lastRound = s.round; } }
      s._lr = s.round; // O-40：戻したあとの最初の手を R の頭と誤って記録しないように（「ラウンド頭へ」が戻したあとの 1 手目までしか戻らなかった）
      return s;
    };
    st = from(0);
    const canUndo = (e) => { if (meta.undoMode !== 'approve') return true; const need = opts.otherUids ? opts.otherUids(e.uid) : []; const oks = opts.oks ? opts.oks(e.id) : []; return need.every(u => oks.includes(u)); };
    const step = (e) => {
      const idx = n++;
      if (e.type === 'undo' || e.type === 'undoRound') {
        if (!canUndo(e)) { pendingUndo = e; return; }
        const removed = [];
        if (e.type === 'undo') {
          // pids 指定あり＝要求者の（人間の）席。直前の自分の手まで戻す（間にある AI・他プレイヤーの手も取り消す）。自分の手が無ければ何も戻さない
          const pids = Array.isArray(e.pids) && e.pids.length ? e.pids : null;
          while (eff.length && eff[eff.length - 1].type !== 'finish') { const x = eff.pop(); removed.unshift(x); if (!pids || pids.includes(x.pid)) { if (e.whole && x.type === 'resolve') continue; break; } } // O-40 whole（ローカル・自由のとき UI が付ける）：自分の選択（resolve）はそのもとになった手とまとめて戻す
          if (pids && !removed.some(x => pids.includes(x.pid))) { removed.forEach(x => eff.push(x)); removed.length = 0; }
        } else { const rs = st.roundStarts.length ? st.roundStarts[st.roundStarts.length - 1] : 0; const cut = Math.min(eff.length, rs); removed.push(...eff.slice(cut)); eff.length = cut; }
        undoInfo = { key: e.id || ('local' + idx), uid: e.uid, type: e.type, removed: removed.map(x => ({ pid: x.pid, type: x.type })) };
        if (playAt !== null && eff.length < playAt) playAt = null; st = from(eff.length); pendingUndo = null; return;
      }
      if (e.type === 'chat') { chats.push({ i: st.log.length, r: st.round, pid: e.pid, uid: e.uid, name: e.name, text: String(e.text || '').slice(0, 200), at: e.at }); return; } // 対局中のメモ（状態は変えない・前の版では読み飛ばされる）
      if (e.type === 'undoOk' || e.type === 'undoCancel' || e.type === 'seat') { if (e.type === 'undoCancel') pendingUndo = null; return; }
      try {
        applyEntry(st, e); eff.push(e); lens.length = eff.length - 1; lens.push(st.log.length); if (playAt === null && st.phase !== 'setup') playAt = eff.length; if (st.round > (st.roundStarts.length ? st._lr || 0 : 0)) { if (!st.roundStarts.length || st.roundStarts[st.roundStarts.length - 1] !== eff.length) { if (st.round > (st._lr || 0)) st.roundStarts.push(eff.length); } } st._lr = st.round;
        if (eff.length % MARK === 0) marks.push({ n: eff.length, round: st.round, st: copyState(st) });
      } catch (err) { rejected.push({ entry: e, error: err.message }); }
    };
    const finish = () => { st.pendingUndo = pendingUndo; st.rejected = rejected.slice(); st.effective = eff.length; st.undoInfo = undoInfo; st.chats = chats.slice(); return st; }; // undoInfo＝直近に成立したアンドゥ（巻き込まれた手の通知用）
    return { step, finish, fork: () => { st = copyState(st); }, eff, lens, playAt: () => playAt, at: (len) => from(len, true) };
  }
  // 過去の局面を見るための口：eff＝取り消しを除いた手の列・lens[i]＝i+1 件目までのログの行数・start＝最初の手番の前・at(n)＝n 件目まで打った局面・end＝今の状態
  function timeline(meta, entries, opts) { const c = replayCore(meta, opts || {}); entries.forEach(e => c.step(e)); const end = c.finish(), start = Math.min(c.playAt() === null ? c.eff.length : c.playAt(), c.eff.length); return { eff: c.eff.slice(), lens: c.lens.slice(0, c.eff.length), start, end, at: (n) => { const s = c.at(n); s.pendingUndo = null; s.rejected = []; s.effective = n; s.undoInfo = null; s.chats = []; return s; } }; }
  // 2026-12-25：画面用。前の呼び出しの続きだけを足す（手を打つたびに先頭から再生しない）。結果は rebuild と同じ。卓の設定が変わった・途中の手が変わった・承認待ちのあるアンドゥ（あとからの承認で前の判定が変わる）のときは先頭から
  function replayer() {
    let key = null, seen = [], core = null, last = null;
    const same = (a, b) => a === b || (a.id !== undefined && a.id === b.id);
    return (meta, entries, opts) => {
      if (meta.undoMode === 'approve') { core = null; return rebuild(meta, entries, opts); }
      const k = JSON.stringify(meta); let ok = !!core && k === key && entries.length >= seen.length; for (let i = seen.length - 1; ok && i >= 0; i--) ok = same(seen[i], entries[i]);
      if (ok && entries.length === seen.length) return last;
      if (ok) core.fork(); /* 前に渡した状態は書き換えない */ else { core = replayCore(meta, opts || {}); key = k; seen = []; }
      try { for (let i = seen.length; i < entries.length; i++) core.step(entries[i]); last = core.finish(); } catch (e) { core = null; throw e; }
      seen = entries.slice(); return last;
    };
  }
  // 試しの適用：複製の上で apply して結果の状態を返す（元の st は変えない）。O-113：複製は 1 回だけ（apply の巻き戻し用の複製は作らない）・ラウンドの表 hist は複製せず配列だけ写す（hist の行は足すだけで書き換えないので共有してよい）
  // O-115②：AI の試し用の速い経路。trialBase(st)＝ほかの人の状態を凍らせた写しを 1 回だけ作る（凍った人はそのまま使い回す）。tryFrom(base, a)＝手番の人（a.pid）と共有部だけ写し、ほかの人は凍った写しを共有して apply。ほかの人を書き換えようとしたら凍結で TypeError になるので、丸ごと写す tryApply でやり直す＝結果は tryApply と同じ。返す状態のほかの人は凍ったまま＝評価にだけ使う（ほかの処理に渡す前は bot の thaw で写す）
  function deepFreeze(o) { if (o !== null && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const k in o) deepFreeze(o[k]); } return o; }
  function trialBase(st) { return { st, fz: st.players.map(p => Object.isFrozen(p) ? p : deepFreeze(dc(p))) }; }
  function tryFrom(B, action) { const st = B.st, me = action.pid, s = {}; for (const k in st) { const v = st[k]; if (v === undefined || typeof v === 'function') continue; s[k] = k === 'players' ? st.players.map((p, i) => i === me ? dc(p) : B.fz[i]) : (k === 'log' || k === 'history') ? [] : (k === 'hist' && v) ? v.slice() : dc(v); }
    try { apply(s, action, true); return s; } catch (e) { if (e instanceof TypeError) return tryApply(st, action); throw e; } }
  function tryApply(st, action) { const lg = st.log, hist = st.history, hh = st.hist; st.log = []; st.history = []; if (hh) st.hist = []; let s; try { s = clone(st); } finally { st.log = lg; st.history = hist; if (hh) st.hist = hh; } if (hh) s.hist = hh.slice(); apply(s, action, true); return s; }
  // O-113：AI の候補の下ごしらえ。true＝apply すれば必ず例外になる手（状態を複製する前にはじく）／false＝分からない（今までどおり tryApply で確かめる）。
  // 入れる確かめは「その手の処理で必ず通る支払い・枠の確かめ」で、そこまでに資源・値段が変わらないものだけ。opt.keepE＝E 不足の手を残す（gToE の複合候補が例外の文を見るため）
  function surelyIllegal(st, a, opt) {
    if (st.ended || st.phase !== 'play' || cur(st).id !== a.pid) return true;
    const p = P(st, a.pid); if (!p || p.pending.length) return false; // 保留があると追加アクション扱いで値段が変わることがある＝確かめない
    const R = RS(p), L = (a.useL | 0) > 0 && !!R.noLSub; // 代用払いの廃止：payE／payG は useL>0 で必ず例外
    if (a.type === 'organ') return L; // doOrgan は必ず payE(…, a.useL) を通る
    if (a.type === 'trait') { // ACTIONS.trait：プール → 枠（claimTraitSlot）→ 手番 → payG（G は途中で変わらない）
      if (!G.TRAITS[a.trait]) return false; if (!traitPool(st).includes(a.trait)) return true; if (L) return true;
      if (a.viaDG || a.viaReward) return false;
      if (R.traitShared && a.slot === 'TRT2') return true;
      return !(a.useL | 0) && p.G < traitCost(st, p, a.trait, 0, a.weak).G; }
    if (a.type === 'track' && a.track !== 'star' && G.TRACKS.includes(a.track)) { // ACTIONS.track（星海は別）
      const c = stepCost(p, a.track, a.bonus); if (c === null) return true;
      if (a.steps === 2 || a.steps === 3) return L;
      if (p.lv[a.track] === 5) { const d = lv6PayDef(p, a.track); if (d) return L && !!(d.G || d.E); }
      if (a.pay === 'P' || a.pay === 'G') return false;
      if (L) return true;
      return !(opt && opt.keepE) && !(a.useL | 0) && p.E < c; }
    // O-115③：使用済みの枠（突破の手段を使わない手だけ）・淘汰の P 不足。判定に迷う形は false（通常どおり試す）
    try {
      if (a.type === 'tributeSlot') return usedBlock(st, p, a.slot, false); // どの種別も claimSlot(…, {}) を通るか、その前に止まる
      if (a.type === 'res') { const LF = (R.pu3Launch && organ(p, 'Pu3')) ? R.pu3Launch : R.launchFree; return !a.viaBoost && !a.join && !a.shield && !a.bypassCoop && !a.bypassMimic && (!(a.useL | 0) || !!LF) && usedBlock(st, p, a.slot, false); } // 緊急進出（LF）は claimSlot に生命核を渡さない
      if (a.type === 'mass' && !a.free && !a.second) { const lm = a.kind === 'MB' && a.pay === 'L' && R.massL; if (!lm && !(a.kind === 'MM' && (a.n || 1) > 1) && p.P < massCost(p, a.kind)) return true; return !a.bypassL && !a.bypassCoop && usedBlock(st, p, a.kind, !!lm || a.kind === 'MB'); }
    } catch (e) { return false; }
    return false;
  }
  // claimSlot(st, p, slot, { bodyMass }) が突破の手段（生命核・協調・擬態・2 人目）なしで必ず「使用済み」で止まるか（O-115③）
  function usedBlock(st, p, slot, bodyMass) { const s = G.SLOT_BY_ID[slot]; if (!s || !s.excl || slotUsedBy(st, slot) === undefined) return false; if (bodyMass && p.flags.strong['body5'] && RS(p).bodyAxis !== 'L') return false; if (!p.round.firstDone && organ(p, 'Rh3')) return false; if (p.traitSlotFree && G.TRAIT_SLOTS.includes(slot)) return false; return true; }

  // ---------- 得点 ----------
  function virtualGems(st, p) {
    let n = p.gemsets;
    const tg = RS(st).traitEndGem; if (tg && st.ended) n += Math.floor(p.traits.length / tg); // 試作 traitEndGem：終了時、形質N枚につき祝福+1（知性Lvを問わない）
    const le = RS(st).lEndGem; if (le && st.ended) n += Math.min(le.max, Math.floor(p.L / le.per)); // T6 S2：終了時、保有L per個につき祝福+1（上限）
    const cv = RS(st).lv6Convert; if (cv && st.ended) { const cnt = { body: RS(st).lv6ConvertBodyInv ? (p.lInvested || 0) : p.L, intel: intelCnt6(st, p), social: p.coop, metab: organCountX(p) }; const by = RS(st).lv6ConvertBy || {}; G.TRACKS.forEach(t => { if (p.lv[t] >= 6 && !(RS(st).lv6RealTracks || []).includes(t)) n += lv6N(st, t, cnt, by, cv); }); } // lv6RealTracks の色は endGame で痕跡に／T6 L6-A：Lv6 の色は収集物 cv 個につき祝福+1（lv6ConvertBy で色別に変更可）
    { const SJ = RS(st).star && RS(st).star.top && RS(st).star.top.judge; if (SJ && st.ended && (p.star | 0) >= STAR_MAX) n += SJ; } // T26（O-26）：星海 Lv6 の神の裁定（固定）
    const re2 = organ(p, 'Re2'); let wildLeft = re2 ? (re2.strong ? 99 : 1) : 0;
    if (RS(st).noCombo) return n; // 試作 noCombo（第41部）：宝石コンボを廃止（色の組合せは祝福を生まない）
    st.shared.combos.two.forEach(i => {
      const c = G.COMBOS2[i];
      if (c.every(t => p.gems[t] > 0)) { n += 1; return; }
      if (wildLeft > 0 && re2) { const missing = c.filter(t => p.gems[t] === 0); if (missing.length === 1 && (re2.strong ? missing[0] === p.wild : true)) { n += 1; wildLeft -= 1; } }
    });
    st.shared.combos.three.forEach(i => { if (G.COMBOS3[i].every(t => p.gems[t] > 0)) n += 1; });
    return n;
  }
  function score(st, p) {
    const real = realGems(p), vg = virtualGems(st, p), cf = coef(p), cfB = coefB(p), cfC = coefC(p);
    const R = RS(st); const colors = G.TRACKS.filter(t => p.gems[t] > 0).length;
    const core = R.coef2 ? real * R.gemPt * cfB + vg * R.gemPt * cfC : (real + vg) * R.gemPt * cf, reg = p.regime ? R.regimePt : 0;
    let dev, org;
    if (R.scoreMode === 'mult') { dev = p.traits.length * Math.max(1, colors); org = p.organs.length * Math.min(4, p.coop); } // 掛け算：形質×宝石色数（1〜4）・器官×協調（上限4）
    else { dev = (p.traits.length + p.coop) * R.devPt; org = p.organs.length * R.organPt; }
    return { total: core + dev + org + reg, core, dev, org, reg, real, vg, cf: R.coef2 ? cfC : cf, cfB, cfC, coef2: !!R.coef2, colors, mode: R.scoreMode, gemPt: R.gemPt, devPt: R.devPt, organPt: R.organPt };
  }
  function endGame(st) {
    st.ended = true; st.phase = 'end';
    if (RS(st).endMajorityGem) G.TRACKS.forEach(t => { const mx = Math.max(...st.players.map(p => p.lv[t])); const tops = st.players.filter(p => p.lv[t] === mx); if (tops.length === 1 && mx >= (RS(st).endMajorityMinLv || 2) && !(RS(st).endMajorityNoLv6 && mx >= 6)) addGem(st, tops[0], t, 1, `${G.TRACK_INFO[t].name}の首位（最果ての痕跡）`); }); // 試作 endMajorityGem（第30部 B1）：各色の単独首位に痕跡+1
    { const cv = RS(st).lv6Convert, rt = RS(st).lv6RealTracks || []; if (cv && rt.length) st.players.forEach(p => { const cnt = { body: RS(st).lv6ConvertBodyInv ? (p.lInvested || 0) : p.L, intel: intelCnt6(st, p), social: p.coop, metab: organCountX(p) }; const by = RS(st).lv6ConvertBy || {}; rt.forEach(t => { if (p.lv[t] >= 6) { const k = lv6N(st, t, cnt, by, cv); if (k > 0) addGem(st, p, t, k, `${G.TRACK_INFO[t].name} Lv6 神の裁定`); } }); }); } // 試作 lv6RealTracks
    { const cv = RS(st).lv6Convert, rt = RS(st).lv6RealTracks || []; if (cv) st.players.forEach(p => { const cnt = { body: RS(st).lv6ConvertBodyInv ? (p.lInvested || 0) : p.L, intel: intelCnt6(st, p), social: p.coop, metab: organCountX(p) }; const by = RS(st).lv6ConvertBy || {}; G.TRACKS.forEach(t => { if (p.lv[t] >= 6 && !rt.includes(t)) { const k = lv6N(st, t, cnt, by, cv); if (k > 0) log(st, p.id, `${p.name}：祝福+${k}（${G.TRACK_INFO[t].name} Lv6 神の裁定）`); } }); }); } // O-16（2026-11-12）：終了時の神の裁定の祝福は virtualGems で数えるだけでログに出ていなかった（得点は正しい）
    { const SJ = RS(st).star && RS(st).star.top && RS(st).star.top.judge; if (SJ) st.players.forEach(p => { if ((p.star | 0) >= STAR_MAX) log(st, p.id, `${p.name}：祝福+${SJ}（${G.STAR_NAME} ${starLvText(st, STAR_MAX)} 神の裁定）`); }); } // T26（O-26）
    st.hist = st.hist || []; st.hist.push({ round: st.round + 1, label: '終了', rows: st.players.map(p => Object.assign(summaryRow(st, p), { carry: { E: p.E, G: p.G, P: p.P, L: p.L } })) });
    const rows = st.players.map(p => Object.assign({ pid: p.id, name: p.name }, score(st, p)));
    // O-235（2026-12-25 ユーザー決定・全部のセット）：同点は、手番順の決め方と同じ比べ方＝痕跡の多い人 → 祝福の多い人（結果の表の数＝神の裁定を含む）→ 最終ラウンドの手番が先だった人
    const turnAt = (r) => st.turnOrder.indexOf(r.pid); rows.sort((a, b) => b.total - a.total || b.real - a.real || b.vg - a.vg || turnAt(a) - turnAt(b));
    rows.forEach((r, i) => { const u = rows[i - 1]; if (u && u.total === r.total) r.tie = { with: u.name, why: u.real !== r.real ? `痕跡 ${u.real} 対 ${r.real}` : u.vg !== r.vg ? `祝福 ${u.vg} 対 ${r.vg}` : '最終ラウンドの手番順' }; }); // すぐ上の人と何で分けたか（下の人の行に持つ）
    st.result = rows;
    log(st, null, '=== ゲーム終了 ===', 'round');
    rows.forEach((r, i) => log(st, r.pid, `${i + 1}位 ${r.name}：${r.total}点（${r.coef2 ? `痕跡${r.real}×${r.gemPt !== 1 ? r.gemPt + '×' : ''}繁栄度${r.cfB}＋祝福${r.vg}×${r.gemPt !== 1 ? r.gemPt + '×' : ''}成熟度${r.cfC}` : `痕跡${r.real}+祝福${r.vg} ×${r.gemPt}×${r.cf}`}＝${r.core}${r.dev ? '／発展度' + r.dev : ''}${r.organPt || r.mode === 'mult' ? '／器官' + r.org : ''}${r.reg ? '／体制' + r.reg : ''}）${r.tie ? `・${r.tie.with} と同点（${r.tie.why}）` : ''}`, 'gem'));
  }

  // ---------- 獲得量プレビュー（UI用）：アクションを試し打ちして資源の差分を返す。実行不可なら null ----------
  function previewGain(st, action, o) { // o.noTraitFx＝選ぶ形質の効果を数えない（淘汰(知性)の見込み）
    let s2; if (o && o.noTraitFx) st._noTraitFx = true; try { s2 = tryApply(st, action); } catch (e) { return null; } finally { delete st._noTraitFx; } if (s2) delete s2._noTraitFx;
    const a = st.players[action.pid], b = s2.players[action.pid]; const d = {};
    ['E', 'G', 'P', 'L', 'coop', 'gemsets'].forEach(k => { const v = (b[k] || 0) - (a[k] || 0); if (v) d[k] = v; });
    G.TRACKS.forEach(t => { const v = b.gems[t] - a.gems[t]; if (v) d['gem_' + t] = v; });
    return d;
  }
  function gainText(d) {
    if (!d) return '';
    const jp = { E: 'E', G: 'G', P: 'P', L: '生命核', coop: '協調', gemsets: '祝福' };
    const parts = Object.entries(d).filter(([k]) => !k.startsWith('gem_')).map(([k, v]) => `${jp[k] || k}${v > 0 ? '+' : ''}${v}`);
    { const gsum = G.TRACKS.reduce((a, t) => a + (d['gem_' + t] || 0), 0); if (gsum) parts.push(`痕跡+${gsum}`); } // 2026-10-28 色の廃止：合計で表示
    return parts.join(' ');
  }
  // 数値セット連動の説明文（ツールチップ用。静的な TIPS の代わり）
  function noLateTxt(st, t) { if (RS(st).organLateFee !== 0 || typeof t !== 'string') return t; return t.replace(/と追随の代償/g, '').replace(/（追随の代償なし・/g, '（').replace(/（追随の代償なし）|・追随の代償なし|（追随は代償込み）|・追随の代償込み/g, '').replace(/＋追随の代償なし/g, ''); } // T25（O-23）：後追い料なし＝「追随の代償」の文言を落とす
  function slotTip(st, id) { const R = RS(st), t = noLateTxt(st, slotTip0(st, id)); return R.massRetMetab && !R.actTip2 && ['MB', 'MI', 'MS', 'MM'].includes(id) ? `${t}。実行したあと P が${retForm(st)} 返る（先に全額を払う）` : t; } // O-37
  function slotTip0(st, id) {
    const R = RS(st); const cb = R.coopMode === 'spend' ? `協調1個を払うと この枠の資源+${R.coopSpendGain || 3}（1回1個まで）` : R.coopMode === 'half' ? `協調加算＝＋協調数の半分（切り捨て${R.coopBonusCap !== undefined ? `・上限+${Math.floor(R.coopBonusCap / 2)}` : ''}）` : R.coopMode === 'tier' ? `協調加算＝協調1〜3で+1・4〜7で+2・8で+3${R.coopBonusSlots ? '（' + R.coopBonusSlots.map(x => G.SLOT_BY_ID[x].name).join('・') + 'のみ）' : ''}` : R.coopBonusCap !== undefined ? `協調加算＝＋協調数（上限+${R.coopBonusCap}）` : '協調加算＝＋協調数';
    const byp0 = R.launchFree ? `使用済みは協調進出（協調${R.bypassCoopCost || 2}）で突破可` : `使用済みは緊急進出（生命核1）${st.ext === 'x1' ? `・協調進出（協調${R.bypassCoopCost || 2}）` : ''}で突破可`; const byp = (R.launchFree ? `空いている枠なら緊急進出（生命核1）で獲得量${R.launchFree}倍。` : '') + byp0 + (R.launchMul ? `（獲得量${R.launchMul}倍）` : ''); // T18：緊急進出＝空き枠で 3 倍・後乗りは協調進出だけ // T12：発進は獲得量 2 倍（資源枠のみ）
    const bypM = R.bypassCoopWide && st.ext === 'x1' ? `。使用済みは協調進出（協調${R.bypassCoopCost || 2}）で突破可` : '';
    const m = {
      E5: `熱源吸収：E+${slotAmt(st, 'E5').E}。${cb}。${byp}`, G3: `配列解析：G+${slotAmt(st, 'G3').G}。${cb}。${byp}`, P8: `個体培養：P+${R.p8 || 8}。${cb}。${byp}`,
      EG: R.herd ? `群体同期：P${R.herdCost || 6}を払って E+${slotAmt(st, 'EG').E}＋協調+${R.herdCoop || 1}。${cb}。${byp}` : `群体同期：E+${sc(st, 2)}＋P${sc(st, 10)}ごとに+${sc(st, 1)}E。${cb}。${byp}`,
      GG: R.herd ? `群体融合：P${R.herdCost || 6}を払って G+${slotAmt(st, 'GG').G}＋協調+${R.herdCoop || 1}。${cb}。${byp}` : `群体融合：G+${sc(st, 1)}＋P${sc(st, 10)}ごとに+${sc(st, 1)}G。${cb}。${byp}`,
      ALL: `資源合成：E+${slotAmt(st, 'ALL').E} G+${slotAmt(st, 'ALL').G} P+${slotAmt(st, 'ALL').P}。${cb}（資源を選ぶ）。${byp}`, PB: R.pbG === 0 ? `自己複製：P+${pbBase(st)}${R.pbBodyLv ? `＋身体 Lv×${R.pbBodyLv}（倍率は ${pbBase(st)} だけに掛かる）` : ''}（払いなし・協調加算なし）。${R.pbLaunch ? byp : byp0}${R.joinNow ? '' : '（自由行動は対象外）'}` : `自己複製：G${sc(st, 2)}→P+${pbGain(st)}（全翻訳で割引）${R.pbCoop ? '。' + cb : ''}。${byp0}${R.joinNow ? '' : '（自由行動は対象外）'}`, // 2026-11-05 Pブーストも緊急発進・協調発進の対象に
      MB: `淘汰(身体)：P${R.massCost}${R.massMin.body ? `（下限${R.massMin.body}）` : ''}→${R.massBodyL ? `生命核+${R.massBodyL}・` : ''}痕跡+${R.massBodyGem || 1}。${R.bodyAxis === 'L' ? '誰でもP→痕跡の出口' : '身体Lv4/5で軽減'}${bypM}`,
      MI: `淘汰(知性)：P${R.massCost}→${R.basicMax ? '基本形質' : `G${R.miMaxCost || 4}以下の形質`}${R.miMaxCost ? (R.miCount || 1) + '種' : 'を異なる2種'}（無料）${bypM}`, MS: `淘汰(社会)：P${R.msCost || R.massCost}→協調+${R.msCoop !== undefined ? R.msCoop : (st.ext === 'x1' ? 3 : 2)}${bypM}`, MM: `淘汰(代謝)：P${R.mmCost || R.massCost}→${R.mmLv ? mmForm(st).E + ' ' + mmForm(st).G : `E+${R.mmGain || sc(st, 10)} G+${R.mmGain || sc(st, 10)}`}${bypM}`, // O-37：mmLv の式
      MIM: `模倣：G${R.mimicCost || 4}を払い、自分を含む誰かが到達済みの Lv2／Lv3★ の !即時効果（G+${sc(st, 3)}／P+${sc(st, 6)}／P+${sc(st, 10)}／E+${sc(st, 8)}／自由行動+1）を1つ受け取る。◆生命核の L+1 と ∞恒久・手収入は対象外。1ラウンド1人`,
      EXP: `発現：G${R.expressCost || 10}を払い、痕跡+1（先駆なし・トラックは進まない）。1ラウンド1人${bypM}`,
      TRT: R.traitShared ? '形質獲得：共用（排他なし）。形質プールのカードをクリック。先駆＝強・追随＝弱。' + (R.traitHalfFloor ? 'コストの下限＝元コストの半分（切上）' : '') : '形質獲得：形質プールのカードをクリック（1ラウンド1人）',
      AMP: R.amplify ? `増幅：E${R.amplify.E || 0} を払い、器官1つの効果を以後2倍（1人1回・ワーカー）。対象＝${ampTargetText(st)}。持っている器官に使うほか、形成のときに「形成と同時に増幅」を選べば手番1つで済む` : '', BST: R.burst ? `急速形成：同じ系統の器官を 2〜${R.burst.max || 3} 枚、形態の順に続けて形成（${R.burstMul ? `1 枚目は 1 枚の額・2 枚目から ${R.burstMul} 倍` : `${R.organCumulative ? (R.burstFirstDiff ? '1 枚目は通常どおり〔形成済みの続きなら差額〕・2 枚目からは定価' : '各々の定価（差額払いにならない）') : '各々の値段'}と追随の代償`}・形成時効果あり・ワーカー 1）。系統完成を 1 手で` : '', TRT2: `形質獲得（割増枠）：通常コスト＋E${st.round}`, GEM: R.tribute && R.tribute.flatG ? `献上（遺伝子）：G${sc(st, R.tribute.flatG)}→${tribOutText(st, 'G')}。${R.tributeOnceGame ? '' : '共用・'}${tribLimitText(st)}${R.intelRewards === 'learn' ? '（研究で何度でも）' : ''}` : `宝石セット：G(${sc(st, 10)}−形質数×${sc(st, 1)}・下限${sc(st, 5)}${R.gemsetEscalate ? '・購入ごとに+' + R.gemsetEscalate : ''})→祝福+1（自分専用）${R.gemsetShared ? '。共用（排他なし）' : '。1ラウンド1人'}`,
      TE: R.tribute ? `恩寵枠（エネルギー）：E${sc(st, R.tribute.slots.TE.E)}→祝福+1。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TP: R.tribute ? `恩寵枠（個体数）：P${sc(st, R.tribute.slots.TP.P)}→祝福+1。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TR: R.tribute ? `恩寵枠（宝石）：E${sc(st, R.tribute.slots.TR.E)}+P${sc(st, R.tribute.slots.TR.P)}→痕跡+1（先駆なし）。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '',
      TO: R.tribute && R.toLineage ? `器官の恩寵：系統 1 つを、${R.organCumulative ? '1 段目の定価 1 回' : `E${(R.organCost || G.ORGAN_COST)[0][0]}+G${(R.organCost || G.ORGAN_COST)[0][1]} を 1 回払う`}だけで 3 段目まで形成（追随の代償なし・形成時効果あり・系統完成も判定。既に 1〜2 枚持つ系統にも使え、払うのは ${R.organCumulative ? '1 段目の定価' : `E${(R.organCost || G.ORGAN_COST)[0][0]}+G${(R.organCost || G.ORGAN_COST)[0][1]}`} 1 回）。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : R.tribute ? `器官の恩寵：器官の場から器官1枚を無料で形成（追随の代償なし・形成時効果あり・系統内は形態の順）。同じ手番にもう1枚を半額で形成してよい。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TT: R.tribute ? `形質の恩寵：G${sc(st, (R.tribute.slots.TT || {}).G || 0)}を払い、形質プールから形質を${(R.tribute.slots.TT || {}).n || 2}枚まで無料で取得（強が残っていれば強）。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TA: R.tribute ? `錬金：手持ちの宝石の色を${(R.tribute.slots.TA || {}).n || 2}個まで替える（コンボ・審判は替えた後の色で数える）。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TB: R.tribute ? `神の加護：置いたとき資源枠1つをその場で実行（使用済みでも可・埋まらない・獲得量${(R.tribute.slots.TB || {}).mul || 2}倍${(R.tribute.slots.TB || {}).instantVg && R.finalSlotVg && !R.finalSlotVg.noBoost ? '・最終ラウンドの祝福+1 も付く' : ''}）。さらにワーカーを置いたこのラウンドの残りの手番、自分の資源枠（占有盤の資源獲得）の獲得量が${(R.tribute.slots.TB || {}).mul || 2}倍（協調加算とコストはそのまま）。${(R.tribute.slots.TB || {}).lockBypass ? 'このあとこのラウンドは緊急進出・協調進出はできない。' : ''}先に置くほど強い。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TJ: R.tribute ? `進化の恩寵：進化を${(R.tribute.slots.TJ || {}).n || 2}回（同じトラックでも別でも）、E で払う分から合計 E${sc(st, (R.tribute.slots.TJ || {}).disc || 0)}引く（E の支払いがない段には効かない）。ワーカー必須・報酬は通常どおり。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TAL: R.tribute && (R.tribute.slots.TAL || {}).pair ? `祭壇の恩寵：祭壇の手を 1 回、半額で払う（${R.altar ? ALTAR_KEYS.filter(k => R.altar.cost[k] !== undefined).map(k => (k === 'coop' ? '協調' : k === 'L' ? '生命核' : k) + Math.ceil(R.altar.cost[k] / 2)).join('／') : ''}）。払える口は通常の祭壇の手と同じ（${R.altarDouble ? (R.altarDouble.adjacent ? '隣り合う 2 口まで' : '2 口まで') : '1 口'}・1 口でもよい）。報酬は通常の祭壇と同じ（その個数目の祝福）。祭壇の手の回数には数えない。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : R.tribute ? `祭壇の恩寵：自分の祭壇の、まだ払っていない払い口 1 つを半額で払う（${R.altar ? ALTAR_KEYS.filter(k => R.altar.cost[k] !== undefined).map(k => (k === 'coop' ? '協調' : k === 'L' ? '生命核' : k) + Math.ceil(R.altar.cost[k] / 2)).join('／') : ''}）。報酬は通常の祭壇と同じ（その個数目の祝福）。祭壇の手の回数には数えない。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TLF: R.tribute ? `命の恩寵：生命核+${((R.tribute.slots || {}).TLF || {}).L || 3}（払いなし）。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '', TBR: R.tribute && btR(R).both && R.breedTrib.normal ? `繁殖の恩寵：繁殖を${breedTribJp(R)}${/\d$/.test(breedTribJp(R)) ? ' ' : ''}で進める。P${breedTribCost(R, 'P', 0)} で 1 段・生命核${breedTribCost(R, 'L')} で 1 段（段数は通常の繁殖と同じ）。通常の繁殖とは別。ワーカー必須。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` /* O-75（2026-11-20 ユーザー）：誰にでも当てはまることだけ。増殖暴走の例外は選択欄の付記に持ち主だけ 1 行（ui.js） */ : R.tribute && btR(R).both ? `繁殖の恩寵：繁殖を${breedTribJp(R)}${/\d$/.test(breedTribJp(R)) ? ' ' : ''}で進める。P${breedTribCost(R, 'P', 0)} で 1 段・生命核${breedTribCost(R, 'L')} で 1 段。${R.breedTrib.normal ? `段数と割引は通常の繁殖と同じ（増殖暴走の強なら P の段・生命核の段をそれぞれ 2 段まで＝最大 4 段。増殖暴走の弱（または無し）のときは P の段・生命核の段がそれぞれ 1 段まで（合わせて 2 段）。${R.mbBreedDiscWeak !== undefined ? `増殖暴走の弱なら P の 1 段は P${Math.ceil(Math.max(sc(st, 10), R.breed[0] - R.mbBreedDiscWeak) * btR(R).num / btR(R).den)}＝（定価 ${R.breed[0]} − 弱の割引 ${R.mbBreedDiscWeak}）の ${btR(R).num}/${btR(R).den}・生命核の段に割引なし` : '弱なら P の段が割引後の 2/3'}）。残りの段を超えない` /* O-72（2026-11-20 ユーザー）：増殖暴走の弱のときの額を付記に */ : '片方だけでも両方（2 段）でもよい（残りが 1 段なら片方だけ）'}。通常の繁殖とは別（同じラウンドに通常の繁殖もできる）。ワーカー必須。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : R.tribute ? `繁殖の恩寵：繁殖を 1 段進める。値段はその段の定価の半額（P${Math.ceil(R.breed[0] / 2)}${R.breedL ? ` または生命核${Math.ceil(R.breedL / 2)}` : ''}）。通常の繁殖とは別（同じラウンドに通常の繁殖もできる）。ワーカー必須。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '',
      TST: R.tribute && (R.tribute.slots || {}).TST ? `星の恩寵：${G.STAR_NAME}を 1 段進める。着く段の${G.STAR_CARD_NAME}の 2 種のうち好きな 1 種だけを定価で払う（Lv6 にも入れる・報酬と先駆は普段どおり）。ワーカー必須。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '',
      TCU: R.tribute && (R.tribute.slots || {}).TCU ? `淘汰の恩寵：P${R.tribute.slots.TCU.P || 100} を払い、異なる淘汰 ${R.tribute.slots.TCU.n || 2} 種を続けて行う（淘汰の枠には入らない＝使用済みでも・このラウンドに打った種類でもよい・2 人目の払いなし。値引きの札は効かない。代謝の P の返り・消化核は回数ぶん）。ラウンド${R.tribute.openRound || 6}から・1ラウンド1人` : '',
      BRD: R.coef2 ? `繁殖：${R.breed.map((c, i) => `P${c}→×${(R.coef2.breedBase || 3) + i + 1}`).join('／')}（繁栄度＝痕跡に掛ける）${R.breedL ? `。生命核${R.breedL}でも払える（身体の投入回数に数える）` : ''}${R.mbMode === 'multi' ? '。P 払いの段と生命核払いの段を同時に行ってよい（それぞれ 1 段・増殖暴走の強で 2 段）' : ''}` : `繁殖：P${R.breed[0]}→×4／P${R.breed[1]}→×5${R.breedL ? `。生命核${R.breedL}でも払える（身体の投入回数に数える）` : ''}。係数の上限×7`,
      ORG: `器官形成：器官の場のカードをクリック。コスト${(R.organCost || G.ORGAN_COST).map(c => c[0] + 'E+' + c[1] + 'G').join('／')}${R.organCostBy ? Object.entries(R.organCostBy).map(([l, arr]) => `・${G.LINEAGES[l]}は${arr.map(c => c[0] + 'E+' + c[1] + 'G').join('／')}`).join('') : ''}${R.organSameEffect ? (R.organLateFee === 0 ? '（効果は先駆も追随も同じ）' : `（効果は先駆も追随も同じ・追随は +${sc(st, R.organLateFee || 1)}E）`) : `（弱はG0${R.organEscalate ? '・所持' + R.organEscalate + '枚ごとに+1E' : ''}）`}${R.organExcl ? '・各カード1ラウンド1人' : '・共用（何人でも）'}`,
      SCAN: `探索：E${sc(st, 5)}→他プレイヤーの最高Lv×${sc(st, 2)}の資源（身体=P／知性=G／社会=協調${R.scanCoop !== undefined ? '〔+' + R.scanCoop + 'のみ〕' : ''}／代謝=E）`,
      TRK: R.lv6Pay && (R.maxLv || 5) >= 6 ? `進化：E ${R.step.slice(1, 5).join('／')}（Lv2〜Lv5 に上がる額）${R.bodyStep ? '・身体は ' + R.bodyStep.slice(1, 5).join('／') : ''}。Lv6 は E でなくそのトラックの資源で払う（${G.TRACKS.map(t => G.TRACK_INFO[t].name.split('・')[0] + ' ' + lv6CostText(st, t)).join('／')}）。素材が臨界に達すると自動で上がる` : `進化：E ${R.step.slice(1).join('／')}（Lv2→3→4→5→6）${R.bodyStep ? '・身体は ' + R.bodyStep.slice(1).join('／') : ''}。素材が臨界に達すると自動で上がる`, // O-127：Lv6 はトラックの資源で払う（lv6Pay）ので E は Lv5 まで
      ADP: `適応進化：生命核1→Lv1のトラックを+1（ワーカー必須）${R.bodyAxis === 'L' ? '。身体の投入回数に数える' : ''}`, CNV: `資源変換：E${sc(st, 2)}→G${sc(st, 1)}／G${sc(st, 2)}→E${sc(st, 1)}／P${sc(st, 8)}→E${sc(st, 3)}／P${sc(st, 8)}→G${sc(st, 2)}（1アクション1種類・回数自由）`, RSV: `予備動員：無料で E+${R.reserveE || 2} または G+${R.reserveG || 1}`,
    };
    if (R.actTip2) { // O-199（2026-12-07 ユーザー承認・設計の判断）：アクションの札の文＝設計の注釈・操作の言葉・ワーカーの言葉を外す・「獲得量」・「Lv 1 つにつき」の形（細目は design 7.1〜7.4 の表の下とルールブック）
      const cbT = (r) => R.coopMode ? '' : `（協調 1 つにつき ${r}+1）`, cbS = R.coopMode ? '' : '（協調 1 つにつき +1）', oc = (R.organCost || G.ORGAN_COST)[0];
      const ret = R.massRetMetab && R.lvTimes ? `。そのあと、代謝 Lv 1 つにつき P+${R.massRetMetab} が返る` : '';
      const A = {
        E5: `熱源吸収：E+${slotAmt(st, 'E5').E}${cbS}`, G3: `配列解析：G+${slotAmt(st, 'G3').G}${cbS}`, P8: `個体培養：P+${R.p8 || 8}${cbS}`,
        EG: R.herd ? `群体同期：P${R.herdCost || 6} を払い、E+${slotAmt(st, 'EG').E}・協調+${R.herdCoop || 1}${cbT('E')}` : null,
        GG: R.herd ? `群体融合：P${R.herdCost || 6} を払い、G+${slotAmt(st, 'GG').G}・協調+${R.herdCoop || 1}${cbT('G')}` : null,
        ALL: `資源合成：E+${slotAmt(st, 'ALL').E}・G+${slotAmt(st, 'ALL').G}・P+${slotAmt(st, 'ALL').P}${R.coopMode ? '' : '（協調 1 つにつき、選んだ資源 +1）'}`,
        PB: R.pbG === 0 && R.pbBodyLv ? `自己複製：P+${pbBase(st)}（身体 Lv 1 つにつき +${R.pbBodyLv}。倍になるのは ${pbBase(st)} だけ・協調加算なし）` : null,
        MB: R.massBodyL ? `淘汰(身体)：P${R.massCost} を払い、生命核+${R.massBodyL}・痕跡+${R.massBodyGem || 1}${ret}` : null,
        MI: R.basicMax ? `淘汰(知性)：P${R.massCost} を払い、基本形質を ${R.miCount || 2} 枚 無料で取る${ret}` : null,
        MS: `淘汰(社会)：P${R.msCost || R.massCost} を払い、協調+${R.msCoop !== undefined ? R.msCoop : 3}${ret}`,
        MM: R.mmLv && R.lvTimes ? `淘汰(代謝)：P${R.mmCost || R.massCost} を払い、E+${(R.mmGain || sc(st, 10)) - R.mmLv}（身体 Lv 1 つにつき +${R.mmLv}）・G+${(R.mmGain || sc(st, 10)) - R.mmLv}（知性 Lv 1 つにつき +${R.mmLv}）${ret}` : null,
        BRD: R.coef2 && R.breedL && R.breed.every(c => c === R.breed[0]) ? `繁殖：P${R.breed[0]} か生命核 ${R.breedL} を払い、繁栄度を 1 段上げる（×${R.coef2.breedBase || 3} から ×${(R.coef2.breedBase || 3) + R.breed.length} まで・痕跡に掛ける）${R.mbMode === 'multi' ? '。P の段と生命核の段は 1 段ずつ同時にしてよい' : ''}` : null,
        TRT: R.traitShared && R.traitChoice ? '形質獲得：形質プールの札を 1 枚取る（札の G を払う）。強は各 1 枚だけ・弱は何枚でも（強が残っていても弱を選べる）。何人でも置ける' : null,
        ORG: !R.organExcl && R.organSameEffect ? `器官形成：器官の場の札を 1 枚形成する（E${oc[0]}+G${oc[1]}）。何人でも置ける` : null,
        BST: R.burst && R.burstMul ? `急速形成：同じ系統の器官を 2〜${R.burst.max || 3} 枚、続けて形成する（1 枚目は E${oc[0]}+G${oc[1]}・2 枚目から ${R.burstMul} 倍の額・即時の効果も起きる）` : null,
        GTH: R.gather ? `採集：E+${R.gather.E}・G+${R.gather.G}・P+${R.gather.P}・協調+${R.gather.coop}（P${R.gather.coopCostP || 0} を払う）のどれか 1 つ` : null,
      };
      if (A[id]) return A[id];
    }
    if (R.tribTip2 && R.tribute && m[id] && G.SLOT_BY_ID[id] && G.SLOT_BY_ID[id].group === 'trib') { // O-198（2026-12-07 ユーザー承認・設計の判断）：「ラウンド5から・1ラウンド1人」は恩寵の見出しに 1 回・「ワーカー必須」は外す・神の加護／器官／淘汰／進化の文を短く（細目は design 13.2 とルールブックの補足）
      const TS = R.tribute.slots || {}, oc = (R.organCost || G.ORGAN_COST)[0];
      if (id === 'TB' && TS.TB) return `神の加護：資源枠 1 つをその場で使う（使用済みでも・獲得量 ${TS.TB.mul || 2} 倍）。このラウンドの残りの手番、自分の資源枠の獲得量 ${TS.TB.mul || 2} 倍`;
      if (id === 'TO' && R.toLineage && !R.organCumulative) return `器官の恩寵：E${oc[0]}+G${oc[1]} を 1 回払って、系統 1 つを 3 枚目まで形成する（1〜2 枚持っている系統にも使える・即時の効果も起きる）`;
      if (id === 'TCU' && TS.TCU) return `淘汰の恩寵：P${TS.TCU.P || 100} を払い、ちがう種類の淘汰を ${TS.TCU.n || 2} 回続けて行う（使用済みの淘汰も使える）`;
      if (id === 'TJ' && TS.TJ) return `進化の恩寵：進化を ${TS.TJ.min ? TS.TJ.min + '〜' : ''}${TS.TJ.n || 2} 回（同じトラックでも別でも）、E で払う分から合計 E${sc(st, TS.TJ.disc || 0)} 引く（E の払いがない段には効かない）。報酬は通常どおり`;
      if (id === 'TBR') return m[id].replace(/生命核(\d)/g, '生命核 $1').replace(/。?ワーカー必須(?=。|$)/, '').replace(/。?ラウンド\d+から・1ラウンド1人$/, '');
      return m[id].replace(/。?ワーカー必須(?=。|$)/, '').replace(/。?ラウンド\d+から・1ラウンド1人$/, '');
    }
    return m[id] || (G.SLOT_BY_ID[id] ? G.SLOT_BY_ID[id].text : '');
  }

  // 種族の表示文（speciesMod を反映）
  function speciesInfo(st, id) {
    const sp = G.SPECIES[id]; const mod = (RS(st).speciesMod || {})[id] || {}; const stock = mod.stock || sp.stock;
    let passive = sp.passive, hint = sp.hint;
    if (id === 'manta' && mod.stock) { const pP = mod.mantaP !== undefined ? mod.mantaP : 10, iE = mod.mantaIncE !== undefined ? mod.mantaIncE : 1; passive = [pP ? `P+${pP}` : null, iE ? `E収入+${iE}（恒久）` : null].filter(Boolean).join(' ＋ ') || '初期資源が多い（何にでも伸ばせる）'; hint = '初期資源が全種類多く、最初の手番から形質・器官・進化のどれにも手が届く。何にでも伸ばせる万能型。'; } const type = (id === 'manta' && mod.stock) ? '万能' : sp.type;
    if (id === 'ant' && mod.coop !== undefined) passive = `協調${mod.coop}でスタート`;
    if (id === 'arm' && RS(st).armTraitMax) passive = RS(st).basicMax ? (RS(st).armFxR1 ? '場にある基本形質 1 枚を強で取得済みでスタート（取得時の効果は R1 の収入のときに起こす）' : '場にある基本形質（取得時に効果が出るものを除く）1 枚を強で取得済みでスタート') : `コストG${RS(st).armTraitMax}以下の形質1枚を取得済みでスタート`; // T55（O-147）
    if (RS(st).spTip2) { const SP2 = { // O-200（2026-12-07 ユーザー承認・設計の判断）：種族の札の文＝「開始時、」・紹介から専門の言葉（★・先駆）と合わない言い方を外す（値は今のまま）
      wing: ['開始時、身体 Lv2', '身体トラックが 1 段先から始まる。身体を急いで伸ばす速攻向き'],
      arm: RS(st).basicMax && RS(st).armFxR1 ? ['開始時、場の基本形質 1 枚を強で取る（即時の効果は R1 の収入時に起こす）', '形質を 1 枚持って始まる。形質集めと知性トラックに向く'] : null,
      ant: mod.coop !== undefined ? [`開始時、協調+${mod.coop}`, `協調を ${mod.coop} 持って始まり、最初から協調加算が効く。クセが少なく扱いやすい`] : null,
      manta: /^初期資源/.test(passive) ? ['開始時の資源が多い', '資源を多く持って始まり、最初の手番から形質・器官・進化のどれにも手が届く万能型'] : null }[id];
      if (SP2) { passive = SP2[0]; hint = SP2[1]; } }
    const ss = (RS(st).speciesStart || {})[id] || null; // T43（O-78）：初期の痕跡・祝福（あれば手番値は出さない）
    return { name: sp.name, type, order: sp.order, stock: { E: stock.E, G: stock.G, P: stock.P }, L: mod.L || 0, passive, hint, gem: ss ? ss.gem || 0 : null, bless: ss ? ss.bless || 0 : null };
  }

  // ---------- 表示文（数値セット連動） ----------
  // 2026-10-29：p（見ている人）を渡すと、形質・器官・報酬による割引を反映した「その人の実際のコスト」を表示する（基準値と違うときは「（軽減後）」）
  function slotText(st, id, p) { return noLateTxt(st, slotText0(st, id, p)); }
  function slotText0(st, id, p) {
    const R = RS(st); const s = G.SLOT_BY_ID[id]; if (!s) return '';
    const eff = (base, mine) => (p && mine !== null && mine !== undefined && mine !== base) ? `${mine}（軽減後）` : String(base);
    const mass = (kind) => eff(kind === 'MM' && R.mmCost ? R.mmCost : kind === 'MS' && R.msCost ? R.msCost : R.massCost, p ? massCost(p, kind) : null);
    const rt = p ? (massRet(p) ? `・P+${massRet(p)} が返る` : '') : R.massRetMetab ? `・P が${retForm(st)} 返る` : ''; // O-37：淘汰 4 種のあと返る P（いまの自分の代謝 Lv）
    if (id === 'MB') return `P${mass('MB')} → ${R.massBodyL ? `生命核+${R.massBodyL}・` : ''}痕跡+${R.massBodyGem || 1}${rt}`; // O-83：数値セットの値から（T42 から痕跡+2 なのに +1 と出ていた）
    if (id === 'MI') return (R.basicMax ? `P${mass('MI')} → 基本形質${R.miCount || 2}種` : R.miMaxCost ? `P${mass('MI')} → G${R.miMaxCost}以下の形質${R.miCount || 2}種` : `P${mass('MI')} → G4以下の形質を異なる2種`) + rt;
    if (id === 'MS') return `P${mass('MS')} → 協調+${R.msCoop !== undefined ? R.msCoop : (st.ext === 'x1' ? 3 : 2)}${rt}`;
    if (id === 'MM') { const g = p && (R.mmLv || R.mmLvMetab) ? mmGainOf(p) : { E: R.mmGain || sc(st, 10), G: R.mmGain || sc(st, 10) }; return !p && R.mmLv ? `P${mass('MM')} → ${mmForm(st).E} ${mmForm(st).G}${rt}` : `P${mass('MM')} → E+${g.E} G+${g.G}${rt}`; } // O-37：mmLv はいまの自分の量 // T18：mmGain（v3.96 で短文も）
    if (id === 'RST') return `強の値段＋E${(R.restore || {}).E || 0} → 取られた強の形質を強の効果で（1人1回）`;
    if (id === 'AMP') return `E${(R.amplify || {}).E || 0} → 器官1つ（${(R.amplify || {}).organs ? '数の効果を持つ器官' : ampTargetText(st)}）の効果を以後2倍（1人1回）`;
    if (R.actTip2 && id === 'BST' && R.burstMul) return `同じ系統の器官を 2〜${(R.burst || {}).max || 3} 枚続けて形成（1 枚目は 1 枚の額・2 枚目から ${R.burstMul} 倍）`;
    if (id === 'BST') return `同じ系統の器官を 2〜${(R.burst || {}).max || 3} 枚続けて形成（${R.burstMul ? `1 枚目は 1 枚の額・2 枚目から ${R.burstMul} 倍` : R.organCumulative ? (R.burstFirstDiff ? '1 枚目は通常どおり・2 枚目から定価' : '各々の定価（差額にならない）') : '各々の値段'}・ワーカー 1）`;
    if (id === 'PASS') return '何も得ない（置ける場所が無いときに）';
    if (R.actTip2 && id === 'GTH') { const g = R.gather || {}; return `E${g.E}／G${g.G}／P${g.P} のどれか1つ、または P${g.coopCostP || 0}→協調+${g.coop}`; }
    if (id === 'GTH') { const g = R.gather || {}; return `E${g.E}／G${g.G}／P${g.P} のどれか1つ、または P${g.coopCostP || 0}→協調+${g.coop}（弱い資源・置ける場所が無いときに）`; }
    if (id === 'GEM') return R.tribute && R.tribute.flatG ? `G${sc(st, R.tribute.flatG)} → ${tribOutText(st, 'G')}${R.tributeOnceGame ? '' : `（共用・${tribLimitText(st)}）`}` : `G(${sc(st, 10)}−形質数×${sc(st, 1)}・下限${sc(st, 5)}${R.gemsetEscalate ? '・購入ごとに+' + R.gemsetEscalate : ''}) → 祝福+1${R.gemsetShared ? '（共用）' : ''}`;
    if (id === 'TE' && R.tribute) return `E${sc(st, R.tribute.slots.TE.E)} → 祝福+1`; if (id === 'TJ' && R.tribute && (R.tribute.slots.TJ || {}).min) return `進化${R.tribute.slots.TJ.min}〜${R.tribute.slots.TJ.n || 2}回・E の支払い −E${sc(st, R.tribute.slots.TJ.disc || 0)}`; if (id === 'TP' && R.tribute) return `P${sc(st, R.tribute.slots.TP.P)} → 祝福+1`; if (id === 'TR' && R.tribute) return `E${sc(st, R.tribute.slots.TR.E)}+P${sc(st, R.tribute.slots.TR.P)} → 痕跡+1`;
    if (id === 'TO' && R.tribute && R.tribTip2 && R.toLineage && !R.organCumulative) return `E${(R.organCost || G.ORGAN_COST)[0][0]}+G${(R.organCost || G.ORGAN_COST)[0][1]} を 1 回払って、系統 1 つを 3 枚目まで`; if (id === 'TO' && R.tribute) return R.toLineage ? (R.organCumulative ? '系統 1 つを 1 段目の定価で 3 段目まで' : `E${(R.organCost || G.ORGAN_COST)[0][0]}+G${(R.organCost || G.ORGAN_COST)[0][1]} を 1 回払って、系統 1 つを 3 段目まで`) : '器官1枚を無料（＋もう1枚を半額）'; if (id === 'TT' && R.tribute) return `G${sc(st, (R.tribute.slots.TT || {}).G || 0)} → 形質${(R.tribute.slots.TT || {}).n || 2}枚まで無料`; if (id === 'TA' && R.tribute) return `宝石の色を${(R.tribute.slots.TA || {}).n || 2}個まで替える`; if (id === 'TAL' && R.tribute && (R.tribute.slots.TAL || {}).pair) { const A = R.altar ? R.altar.cost : {}; return `祭壇の手 1 回を半額（${ALTAR_KEYS.filter(k => A[k] !== undefined).map(k => (k === 'coop' ? '協調' : k === 'L' ? '生命核' : k) + Math.ceil(A[k] / 2)).join('／')}・${R.altarDouble && R.altarDouble.adjacent ? '隣り合う 2 口まで' : R.altarDouble ? '2 口まで' : '1 口'}）`; } if (id === 'TAL' && R.tribute) { const A = R.altar ? R.altar.cost : {}; return `祭壇の払い口 1 つを半額（${ALTAR_KEYS.filter(k => A[k] !== undefined).map(k => (k === 'coop' ? '協調' : k === 'L' ? '生命核' : k) + Math.ceil(A[k] / 2)).join('／')}）`; } if (id === 'TLF' && R.tribute) return `生命核+${((R.tribute.slots || {}).TLF || {}).L || 3}`; if (id === 'TBR' && R.tribute && btR(R).both) return `繁殖を${breedTribJp(R)}${/\d$/.test(breedTribJp(R)) ? ' ' : ''}で（P${breedTribCost(R, 'P', 0)} の段・生命核${breedTribCost(R, 'L')} の段${R.breedTrib.normal ? '・通常の繁殖と同じ段数' : '・両方で 2 段まで'}）`; if (id === 'TBR' && R.tribute) return `繁殖 1 段を半額（P${Math.ceil(R.breed[0] / 2)}${R.breedL ? `／生命核${Math.ceil(R.breedL / 2)}` : ''}）`; if (id === 'TB' && R.tribute && R.tribTip2) return `資源枠 1 つをその場で（使用済みでも）＋残りの手番は資源枠が${(R.tribute.slots.TB || {}).mul || 2}倍`; if (id === 'TB' && R.tribute) return `資源枠1つを今すぐ（使用済みでも）＋残りの手番は資源枠が${(R.tribute.slots.TB || {}).mul || 2}倍${(R.tribute.slots.TB || {}).instantVg && R.finalSlotVg && !R.finalSlotVg.noBoost ? '（今すぐの 1 回にも最終ラウンドの祝福+1）' : ''}${(R.tribute.slots.TB || {}).lockBypass ? '・このあと緊急進出・協調進出は不可' : ''}`; if (id === 'TJ' && R.tribute) return `進化2回・E の支払い −E${sc(st, (R.tribute.slots.TJ || {}).disc || 0)}`;
    if (R.actTip2 && id === 'TRT') return 'G を払い形質を取得';
    if (id === 'BRD' && R.actTip2 && R.coef2 && R.breed.every(c => c === R.breed[0])) return `P${eff(R.breed[0], p ? breedCost(p) : null)}→繁栄度+1（${R.breed.length}段）${R.breedL ? `（または生命核${R.breedL}）` : ''}`;
    if (id === 'BRD') return R.coef2 ? `${R.breed.every(c => c === R.breed[0]) ? `P${eff(R.breed[0], p ? breedCost(p) : null)}→繁栄度+1（${R.breed.length}段）` : R.breed.map((c, i) => `P${c}→×${(R.coef2.breedBase || 3) + i + 1}`).join(' / ')}${R.breedL ? `（または生命核${R.breedL}）` : ''}（ワーカー必須）` : `P${R.breed[0]}→×4 / P${R.breed[1]}→×5${R.breedL ? `（または生命核${R.breedL}）` : ''}（ワーカー必須）`;
    if (id === 'TRK') { const L6 = R.lv6Pay && (R.maxLv || 5) >= 6; const base = L6 ? `${R.step.slice(1, 5).join('/')}E・Lv6 はトラックの資源` : `${R.step.slice(1).join('/')}E`; if (!p) return base; const top = t => L6 && p.lv[t] === 5 && lv6PayDef(p, t); const mine = G.TRACKS.map(t => { const c = stepCost(p, t); return c === null ? null : { t, c }; }).filter(Boolean); const diff = mine.some(({ t, c }) => !top(t) && c !== ((t === 'body' && R.bodyStep) ? R.bodyStep : R.step)[p.lv[t]]); return diff ? `${base}　あなたの次の段：${mine.map(({ t, c }) => `${G.TRACK_INFO[t].name.split('・')[0]}${top(t) ? ' ' + lv6CostText(p, t) : 'E' + c}`).join('／')}` : base; } // O-127：Lv6 の段は E でなくトラックの資源で表示
    if (id === 'EG' && R.herd) return `P${R.herdCost || 6} → +${slotAmt(st, 'EG').E}E ＋ 協調+1`;
    if (id === 'GG' && R.herd) return `P${R.herdCost || 6} → +${slotAmt(st, 'GG').G}G ＋ 協調+1`;
    if (id === 'TRT2') return `通常コスト＋E${st.round}（ラウンド数）`;
    if (id === 'RSV') return `無料で E+${R.reserveE || 2} または G+${R.reserveG || 1}`;
    if (id === 'MIM') return `G${eff(R.mimicCost || 4, p ? gSlotCost(p, R.mimicCost || 4) : null)} → 自分を含む誰かが到達済みの Lv2／Lv3★ の !即時効果を1つ（◆L+1 は対象外）`;
    if (id === 'EXP') return `G${eff(R.expressCost || 10, p ? gSlotCost(p, R.expressCost || 10) : null)} → 痕跡+1（先駆なし）`;
    if (id === 'P8' && R.p8) return `+${R.p8}P`;
    if (id === 'TRT' && R.traitShared) return 'Gを払い形質を取得（共用・排他なし）';
    if (id === 'ORG' && R.actTip2 && R.organSameEffect && R.organLateFee === 0 && (R.organCost || G.ORGAN_COST).every(c => c[0] === (R.organCost || G.ORGAN_COST)[0][0] && c[1] === (R.organCost || G.ORGAN_COST)[0][1])) return `E${(R.organCost || G.ORGAN_COST)[0][0]}+G${(R.organCost || G.ORGAN_COST)[0][1]}`;
    if (id === 'ORG') { const oc = R.organCost || G.ORGAN_COST; return oc.map(([e, g]) => `${e}E+${g}G`).join(' / ') + (R.organSameEffect ? (R.organLateFee !== 0 ? `（代償 +${sc(st, R.organLateFee || 1)}E）` : '') : '（弱はG0' + (R.organEscalate ? `・所持${R.organEscalate}枚ごとに+1E` : '') + '）'); }
    if (id === 'E5') return `+${slotAmt(st, 'E5').E}E`; if (id === 'G3') return `+${slotAmt(st, 'G3').G}G`; if (id === 'ALL') { const a = slotAmt(st, 'ALL'); return `+${a.E}E +${a.G}G +${a.P}P`; } if (id === 'PB') return R.pbG === 0 ? `P+${pbBase(st)}${R.pbBodyLv ? `＋身体 Lv×${R.pbBodyLv}` : ''}` : `G${eff(sc(st, 2), p ? pbCost(p) : null)} → P+${pbGain(st)}`;
    if (id === 'SCAN') return `E${sc(st, 5)} → 他者の最高Lv×${sc(st, 2)}の資源`; if (id === 'CNV') return `E${sc(st, 2)}→G${sc(st, 1)} / G${sc(st, 2)}→E${sc(st, 1)} / P${sc(st, 8)}→E${sc(st, 3)} / P${sc(st, 8)}→G${sc(st, 2)}`;
    return txt(st, s.text);
  }
  function trackRewardText(st, track, lv) {
    const R = RS(st);
    { const ov = R.trackTextOv && R.trackTextOv[track + lv]; if (ov) return ov; } // O-195（T65〜）：段の文の差し替え（即時、／収入時、）
    if (lv === 6) return `${R.lv6First ? (R.lv6Gems ? `${R.timeWords === 2 ? '即時' : R.timeWords ? '到達時' : '着いたとき'}：先駆（最初に着いた 1 人）＝痕跡+${R.lv6Gems.first}・祝福+1。${R.timeWords === 2 ? '即時' : R.timeWords ? '到達時' : '着いたとき'}：追随（2 人目から・全員）＝痕跡+${R.lv6Gems.later}（祝福なし）` : `先駆：痕跡+1＋祝福+1／追随：痕跡+1`) : `痕跡+1（先駆なし）`}${R.lv6Convert ? `。${R.lv6First ? '終了時（着いた順に関係なく Lv6 の全員）' : '終了時'}：神の裁定＝${R.lv6Fixed && R.lv6Fixed[track] !== undefined ? `祝福+${R.lv6Fixed[track]}（固定）` : `${G.GATE_SHORT_L && track === 'body' && R.bodyAxis === 'L' ? (R.lv6ConvertBodyInv ? '投入した生命核' : '払ったL') : G.GATE_SHORT[track]}${R.lv6Convert}個につき祝福+1${track === 'metab' && R.countAll && !R.mg3One ? '（呼吸核は 2 枚ぶん）' : ''}${track === 'intel' && R.nvTrait === 2 ? (R.nvW ? `（神経は ${R.nvW.join('・')} 枚ぶん` : '（神経は 1 段 2 枚ぶん') + (R.lv6IntelFull ? '・知性 Lv4 のぶんは引かない）' : '）') : ''}`}` : ''}${lv6PayDef(st, track) ? `。コスト＝${lv6CostText(st, track)}（そのトラックの資源で払う）` : ''}`;
    if (R.bodyAxis === 'L' && track === 'body' && R.bodyRewards === 'P' && R.bodyStar && R.bodyStar[lv]) { const b = R.bodyStar[lv], f = x => ['今すぐL+' + (x.L || 0), x.P ? 'P+' + x.P : null].filter(Boolean).join('・'); return `強：${f(b.s)}／弱：${f(b.w)}`; } // T22（O-18）
    if (R.bodyAxis === 'L' && track === 'body' && R.bodyRewards === 'P') { const m = { 2: ['今すぐL+1', R.altar && (R.lCrystalLv || 4) === 2 ? '祭壇の生命核の払い口を解放' : R.lCrystal && (R.lCrystalLv || 4) === 2 ? `献上（生命核）（L${R.lCrystal}→祝福+1）を解放` : null].filter(Boolean).join('＋'), 3: `1L＝E${sc(st, 4)}／G${sc(st, 4)}（投入の価値上昇）＋強は今すぐL+1`, 4: (R.bodyLv4Gem ? '痕跡+1＋' : '') + '生命核の産出（P）が2倍', 5: `強：1L＝E${sc(st, 5)}／G${sc(st, 5)}＋今すぐL+1／弱：今すぐL+1` }; if (m[lv]) return txt(st, m[lv]); }
    if (R.bodyAxis === 'L' && track === 'body') { // T5/T6：生命核軸の身体（フラグで文を組み立てる）
      const t2 = ['産出の資源をLごとにE/Gから選べる']; if (R.body2L) t2.push('今すぐL+1'); if (R.body2Gem) t2.push('痕跡+1'); if (R.lCrystal && (R.lCrystalLv || 4) === 2) t2.push(`結晶化（L${R.lCrystal}→祝福+1・排他なし）を解放`);
      const t4 = []; if (R.bodyLv4Gem) t4.push('痕跡+1'); t4.push('1L＝E4／G4', '産出でPも選べる'); if (R.lCrystal && (R.lCrystalLv || 4) === 4) t4.push(`結晶化（L${R.lCrystal}→祝福+1）を解放`);
      const m = { 2: t2.join('＋'), 3: `強：今すぐL+1＋${R.body3YieldAdd ? '産出+1/L' : '緊急進出の対象に形質獲得・宝石セット・淘汰を追加'}／弱：今すぐL+1`, 4: t4.join('＋'), 5: `強：${R.body5Coef ? '係数+1' : '産出が保有L1個につき2'}＋今すぐL+1／弱：今すぐL+1` };
      if (m[lv]) return txt(st, m[lv]);
    }
    let s = G.TRACK_REWARDS[track][lv];
    if (R.socialRewards === 'shield' && track === 'social' && G.TRACK_REWARDS_T4.social[lv]) s = G.TRACK_REWARDS_T4.social[lv];
    if (R.intel4 === 'traitDisc' && track === 'intel' && lv === 4) s = G.TRACK_REWARDS_T4.intel[4];
    if (R.intelRewards === 'learn' && track === 'intel' && G.TRACK_REWARDS_T7_INTEL[lv]) s = G.TRACK_REWARDS_T7_INTEL[lv];
    if (R.intelRewards === 'trait' && track === 'intel' && G.TRACK_REWARDS_T10_INTEL[lv]) s = G.TRACK_REWARDS_T10_INTEL[lv]; if (R.lv6IntelFull && track === 'intel' && lv === 4) s = '形質3枚ごとに祝福+1（即時。Lv6 の神の裁定でもこのぶんを引かずに数える）'; /* T19 #9 lv6IntelFull */ // T10
    if (R.intelFlip && track === 'intel') s = { 2: R.flipKeepG2 ? s : '形質獲得の枠に、使用済みでも払いなしで入れる', 3: s && s.replace(/／弱：.*$/, '／弱：弱で持っている形質 1 枚を強に裏返す（裏返さなければ G+{3}）'), 5: `強：持っている弱の形質を${R.flip5sMax ? ` ${R.flip5sMax} 枚まで` : '好きなだけ'}強に裏返す${R.flip5sG ? `（裏返さない 1 枚につき G+${R.flip5sG}）` : ''}＋以後の形質はすべて強／弱：弱の形質を 2 枚まで強に裏返す（裏返さない 1 枚につき G+{3}）` }[lv] || s; // T31（O-44）：flip5sMax // O-36／T30（O-37）：群居・長命・星渡は裏返せない
    if (R.intel3Basic && track === 'intel' && lv === 3 && s) s = s.replace(/^強：[^／]*/, '強：その場で基本形質 1 枚を無料（強が残っていれば強・無ければ弱・見送ると消える）'); // T55（O-147）
    if (R.metab4 === 'organNoG' && track === 'metab' && lv === 4) s = G.TRACK_REWARDS_T10_METAB4; // T10
    if (R.metab4 === 'special' && track === 'metab' && lv === 4) s = G.TRACK_REWARDS_T15_METAB4; // T15
    if (R.bodyAxis === 'L' && track === 'body' && G.TRACK_REWARDS_T5_BODY[lv]) s = G.TRACK_REWARDS_T5_BODY[lv];
    if (R.bodyAxis === 'L' && track === 'body' && lv === 4 && R.bodyLv4Gem && R.lCrystal) s = G.TRACK_REWARDS_T6_BODY4;
    if (R.joinNow && track === 'social' && lv === 3) s = s.replace('自由行動+1', '合流進出 1 回（その場で使う）'); // 2026-11-11 ユーザー指摘（T20-H1）：Lv3★ 強の文が旧「自由行動+1」のまま
    if (R.joinNow && track === 'social') s = { 4: '合流進出 1 回（その場で資源枠を 1 つ使う・使用済みも自己複製も可・使わなければ消える）', 5: R.socialRewards === 'shield' ? (R.social5Res ? `強：合流進出 1 回＋好きな資源+${R.social5Res}（E・G・P から 1 種）／弱：合流進出 1 回（その場で使う）` : '強：合流進出 2 回／弱：合流進出 1 回（その場で使う）') : '強：協調+1＋合流進出 2 回／弱：協調+1＋合流進出 1 回（その場で使う）' }[lv] || s; // T19（O-13 #1・#2）。O-33（v3.116）：socialRewards 'shield'（T8〜）の処理は協調+1 を足さないので文から外す
    if ((R.incNow || R.metab5Inc || R.spFlip) && track === 'metab') { const M5 = R.metab5Inc, N = R.incNow ? '（得たときにも 1 回）' : ''; const M3 = R.metab3Inc !== undefined ? R.metab3Inc : '{1}'; s = { 2: 'E収入+{1}' + N, 3: `強：E収入+${M3}かつG収入+${M3}` + N + '／弱：即時E+{8}', 5: M5 ? `強：収入が全種+${M5[0]}／弱：全種+${M5[1]}${N}` : s }[lv] || (lv === 4 && R.incNow ? s + '（取った特殊器官の収入は、そのときにも 1 回）' : s); } /* T20：incNow なし＝即時の注記を出さない */ // T19（O-13 #3・#4）
    if (R.spFlip && track === 'metab') { if (lv === 4) s = G.TRACK_REWARDS_T15_METAB4.replace('1 枚（', '1 枚を表で（'); if (lv === 5) s = `強：持っている特殊器官を裏返す／弱：その場で E+${R.metab5Now} G+${R.metab5Now} P+${R.metab5Now}`; } // T63（O-170）
    return txt(st, s);
  }

  // ---------- 状況照会（UI用） ----------
  function availability(st, p) {
    const out = {};
    G.SLOTS.forEach(s => { const u = slotUsedBy(st, s.id); out[s.id] = { used: u !== undefined, usedBy: u }; });
    return out;
  }
  function summaryRow(st, p) { return { round: st.round, name: p.name, E: p.E, G: p.G, P: p.P, L: p.L, lv: G.TRACKS.map(t => p.lv[t]).join('/'), gems: realGems(p), vg: virtualGems(st, p), coef: RS(st).coef2 ? `${coefB(p)}/${coefC(p)}` : coef(p), traits: p.traits.length, organs: p.organs.length, coop: p.coop, score: score(st, p).total }; }

  G.metaCompat = (m) => (m && m.preAll === undefined ? Object.assign({}, m, { preAll: 0 }) : m); // 2026-11-30：画面で作る卓の meta には preAll: 1 が入る。無い保存（前の版）は前の決まり（収入時の選択は本人の手番の頭）で再生する。テスト・計測のスクリプトは meta に無くても新しい決まり
  Object.assign(G, { boonText, boonOrganOpts, BOON_CARD, boonCardText, boonEP, starTopGems, BOON_TRACKS, boonTrackName, boonItemText, boonMultiLeft, starProsN, starGemN, starFollowOk }); // O-190 開拓の報酬
  Object.assign(G, { timeline, replayer, flipNo, formOk, burstSeqs, recurOpts, prayReady, prayCan, prayCost }); // O-227（T71）
  Object.assign(G, { trialFixText, usedMsg, isBasic, organCountX, startRound, mimicCostE: (p) => !p || !p.mimic || p.mimic === 'free' ? 0 : sc(p, parseInt(String(p.mimic).slice(1), 10) || 3), coopCost, oracleCard, nnLins, nySteps, ngCost, dvPerm, can3, multiTop, multiPlan, altarHalfCost, toLinCost, breedHalfCost, breedTribCost, breedTribJp, breedTribMax, breedTribP, noLateTxt, starOn, starLvText, starTop, starJumpLv, starJumpCost, starJumpOpts, starCardName, starCost, starCostText, starGem, starFirstDef, starFirstGem, starIsFirst, starProsOk, starPlan, prosRoom, breedLeft, lateFee, STAR_MAX, trialKey, trialCost, trialGem, trialDone, trialCount, altarCount, altarCost, altarNextVg, altarAdj, ALTAR_KEYS, ALTAR_JP, advanceTrack, gateCount, traitCountC, traitCountI, intelCnt6, slotAmt, incomeNow, lineageCount, cxDisc, restoreE, ampE, lineageDone, altFuelP, traitText, stepCostDouble, stepCostTriple, tribVg, tribReal, tribOutText, nrTwoLeft, breedMaxN, tribLimitText, ampOk, ampTargetText, tribOpenRound: (st) => (RS(st).tribute || {}).openRound || 6, tribSlots, sc, txt, coefB, coefC, mimicOptions, gSlotCost, traitPool, traitPoolView, traitSortView, baseTraitCost, armTraitOptions, speciesInfo, handSize, slotText, slotTip, previewGain, gainText, trackRewardText, gateLabel, gateShort, gateNote, applyEntry, rebuild, tryApply, trialBase, tryFrom, surelyIllegal, flSwapMax, reachedMilestones, newGame, chooseSpecies, chooseStartTrait, draftCards, finishSetup, apply, undo, undoRound, score, realGems, coef, virtualGems, stepCost, lv6CostText, lv6Preview, lv6PayDef, organCost, traitCost, massCost, breedCost, gemsetPrice, pbCost, pbGain, pbBase, pbAdd, mmMax, mmGainOf, flippable, mutOpts, massRet, mmForm, retForm, scanCandidates, income, availability, slotUsedBy, bypassable, coopBypassable, gateReq, autoLv, summaryRow, comboNames, organ, trait, lineageCount, cur, P, clone });
})((typeof window !== 'undefined' ? window : globalThis).G1 = (typeof window !== 'undefined' ? window : globalThis).G1 || {});
