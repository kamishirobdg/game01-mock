/* O-49（v3.126・第71部 §109）：効果の記号（アイコンの文法）。
   1 つの効果＝1 行：［いつ］［払う →］［得る］［／ごと］。いつ＝! 即時／手 収入時／∞ 永続／旗 ゲーム終了時（ラウンド終了は ∞ に「R 終了」の札）
   記号の並びは T32 の数値で書く（数値セットを変えたら test/fx.js が全文との食い違いを知らせる）。T32 以外の数値セットでは使わない（文字の表示のまま）
   書式（1 行＝空白区切りの語・行は ; で区切る）：
     +E6 得る（緑地・常に +）  +all4 全種  +any6 好きな資源  +cb3 協調加算  +~投入:3 語で得る  +organ:×3 数の代わりの文字
     -P20 払う（赤地）  -organ:定価Ⅰ  > 矢印  ↓trait:G:6 軽減（対象の後に赤い値札［G ↓6］・対象は ~語 も・空なら札だけ）
     ?star↑ 条件（記号＋「：」）  /organ ＝×［器官］（1 つにつき）  /organ3 ＝×［器官 3］（札の中の数字＝ひと組の数）  /star:Lv2〜  =trait1 ～として数える  @join! 行動（! で「手番なし」）
     O-202：i:or ＝字の「／」（または＝どちらか選ぶ）  1/R ＝［切符 1］［ラウンド］（ラウンドに 1 回）  x4 ＝×数字（倍・回数）  #語 小さな札  ~語 短い語（4 字まで）  i:organ 記号だけ  … 書ききれない（マウスで全文）
     O-86：%launch できない（記号に赤い円と斜線を重ねる）  =先 ＝（先）  ?star↑ の ↑ は「するたび」の記号  始 いつ＝開始時 */
(function () {
  'use strict';
  const G = globalThis.G1; if (!G) return;
  const SETS = ['t33', 't34', 't35', 't36', 't37', 't37h', 't38', 't39', 't40', 't41', 't42', 't43', 't44', 't45', 't46', 't47', 't48', 't49', 't50', 't51', 't52', 't53', 't54', 't55', 't56', 't57', 't58', 't59', 't60', 't61', 't62', 't63', 't64', 't65', 't66', 't67', 't68', 't69', 't70', 't71', 't72']; // O-170：T63 // O-168：T62 // O-167：T61 // O-160：T60 // O-157：T59 // O-154：T58 // O-151：T57 // O-149：T56 // O-147：T55 // O-145：T54 // O-137：T53 // O-108：T52 // O-51（v3.128）：T33 の数値で書く（T32 以前は文字の表示）・O-62（v3.142）：T34 は T33 と同じ数値・v3.159：T38（v3.158 で抜けていた）・T39
  const rk = (st) => { const r = st.rules || 'v1', R = G.RULESETS[r]; return R && R.parent ? R.parent : r; }; // O-214：試遊セットは親のセットの札と記号
  const ORGAN = {
    Mg1: '手 +E6', Mg2: '! +E6 ; 手 +E3 +G3', Mg3: '手 +all4 ; ∞ =organ1',
    Tl1: '! +G6 ; ∞ ↓trait:G:6', Tl2: '! +G9 ; ! @traitw! $0 … ; ∞ ↓trait:G:9', Tl3: '! @trait! $0 … ; ∞ ↓trait:G:12',
    Hc1: '! +coop2', Hc2: '! +coop1 ; ∞ ?herd +coop1', Hc3: '∞ +cb3 ; ! @join!',
    Pu1: '手 +P15', Pu2: '手 +P25', Pu3: '∞ i:launch x4',
    Li1: '! +E6', Li2: '! +any6', Li3: '! +any12 /lineage …',
    Fk1: '手 +P12', Fk2: '! +P24 ; 手 +P12', Fk3: '! @breed! … ; 手 +P12',
    Nv1: '∞ =trait1', Nv2: '∞ =trait1 ; 手 +G6', Nv3: '∞ =trait2 ; ! +bless1',
    Pr1: '∞ ?star↑ +E6', Pr2: '手 +P6 /star:Lv2〜', Pr3: '! @star! …',
    Lm1: '手 +G6', Lm2: '! +bless2', Lm3: '! +gem1 +bless2',
    Sv1: '手 +G4', Sv2: '手 +E9', Sv3: '手 +any12', // T44（O-79）
    Di1: '手 -P10 > +E12', Di2: '手 -P10 > +G8', Di3: '∞ ?cull↑ +any9', Yr1: '手 +E2 /round', Yr2: '! +G6 ; 手 +G1 /round', Yr3: '! +any6 /round', // T49（O-91）：消化・年輪
    Ad1: '! @join!', Ad2: '∞ ↓coopadv:coop:1 ↓cull:coop:1 …', Ad3: '∞ i:coopadv x4', // T51（O-99）：寄生（第 2 形態＝協調進出と淘汰の 2 人目の協調 −1）
    SpE: '手 +E4 /organ', SpG: '手 +G3 /organ', SpP: '手 +P8 /organ', SpC: '手 +coop1', SpM: '手 +E2 +G1 /organ',
  };
  const TRAIT = { // [強, 弱]
    NC: ['! +coop2', '! +coop1 +P9'], NL: ['! +L2', '! +L1 +E9'],
    MC: ['∞ i:cull $0 ^1', '∞ ↓cull:P:18'], DG: ['∞ ↓trait:G:6 1/R', '∞ ↓trait:G:4 1/R'],
    NB: ['∞ ↓altar:L:1 -L > i:invest', '∞ ↓altar:L:1'], MB: ['∞ i:breed i:breed … ; ∞ ↓cull.body:P:24', '∞ ↓breed:P:15 … ; ∞ ↓cull.body:P:12'],
    NF: ['∞ i:starstep i:follow =先 …', '∞ i:starstep i:follow =先 ^1 …'], DV: ['∞ i:up i:up i:up ^2 …', '∞ i:up i:up i:up ^1 …'],
    NM: ['∞ @usedslot 1/R …', '∞ -E6 > @usedslot 1/R …'], JI: ['∞ =trait4 …', '∞ =trait3 …'],
    JB: ['! +invest3 … ; ! +gem1', '! +invest2 …'], NP: ['∞ i:roundend -E1 > +P3 ≤E10', '∞ i:roundend -E1 > +P2 ≤E10'],
    JS: ['! @star! x1.5 … ; ! +gem1', '! @star! x1.5 …'],
    ND: ['∞ ↓organ:E:5', '∞ ↓organ:E:3'], NH: ['手 ?empty +E6 +G6 +P6 …', '手 ?empty +E4 +G4 +P4 …'], NK: ['! @join! +coop2', '! @join!'], NZ: ['! +gem2', '! +gem1'], NY: ['手 +E5 +G5 +P5 /breed …', '手 +E3 +G3 +P3 /breed …'], // T47（O-88）：結実＝繁殖の段ごと（星海の先駆の繁栄度は数えない＝…）
    NG: ['∞ -P50 > i:launch 1/R', '∞ -P60 > i:launch 1/R'], NO: ['∞ ↓altar:E:½ ↓:G:½ ↓:P:½', '∞ ↓altar:P:½'], NU: ['∞ ?usedslot↑ +slotres6 …', '∞ ?usedslot↑ +slotres4 …'], NV: ['! +bless1 /organ3 ≤bless3', '! +bless1 /organ4 ≤bless2'], NT: ['∞ ?lvtop↑ +bless2 …', '∞ ?lvtop↑ +bless1 …'], // T49（O-91）
    NA: ['∞ ↓:coop:1 …', '∞ ↓coopadv:coop:1 ↓cull:coop:1 …'], NW: ['! -E20 > +gem1 ≤gem3 …', '! -E20 > +gem1 ≤gem2 …'], NI: ['∞ ?lvfour↑ +gem1 …', '∞ ?lvfour↑ +any9 …'], NQ: ['∞ ?starstep↑ +any6 …', '∞ ?starstep↑ +any4 …'], NJ: ['∞ ?altar↑ +gem1', '∞ ?altar↑ +gem1 …'], NX: ['手 ?coop≤2 +E12', '手 ?coop≤2 +E6'], NN: ['手 ?lincount1 +E4 ?lincount2 +G4 ?lincount3 +P4 ?lincount4 +any4', '手 ?lincount1 +E2 ?lincount2 +G2 ?lincount3 +P2 ?lincount4 +any2'], // T51（O-99）：O-99 の 2 段目で Lv4・器官を持つ系統の数を O-100 の絵に（多様＝［系統の数］n：のあとに n 系統目で増える分）。共生（強）＝協調を払う所すべて／巡礼（弱）＝祭壇の手ごと（…）／O-93：互恵＝その枠の資源・極致＝Lv6（O-92 の絵）
    // T44（O-79）：渇望は記号で書ききれない（…＋全文）
  };
  const L6 = (x) => '! +gem2 (先 +gem1 +bless1 ) ; 旗 ' + x; // O-52：先駆と追随を 1 行に（基本＝追随・（先 …）＝先駆ならさらに得るぶん）
  const TRACK = { // Lv → 文字列（先駆・追随で同じ）か [強（先駆）, 弱（追随）]
    body: { 2: '! +L1', 3: '! +L1 (先 +P30 )', 4: '! +gem1 ; 手 i:L > i:P x2', 5: '! +L1 +P20 (先 +P40 )', 6: L6('+bless1 /invest3') },
    intel: { 2: '! +G9', 3: ['! @traitw! $0 …', '! i:flip i:or +G9'], 4: '! +bless1 /trait3', 5: '! i:flip x2 i:or +G9 … (先 +1 ∞ i:trait =traits )', 6: L6('+bless1 /trait3 …') },
    social: { 2: '! +P18', 3: ['! @join!', '! +P30'], 4: '! @join!', 5: '! @join! (先 x2 )', 6: L6('+bless3') },
    metab: { 2: '手 +E3', 3: ['手 +E4 +G4', '! +E24'], 4: '! @sporgan!', 5: '手 +all5 (先 +all5 )', 6: L6('+bless1 /organ3') },
  };
  const TRIB = {
    TO: '! -organ i:form1 > +organ i:form1 i:form2 i:form3 …', TB: '! @rslot! i:usedslot … ; 巡 i:rslot x2', TJ: '! i:up x2 ↓:E:24',
    TAL: '! ↓altar::½ …', TLF: '! +L3', TBR: '! i:breed ↓::½ …',
    TST: '! @star -oneof …', TCU: '! -P100 > i:cull i:cull …', // T49（O-91）／O-93：星の恩寵（条件 2 種のうち 1 種だけ＝値札に O-92 の絵）・淘汰の恩寵（異なる 2 種）
  };
  // O-76（T42）：数値セットごとの差し替え（無いものは上の表のまま）
  const OV0 = { t42: { organ: { Fk3: '! +P30 ; ! @breed! … ; 手 +P12', Pr1: '∞ ?star↑ +any9', Pr2: '! @star! …', Pr3: '! @star! x1.5 …' }, trait: { NP: ['∞ i:roundend +P2 /E ≤E10', '∞ i:roundend +P1 /E ≤E10'], DV: ['∞ i:up i:up i:up …', '∞ i:up i:up …'] }, track: { social: { 5: ['! @join! +any12', '! @join!'] } } } };
  const OV = Object.assign({}, OV0, { t43: OV0.t42, t44: OV0.t42, t45: OV0.t42, t46: OV0.t42, t47: OV0.t42, t48: Object.assign({}, OV0.t42, { trait: Object.assign({}, OV0.t42.trait, { NY: ['手 +E5 +G5 +P5 /breed', '手 +E3 +G3 +P3 /breed'] }) }) }); // T48（O-90）：結実＝繁栄度の段ごと（書ききれない但し書きが無いので … なし） // O-78：T43 は T42 と同じ記号
  OV.t49 = OV.t48; OV.t50 = OV.t49; OV.t51 = OV.t50; OV.t52 = Object.assign({}, OV.t51, { trait: Object.assign({}, OV.t51.trait, { NQ: ['∞ ?lvfivestar↑ +gem1 …', '∞ ?lvfivestar↑ +any10 …'] }) }); /* T52（O-108）：開花＝Lv5★ に着くたび（O-133：O-132 の絵 Lv5★・星海は Lv5＝…） */ // T51（O-99）：T50 と同じ差し替え // T50（O-98）：T49 と同じ // T49（O-91）：T48 と同じ差し替え
  const on = (st) => !!st && SETS.includes(rk(st));
  const R_ = (st) => G.RULESETS[st.rules || 'v1'];
  // O-99 の 2 段目（O-100 の結果の 2.）：ラウンドの神託 6 枚＝［このラウンドの間］［行動］［するたび］：［痕跡／祝福 +1］
  const ORACLE = { OBR: '巡 ?breed↑ +gem1', OCU: '巡 ?cull↑ +gem1', OLA: '巡 i:launch i:or ?coopadv↑ +gem1', OST: '巡 ?star↑ +gem1', OAL: '巡 ?altar↑ +bless1', OLI: '巡 ?lineage↑ +bless1' };
  const split = (s) => String(s).split(';').map(x => x.trim()).filter(Boolean);

  // 全文（画面の文字表示と同じ文。ui.js の rtxt もこれを使う）
  OV.t53 = Object.assign({}, OV.t52, { organ: Object.assign({}, OV.t52.organ, { Tl1: '∞ ↓trait:G:6', Tl2: '! @traitw! $0 … ; ∞ ↓trait:G:9', Nv2: '∞ =trait1 ; 手 +G4', Lm1: '手 +G4', Ad2: '∞ ↓coopadv:coop:2 ↓cull:coop:1 …' }), trait: Object.assign({}, OV.t52.trait, { NM: ['∞ @usedslot x2 1/R …', '∞ -E6 > @usedslot x2 1/R …'], NW: ['! -E15 > +gem1 ≤gem3 …', '! -E15 > +gem1 ≤gem2 …'], NG: ['∞ -P30 > i:launch 1/R', '∞ -P40 > i:launch 1/R'], NH: ['手 +E ≤E20 +G ≤G20 +P ≤P20 …', '手 +E ≤E15 +G ≤G15 +P ≤P15 …'], MC: ['∞ ↓cull:P:24', '∞ ↓cull:P:18'], NF: ['∞ i:starstep i:follow =先 …', '∞ i:lvthreestar i:follow =先 …'] }) }); /* O-139：先見（弱）＝Lv3★（O-138 の絵） */ /* T53（O-137）：転写の形成時の G なし・神経網と発光点 G+4・寄生腺 協調進出 −2／擬態 ×2・脱皮 E15・犠牲 P30／40・渇望＝20／15 まで（≤）・耐性 強 −24P 恒久・先見（弱は Lv3★ だけ＝全文の …） */
  OV.t54 = Object.assign({}, OV.t53, { trait: Object.assign({}, OV.t53.trait, { NP: ['∞ ?breed↑ +E25 i:or +G15 i:or +P40 …', '∞ ?breed↑ +E15 i:or +G9 i:or +P25 …'] }) }); /* T54（O-145）：胞子＝繁栄度を 1 段上げるたび（結実と同じ繁殖の絵）E・G・P のどれか（数える段の細目は全文の …） */
  OV.t55 = Object.assign({}, OV.t54, { organ: Object.assign({}, OV.t54.organ, { Mg3: '手 +all4 ; ∞ =organ2', Li1: '! +E9', Li2: '! +any9', Pu1: '手 +P12', Pu2: '手 +P20', Nv1: '手 +G4', Nv2: '∞ =trait1 ; ! +bless1', Nv3: '∞ =trait2', Hc2: '! +coop1 ; ! @join!', Hc3: '∞ +cb3 ; ∞ ?herd +coop1', Tl2: '! i:basic +traitw1', Tl3: '! i:basic +trait1 … ; ∞ ↓trait:G:12', Ad2: '∞ ↓coopadv:coop:2 ↓cull:coop:2 …', Pr3: '! @star! …' }),
    trait: Object.assign({}, OV.t54.trait, { JS: ['! @star! … ; ! +gem1', '! @star! …'], NQ: ['∞ ?lvfivestar↑ +gem1 …', '∞ ?lvfivestar↑ +any9 …'], NV: ['! +bless1 /organ3 ≤bless3', '! +bless1 /organ3 ≤bless2'], NB: ['∞ ↓altar:L:2', '∞ ↓altar:L:1'] }),
    track: Object.assign({}, OV.t54.track, { intel: Object.assign({}, (OV.t54.track || {}).intel, { 3: ['! i:basic +trait1 …', '! i:flip i:or +G9'] }) }) }); /* T55（O-147）：器官の能力の作り直し・基本形質の印（転写腺・転写核・知性 Lv3★ の強＝［基本形質］［形質］1）・星渡と遊泳核は定価（×1.5 を消す）・献身 強 −2 */
  OV.t56 = Object.assign({}, OV.t55, { organ: Object.assign({}, OV.t55.organ, { Li1: '! +any9', Li2: '! +any12', Ad1: '! +coop1 ; ! @join!' }) }); // O-149：連結膜 好きな資源+9・連結網 +12・寄生膜 協調+1＋合流進出（群心網と同じ組み）
  OV.t57 = Object.assign({}, OV.t56, { organ: Object.assign({}, OV.t56.organ, { Ad1: '! @join! ; ! +any9' }) }); // O-151：寄生膜 合流進出＋好きな資源+9
  OV.t58 = OV.t57; // O-154：種族の初期資源だけ（記号は T57 のまま）
  OV.t59 = OV.t58; // O-157：種族の初期の痕跡と資源だけ（記号は T57 のまま）
  OV.t60 = OV.t59; // O-160：九腕の初期形質の候補と取得時の効果の時機だけ（記号は T57 のまま）
  OV.t61 = Object.assign({}, OV.t60, { organ: Object.assign({}, OV.t60.organ, { SpE: '手 +E6 /organ', SpG: '手 +G2 /organ' }) }); // O-167：特殊器官の量（蓄電嚢 E+6・遺伝嚢 G+2）
  OV.t62 = OV.t61; // O-168：払いの順番だけ（記号は T61 のまま）
  OV.t63 = Object.assign({}, OV.t62, { organ: Object.assign({}, OV.t62.organ, { SpE: '手 +E3 /organ', SpG: '手 +G1 /organ', SpP: '手 +P4 /organ', SpC: '手 +coop1', SpM: '手 +E1 +G1 /organ', SpE_b: '手 +E6 /organ', SpG_b: '手 +G2 /organ', SpP_b: '手 +P8 /organ', SpC_b: '手 +coop2', SpM_b: '手 +E2 +G1 /organ' }), trait: Object.assign({}, OV.t62.trait, { NV: ['! +bless1 /organ3', '! +bless1 /organ4'] }), track: Object.assign({}, OV.t62.track, { metab: Object.assign({}, (OV.t62.track || {}).metab, { 5: ['! i:spflip', '! +all10'] }) }) }); // O-170：特殊器官の表（代謝 Lv4）と裏（_b＝代謝 Lv5★ の強で裏返した後）・標本の上限なし（弱は 4 枚につき）・代謝 Lv5★＝強 裏返す／弱 その場で全種+10
  OV.t64 = Object.assign({}, OV.t63, { organ: Object.assign({}, OV.t63.organ, { Lm3: '! +gem1 +bless1', Mg3: '手 +all4', Nv2: '∞ =trait1', Tl3: '∞ ↓trait:G:12' }) }); // O-181：発光核 祝福+1・呼吸核の 2 枚なし・神経網の祝福なし・転写核の無料の形質なし
  OV.t65 = Object.assign({}, OV.t64, { organ: Object.assign({}, OV.t64.organ, { Mg3: '手 +all5', // O-186：呼吸核 収入 全種+5
    Tl2: '! i:basic +traitw1 $0', Hc3: '∞ ?rslot↑ +slotres3 ; ∞ ?herd +coop1', Pr2: '! @star! -~額 …', Pr3: '! @star! -oneof …', Yr1: '手 +E2 xR', Yr2: '! +G6 ; 手 +G1 xR', Yr3: '! +any6 xR' }), // O-192：転写腺に値札 0・群心核＝資源枠を使うたびその枠の資源 +3・遊泳腺は額を払う／遊泳核は条件の 1 種だけ・年輪は ×ラウンド
    trait: Object.assign({}, OV.t64.trait, { JS: ['! @star! -oneof … ; ! +gem1', '! @star! -oneof …'], NN: ['手 ?lincount +E① +G② +P③ +any④ +4', '手 ?lincount +E① +G② +P③ +any④ +2'], MB: ['∞ i:breed x2 … ; ∞ ↓cull.body:P:24', '∞ ↓breed:P:15 … ; ∞ ↓cull.body:P:12'], NH: ['手 +all ≤20 …', '手 +all ≤15 …'] }) }); // O-187：多様＝系統の数の絵は 1 回・資源の札の右下の小さな丸数字＝その数以上で受け取る／O-188：増殖暴走は芽 1 つ＋×2・渇望は E・G・P の 1 札＋「20 まで」
  OV.t65.track = Object.assign({}, OV.t65.track, { intel: Object.assign({}, (OV.t65.track || {}).intel, { 4: '∞ +bless1 /trait3' }) }); // O-231：知性 Lv4 は着いた後も 3 枚そろうたびに受け取る＝永続
  OV.t66 = OV.t65; OV.t67 = OV.t66; OV.t68 = OV.t67; OV.t69 = OV.t68; OV.t70 = Object.assign({}, OV.t69, { trait: Object.assign({}, OV.t69.trait, { NP: ['∞ ?breed↑ +E40 i:or +G24 i:or +P60 …', '∞ ?breed↑ +E15 i:or +G9 i:or +P25 …'] }) }); /* O-225：胞子（強）の量 */
  OV.t71 = OV.t72 = Object.assign({}, OV.t70, { trait: Object.assign({}, OV.t70.trait, { KA: ['! i:traitnow +again +flipw …', '! i:traitnow +flipw +again …'], KE: ['∞ ?oracle↑ +orasame1', '∞ ?oracle↑ +E6'], KI: ['∞ ?lastround @grace! ^1 …', '∞ ?lastround -coop2 i:or -L1 > @grace! ^1 …'], KS: ['∞ ?organ↑ +incnow …', '∞ ?organone↑ +incnow'], KG: ['∞ i:form1 i:form2 i:form3 ~順不同', '∞ i:form1 > i:form3 …'], KB: ['∞ i:order ~先頭', '∞ i:order ~1つ前 …'] }) }); // O-227（T71・計測用）：新しい形質。回帰・啓示・祈願・早熟は O-230 の記号・異形と俊敏は短い語の仮のまま（T71 だけ）
  /* O-220 の直し（v5.62）：T68 も記号の表示に（SETS に無く、盤で文字の札が重なり、文字／記号の切り替えも消えていた）。3 枚の記号の行は T67 のまま */ // O-209：札と記号は T66 と同じ（星海 Lv3・Lv5 の追随の繁栄度は star() が followPros で足す）
  // O-190：札と記号は T65 と同じ（開拓の報酬は盤の Lv2・Lv4 の印と札）
  function txt(st, s) {
    if (!s) return s; const R = R_(st); s = G.txt(st, s);
    s = String(s).replace(/(大量消費|淘汰)-5/g, (m, w) => w + '-' + R.massDiscLv).replace(/排他無視\+-5/g, '排他無視+-' + R.massDiscLv).replace(/-6P/g, '-' + R.mcDisc + 'P').replace(/-8P/g, '-' + R.mbDisc + 'P');
    if (R.mcMode !== 'freeOnce') { s = s.replace(/^淘汰コスト-\d+P（恒久）$/, `次の淘汰1回だけ-${R.mcDisc}P`).replace(/^次の淘汰1回を無料（コスト0）$/, `淘汰コスト-${R.mcDisc}P（恒久）`); }
    if (R.mmCost && !R.mcAfterCap && /^(淘汰コスト|次の淘汰1回だけ)-/.test(s)) s += '（代謝は対象外）';
    return s;
  }
  function organFull(st, id, strong, flip) { const R = R_(st); if (G.ORGANS[id] && G.ORGANS[id].special) return txt(st, G.spText(R, id, flip)); const o = G.organDef(st, id); const s = strong === false ? (R.hc3Bonus && o.weakB ? o.weakB : o.weak) : (R.hc3Bonus && o.strongB ? o.strongB : o.strong); return txt(st, s); }
  function traitFull(st, id, strong) { return txt(st, G.traitText(st, id, strong)); }
  function trackFull(st, t, l) { return txt(st, G.trackRewardText(st, t, l)); }
  // 記号の並び（行の配列）。無いときは null（文字の表示のまま）
  function lines(st, kind, id, which) {
    if (!on(st)) return null; let s = null;
    const ov = OV[rk(st)] || {};
    if (kind === 'organ') s = (ov.organ || {})[id] || ORGAN[id];
    else if (kind === 'trait') { const a = (ov.trait || {})[id] || TRAIT[id]; s = a ? a[which === 'w' ? 1 : 0] : null; }
    else if (kind === 'track') { const [t, l] = id; const ox = ((ov.track || {})[t] || {})[l]; const x = ox !== undefined ? ox : TRACK[t] && TRACK[t][l]; s = Array.isArray(x) ? x[which === 'w' ? 1 : 0] : x; }
    else if (kind === 'trib') { const R = R_(st); const TS = (R.tribute || {}).slots || {}; s = id === 'TBR' && (R.breedTrib || {}).both ? `! -P${G.breedTribCost(R, 'P', 0)} > i:breed ; ! -L${G.breedTribCost(R, 'L')} > i:breed …` : id === 'TAL' && (TS.TAL || {}).pair ? '! i:altar x2 i:adj ↓::½ …' : id === 'TO' && R.tribTip2 && R.toLineage && !R.organCumulative ? '! -organ i:form1 > i:lineage' /* O-198：得る側は 3 枚そろえた系統の絵 1 つ */ : id === 'TB' && TS.TB ? `! @rslot! i:usedslot${TS.TB.instantVg && R.finalSlotVg && !R.finalSlotVg.noBoost ? ' +bless1' : ''} … ; 巡 i:rslot x${TS.TB.mul || 2}${TS.TB.lockBypass ? ' %launch %coopadv' : ''}` : id === 'TJ' && TS.TJ ? `! i:up x${TS.TJ.n || 2} ↓:E:${G.sc(st, TS.TJ.disc || 0)}` : TRIB[id]; } // T39（O-68）：祭壇の恩寵 2 口・加護の倍率と祝福・進化の恩寵の値引きは数値セットから // T37（O-65）：P の段・生命核の段（両方で 2 段）
    else if (kind === 'oracle') { s = id === 'OBR' && R_(st).obrStar ? '巡 ?pros↑ +gem1' : ORACLE[id] || null; const oc = ((R_(st).oracle || {}).cards || {})[id]; if (s && oc) s = s.replace(/\+(gem|bless)\d+$/, (m, k) => '+' + k + (oc[k] || 1)); /* O-225（T70）：報酬の数は数値セットから */ } // O-99 の 2 段目：ラウンドの神託 // O-217：神託：繁殖は繁栄度を数えるセット（obrStar＝T65〜）では繁栄度の絵
    return s ? split(s) : null;
  }
  const trackSplit = (st, t, l) => { if (!on(st)) return false; const ox = (((OV[rk(st)] || {}).track || {})[t] || {})[l]; return Array.isArray(ox !== undefined ? ox : TRACK[t] && TRACK[t][l]); };

  // ---------- 描画（ブラウザのみ） ----------
  const ICO = { E: 'ico-e', G: 'ico-g', P: 'ico-pop', L: 'ico-life', coop: 'ico-coord', gem: 'ico-gem', W: 'ico-w', bless: 'ico-bless', trait: 'ico-trait', organ: 'ico-organ', breed: 'ico-breed', up: 'ico-up', rslot: 'ico-slot', star: 'ico-star', join: 'ico-join', launch: 'ico-launch', any: 'ico-any',
    traitnow: 'ico-traitnow', again: 'ico-again', flipw: 'ico-flipw', oracle: 'ico-oracle', orasame: 'ico-orasame', grace: 'ico-grace', organone: 'ico-organone', incnow: 'ico-incnow', // O-230（T72 の形質 4 枚）
    cull: 'ico-cull', altar: 'ico-altar', sporgan: 'ico-sporgan', herd: 'ico-herd', invest: 'ico-invest', lineage: 'ico-lineage', traitw: 'ico-traitw', traits: 'ico-traits', flip: 'ico-flip', spflip: 'ico-flip', round: 'ico-round', roundend: 'ico-roundend', usedslot: 'ico-usedslot', pros: 'ico-breed',
    or: 'ico-or', empty: 'ico-zero', follow: 'ico-follow', starstep: 'ico-starstep', adj: 'ico-adj', ban: 'ico-ban', lastround: 'ico-lastround', everyone: 'ico-all', coopadv: 'ico-coopadv', rapid: 'ico-rapid', gather: 'ico-gather', perlv: 'ico-perlv', form1: 'ico-form1', form2: 'ico-form2', form3: 'ico-form3', order: 'ico-order', start: 'ico-start', each: 'ico-each', slotres: 'ico-slotres', lvtop: 'ico-lv6', oneof: 'ico-oneof', lvfour: 'ico-lv4', lvfivestar: 'ico-lv5star', lvthreestar: 'ico-lv3star', lincount: 'ico-lincount', thisround: 'ico-thisround', basic: 'ico-basic' }; // O-147：基本形質の印（O-146 の絵） // O-99 の 2 段目：O-100 の絵 // O-93：O-92 の絵 // O-86：O-85 の絵（icons.js） // O-61：字の札の代わりの記号（絵はデザイン・icons.js）。pros＝繁栄度（繁殖と同じ絵）
  const JP = { E: 'エネルギー', G: '遺伝子', P: '個体数', L: '生命核', coop: '協調', gem: '痕跡', W: 'ワーカー', bless: '祝福', trait: '形質', organ: '器官', breed: '繁殖', up: '進化', rslot: '資源枠', star: '星海', join: '合流進出', launch: '緊急進出', any: '好きな資源', all: '全種（E・G・P）', cb: '協調加算',
    traitnow: '強で持っている即時の形質', again: 'その札の効果を 1 回起こす（置いた所の面の効果）', flipw: '弱に裏返す', oracle: '神託に当たる', orasame: '当たった神託と同じ物（痕跡か祝福）', grace: '恩寵枠', organone: '第 1 形態の器官', incnow: '収入時の効果をその場で 1 回', // O-230
    cull: '淘汰', altar: '祭壇', sporgan: '特殊器官', herd: '群体の枠', invest: '投入', lineage: '完成した系統', traitw: '弱の形質', traits: '強の形質', flip: '裏返す', spflip: '特殊器官を裏返す', round: 'ラウンド', roundend: 'ラウンド終了', usedslot: '使用済みの枠', pros: '繁栄度',
    or: 'か', empty: '手持ちが 0', follow: '追随', starstep: '★の段', adj: '隣り合う', ban: 'できない', lastround: '最終ラウンド', everyone: '全員', coopadv: '協調進出', rapid: '急速形成', gather: '採集', perlv: 'Lv 1 つにつき', form1: '形態Ⅰ', form2: '形態Ⅱ', form3: '形態Ⅲ', order: '手番順', start: '開始時', each: '〜するたび', slotres: 'その枠の資源', lvtop: 'Lv6', oneof: '条件 1 種だけ', lvfour: 'Lv4', lvfivestar: 'Lv5★', lvthreestar: 'Lv3★', lincount: '器官を持つ系統の数', thisround: 'このラウンドの間', basic: '基本形質' };
  // O-61（§114）：新しい記号の説明（ヒント・記号の一覧・ガイド・早見表で同じ文）
  const HINT = { traitnow: '強で持っている即時の形質', again: 'その札の効果を 1 回起こす（置いた所の面の効果）', flipw: '弱に裏返す', oracle: '神託に当たる', orasame: '当たった神託と同じ物（痕跡か祝福）', grace: '恩寵枠', organone: '第 1 形態の器官', incnow: '収入時の効果をその場で 1 回', /* O-230 */ cull: '淘汰のアクション（色つきはそのトラックの淘汰）', altar: '祭壇の払い口', sporgan: '特殊器官（代謝 Lv4 に達した順に 1 枚）', herd: '資源枠の群体同期・群体融合', invest: '生命核の投入', lineage: '第 3 形態までそろえた器官の系統', traitw: '形質の弱い面', traits: '形質の強い面', flip: '弱で持っている形質を強に裏返す', spflip: '持っている特殊器官を裏返す（表 → 裏）', round: '［切符 1］［ラウンド］＝ラウンドに 1 回・×［ラウンド］＝今のラウンド数を掛ける・終わりの印つき＝ラウンド終了時・単独＝このラウンドの間', roundend: 'ラウンド終了時', usedslot: '使用済みの資源枠（自分が使った枠も）', pros: '繁栄度 +1（繁殖 1 段と同じく得点の倍率が上がる）', zero: '無料', ticket: 'ゲーム中に使える回数（使い切り）',
    or: 'どちらか選ぶ（2 つの並びの間）', empty: '手持ちが 0 の資源（条件の中）', follow: '追随（先駆のあとに着いた人）', starstep: '★の段（Lv3★・Lv5★＝強い報酬の段）', adj: '隣り合う（祭壇の払い口）', ban: 'できない（記号に重ねる）', lastround: '最終ラウンド（条件の中）', everyone: '全員（当てはまる人みな）', coopadv: '協調進出（協調を払って使用済みの資源枠に置く）', rapid: '急速形成（同じ系統の器官を 2〜3 枚続けて形成）', gather: '採集（E・G・P・協調のどれかを少し得る）', perlv: 'トラックの Lv（×［Lv］＝Lv 1 つにつき・色はそのトラック）', form: '器官の形態Ⅰ・Ⅱ・Ⅲ（何段目の器官か）', form1: '器官の形態Ⅰ（1 段目）', form2: '器官の形態Ⅱ（2 段目）', form3: '器官の形態Ⅲ（3 段目）', order: '手番順', start: '開始時（ゲームの始めから）', each: '〜するたび（条件の中）', slotres: 'その枠の資源（いま使った資源枠と同じ種類の資源）', lvtop: 'Lv6（トラックの最上段・条件の中）', oneof: '条件のうち 1 種だけ払う（値札の中）' };
  Object.assign(HINT, { lvfour: 'Lv4（4 本のトラックと星海の 4 段目）', lvfivestar: 'Lv5★（4 本の★の段の Lv5 と星海の Lv5）', lvthreestar: 'Lv3★（4 本の★の段の Lv3）', lincount: '器官を持つ系統の数（数字の数以上で受け取る・特殊器官は数えない）', thisround: 'このラウンドの間', basic: '基本形質＝強の値段が G20 以下の形質。無料で得る効果の対象' }); // O-99 の 2 段目（O-100 の絵） // O-147：基本形質
  HINT.circ = '前の条件の数がこの数以上のときだけ受け取る'; // O-187：小さな丸数字（多様）
  const TRK = { body: '身体', intel: '知性', social: '社会', metab: '代謝' };
  const WHEN = { '!': ['now', '即時（形成・取得・到達のときに 1 回）'], '手': ['inc', '収入時（毎回の収入フェイズ）'], '∞': ['perm', '永続（持っている間ずっと）'], '旗': ['end', '終了時'], '始': ['start', '開始時'], '巡': ['round', 'このラウンドの間'] }; // O-99 の 2 段目：6 つ目＝このラウンドの間（O-100 の絵） // O-86：5 つ目＝開始時（種族の能力）
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; kids.flat().forEach(k => { if (k === null || k === undefined || k === false) return; e.appendChild(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k); }); return e; }
  function ic(k) { const [b, tr] = String(k).split('.'); const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'ic ' + b + (tr ? ' trk-' + tr : '')); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#' + (ICO[b] || 'ico-gem')); s.appendChild(u); const t = document.createElementNS(NS, 'title'); t.textContent = tr && TRK[tr] ? JP[b] + '(' + TRK[tr] + ')' : (JP[b] || b) + (HINT[b] ? '：' + HINT[b] : ''); s.appendChild(t); return s; } // O-61：cull.body＝そのトラックの色の淘汰
  const isKey = (k) => !!ICO[String(k).split('.')[0]];
  const target = (k) => k.startsWith('~') ? el('span', 'fxword', k.slice(1)) : isKey(k) ? ic(k) : null;
  function whenBadge(w) { const [c, t] = WHEN[w]; const b = el('span', 'fxw w-' + c); b.title = t; if (w === '手') { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'wi'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#ico-income'); s.appendChild(u); b.appendChild(s); } else if (w === '旗' || w === '始' || w === '巡') { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'wi'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', w === '始' ? '#ico-start' : w === '巡' ? '#ico-thisround' : '#ico-flag'); s.appendChild(u); b.appendChild(s); } else b.appendChild(document.createTextNode(w)); return b; }
  function chip(cls, k, n) { // k＝記号キー or ~語
    const c = el('span', 'pc ' + cls); if (k === 'all') { c.title = JP.all; ['E', 'G', 'P'].forEach(x => c.appendChild(ic(x))); } else if (k === 'cb') { c.className = 'pc bonus cbper'; c.title = JP.cb; c.appendChild(ic('coop')); } /* O-51：協調加算は点線・地なし */ else if (k.startsWith('~')) c.appendChild(el('span', 'fxword', k.slice(1))); else { c.title = JP[k] || k; c.appendChild(ic(k)); }
    if (n !== '') c.appendChild(el('b', null, n)); return c; }
  function token(tk) {
    if (tk === '>') return el('span', 'po', '→');
    if (tk === '…') { const m = el('span', 'fxmore', '…'); m.title = 'ほかにも条件あり（マウスで全文）'; return m; }
    if (tk[0] === '#') return el('span', 'pbad', tk.slice(1).replace('R終了', 'R 終了'));
    if (/^x[\d.]+$/.test(tk)) return el('span', 'fxmul', '×' + tk.slice(1));
    if (tk === 'xR') { const f = el('span', 'fxmul fxxr', '×'), r = ic('round'), t = r.querySelector('title'); if (t) t.textContent = '×今のラウンド数'; f.appendChild(r); f.title = '×今のラウンド数'; return f; } // O-192：年輪＝今のラウンド数を掛ける（1/R＝ラウンドに 1 回と分ける）
    if (/^\+\d+$/.test(tk)) return el('span', 'fxmul', tk); // O-61：+1（枚数の上乗せ）
    if (tk === '$0') { const z = el('span', 'pc cost ptag fxzero'); z.title = '値札 0：' + HINT.zero; z.appendChild(el('b', null, '0')); return z; } // O-61：無料＝値札に 0
    if (tk[0] === '^') return ticket(tk.slice(1)); // O-61：回数＝切符に数字
    { const m = tk.match(/^(\d+)\/R$/); if (m) { const f = el('span', 'fxround'); f.appendChild(ticket(m[1])); f.appendChild(ic('round')); f.title = 'ラウンドに ' + m[1] + ' 回'; return f; } } // O-202：［切符 1］［ラウンド］（× は使わない） // O-61：1／［ラウンド］
    { const m = tk.match(/^≤(\d+)$/); if (m) { const f = el('span', 'fxcond fxle', '≤' + m[1]); f.title = m[1] + ' まで'; return f; } } // O-188：渇望＝前の札の資源を「20 まで」
    { const m = tk.match(/^≤([A-Za-z]+)(\d+)$/); if (m) { const f = el('span', 'fxcond fxle'); f.appendChild(ic(m[1])); f.appendChild(document.createTextNode('≤' + m[2])); f.title = JP[m[1]] + ' ' + m[2] + ' まで'; return f; } } // O-61：［E］≤10
    if (tk === 'i:or') return orSep(); // O-202：または＝字の「／」
    if (tk.startsWith('i:')) return ic(tk.slice(2));
    if (tk[0] === '%') return banned(tk.slice(1)); // O-86：できない＝記号に赤い円と斜線
    if (tk === '=先') { const f = el('span', 'fxeq', '＝'); f.appendChild(el('span', 'fxfirst', el('span', 'fxpar', '先'))); f.title = '先駆と同じ（強い報酬）'; return f; } // O-86：［追随］＝（先）
    if (tk[0] === '~') return el('span', 'fxword', tk.slice(1));
    { const m = tk.match(/^\+([a-zA-Z]+)([①-⑨])$/); if (m) { const c = chip('gain', m[1], ''); c.appendChild(el('sub', 'fxsub', m[2])); c.title = (JP[m[1]] || m[1]) + '：' + HINT.circ.replace('この数', m[2].charCodeAt(0) - 0x245F); return c; } } // O-187：資源の札の右下の小さな丸数字
    if (tk[0] === '+' || tk[0] === '-') { const body = tk.slice(1); let k, n; const m = body.match(/^(~[^:]+|[a-zA-Z]+):(.+)$/) || body.match(/^([a-zA-Z]+)(\d+|½)$/); if (m) { k = m[1]; n = m[2]; } else { k = body; n = ''; } return tk[0] === '+' ? chip('gain', k, /^[\d½]/.test(n) ? '+' + n : n) : chip('cost', k, n); }
    if (tk[0] === '↓') { const [t, k, n] = tk.slice(1).split(':'); const f = document.createDocumentFragment(); const tg = t ? target(t) : null; if (tg) f.appendChild(tg); const tag = el('span', 'pc cost ptag'); tag.title = '軽減'; if (k) tag.appendChild(ic(k)); tag.appendChild(el('span', 'dn', '↓')); tag.appendChild(el('b', null, n)); f.appendChild(tag); return f; }
    if (tk[0] === '?') { const m = tk.slice(1).match(/^(~[^↑]+|[a-zA-Z]+)(.*)$/); const f = el('span', 'fxcond'); f.appendChild(target(m[1])); if (m[2] === '↑') f.appendChild(ic('each')); else if (m[2]) f.appendChild(document.createTextNode(m[2])); f.appendChild(document.createTextNode('：')); return f; } // O-86：↑＝するたび
    if (tk[0] === '/') { const m = tk.slice(1).match(/^(~.+|[a-zA-Z]+)(\d*)(?::(.+))?$/); const f = el('span', 'fxper', '×'); if (m[2]) { const bx = el('span', 'pc fxperbox'); bx.appendChild(target(m[1])); bx.appendChild(el('b', null, m[2])); f.appendChild(bx); f.title = (JP[m[1]] || m[1].replace(/^~/, '')) + ' ' + m[2] + ({ organ: ' 枚', trait: ' 枚', invest: ' 個' }[m[1]] || ' つ') + 'につき'; } else { f.appendChild(target(m[1])); f.title = (JP[m[1]] || m[1].replace(/^~/, '')) + ' 1' + ({ organ: ' 枚', trait: ' 枚', invest: ' 個' }[m[1]] || ' つ') + 'につき'; } /* O-205：器官・形質は 1 枚・投入は 1 回 */ if (m[3]) f.appendChild(el('small', null, m[3])); return f; } // O-202：〜につき＝×［絵］・単位が 2 以上は札の中に数字
    if (tk[0] === '=') { const m = tk.slice(1).match(/^([a-zA-Z]+)(\d*)$/); const f = el('span', 'fxeq', '＝'); f.appendChild(ic(m[1])); if (m[2]) f.appendChild(el('b', null, m[2])); f.title = '～として数える'; return f; }
    if (tk[0] === '@') { const free = tk.endsWith('!'); const k = tk.slice(1).replace(/!$/, ''); const f = el('span', 'fxact'); f.title = JP[k] + (free ? '（手番なし＝コマを使わない）' : ''); f.appendChild(ic(k)); if (free) f.appendChild(noTurn()); return f; }
    if (WHEN[tk]) return whenBadge(tk);
    return document.createTextNode(tk);
  }
  // O-52：「手番なし」＝コマ（ワーカー）の絵に赤い斜線の丸（字なし）
  function noTurn() { const w = el('span', 'fxnoturn'); w.title = '手番なし（コマを使わない）'; w.appendChild(ic('W')); const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'nt'); s.setAttribute('viewBox', '0 0 16 16'); s.innerHTML = '<circle cx="8" cy="8" r="6.6" fill="none" stroke="#d63b2f" stroke-width="1.8"/><line x1="3.4" y1="12.6" x2="12.6" y2="3.4" stroke="#d63b2f" stroke-width="1.8"/>'; w.appendChild(s); return w; }
  // O-86：できない＝記号に赤い円と斜線を重ねる（ico-ban）
  function banned(k) { const w = el('span', 'fxban'); w.title = (JP[String(k).split('.')[0]] || k) + 'はできない'; w.appendChild(ic(k)); const b = ic('ban'); b.classList.add('ov'); w.appendChild(b); return w; }
  function closeFirst(g) { /* O-52：かっこは中身の最初と最後の記号にくっつけて折り返す（かっこだけが 1 行に残らない） */
    const it = g.items, nw = () => el('span', 'fxnw'); if (!it.length) return; const a = nw(); a.appendChild(el('span', 'fxpar', '(先')); a.appendChild(it[0]); g.appendChild(a);
    for (let k = 1; k < it.length - 1; k++) g.appendChild(it[k]);
    const z = it.length > 1 ? nw() : a; if (it.length > 1) { z.appendChild(it[it.length - 1]); g.appendChild(z); } z.appendChild(el('span', 'fxpar', ')')); }
  function line(s, full) { const tks = s.split(/\s+/).filter(Boolean); const d = el('div', 'fxl'); if (full) d.title = full; let i = 0; if (WHEN[tks[0]]) { d.appendChild(whenBadge(tks[0])); i = 1; } else d.appendChild(el('span', 'fxw w-none')); const b = el('span', 'fxt'); let grp = null; for (; i < tks.length; i++) { if (tks[i] === '(先') { grp = el('span', 'fxfirst'); grp.title = '先駆がさらに得るぶん（身体・知性・社会・代謝の★の段は、E を払って進んだ人も）'; grp.items = []; b.appendChild(grp); continue; } if (tks[i] === ')' && grp) { closeFirst(grp); grp = null; continue; } if (grp) grp.items.push(token(tks[i])); else if (/^\?[a-zA-Z]+\d+$/.test(tks[i]) && tks[i + 1]) { const w = el('span', 'fxnw fxtier'); const c = token(tks[i]); if (c.lastChild && c.lastChild.nodeType === 3 && c.lastChild.data === '：') c.lastChild.data = ''; w.appendChild(c); w.appendChild(token(tks[++i])); b.appendChild(w); } /* O-99 の 2 段目：段の条件（［系統の数］n）は次の 1 つと離さない・幅のため「：」は付けない */ else b.appendChild(token(tks[i])); } if (grp) closeFirst(grp); d.appendChild(b); return d; } // O-52：(先 … ) ＝先駆の上乗せ
  // lines → 要素。label＝行頭の札（強・弱・先駆・追随）
  function render(ls, full, label) { const d = el('div', 'fx'); ls.forEach((s, i) => { const l = line(s, full); if (label && i === 0) l.insertBefore(el('span', 'fxlab', label), l.firstChild); else if (label) l.insertBefore(el('span', 'fxlab blank'), l.firstChild); d.appendChild(l); }); return d; }

  // O-51：協調加算＝［資源 +1／協調］（点線・地なし・小さめ）／自己複製の［P +5／身体 Lv］
  function orSep() { const o = el('span', 'fxor', '／'); o.title = 'または（どちらか選ぶ）'; return o; } // O-202
  function ticket(n) { const z = el('span', 'fxtk'); z.title = '回数 ' + n + '：' + HINT.ticket; const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'tk'); s.setAttribute('viewBox', '0 0 20 16'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#ico-ticket'); s.appendChild(u); z.appendChild(s); z.appendChild(el('b', null, n)); return z; }
  function cbPer(k, title) { const c = el('span', 'pc bonus cbper'); c.title = title || '協調加算：協調 1 つにつき、この枠の資源 +1'; c.appendChild(ic(k)); c.appendChild(el('b', null, '+1')); const f = el('span', 'fxper', '×'); f.appendChild(ic('coop')); c.appendChild(f); return c; }
  function perLv(k, n, tr, title) { const c = el('span', 'pc bonus cbper'); if (title) c.title = title; c.appendChild(ic(k)); c.appendChild(el('b', null, n)); const f = el('span', 'fxper', '×'); f.appendChild(ic('perlv.' + tr)); c.appendChild(f); return c; } // O-86：［P +5／Lv(身体)］
  function perChip(k, n, word, title) { const c = el('span', 'pc bonus cbper'); if (title) c.title = title; c.appendChild(ic(k)); c.appendChild(el('b', null, n)); c.appendChild(el('span', 'fxper', '×', el('span', 'fxword', word))); return c; }
  // O-61（§114）：補足の記号（記号の一覧・ガイド・早見表で同じ並びと文）
  const EXTRA = [['i:cull i:cull.body i:cull.intel i:cull.social i:cull.metab', HINT.cull], ['i:altar', HINT.altar], ['i:sporgan', HINT.sporgan], ['i:herd', HINT.herd], ['i:invest', HINT.invest], ['i:lineage', HINT.lineage], ['i:traitw', HINT.traitw], ['i:traits', HINT.traits], ['i:flip', HINT.flip], ['i:spflip', HINT.spflip], ['i:round i:roundend', 'ラウンド：' + HINT.round], ['1/R', '回数：［切符 1］［ラウンド］＝ラウンドに 1 回'], ['^1', '回数：' + HINT.ticket], ['i:usedslot', HINT.usedslot], ['$0', '値札 0：' + HINT.zero], ['+pros1', HINT.pros],
    ['i:lvfour', HINT.lvfour], ['i:lvthreestar', HINT.lvthreestar], ['i:lvfivestar', HINT.lvfivestar], ['i:lincount', HINT.lincount], ['i:or', 'か：／（どちらか選ぶ）'], ['i:empty', HINT.empty], ['i:starstep', HINT.starstep], ['i:follow =先', HINT.follow + '＝（先）＝先駆と同じ'], ['i:adj', HINT.adj], ['%launch %coopadv', HINT.ban + '（緊急進出・協調進出はできない）'], ['i:lastround', HINT.lastround], ['i:everyone', HINT.everyone], ['i:coopadv', HINT.coopadv], ['i:rapid', HINT.rapid], ['i:gather', HINT.gather], ['i:perlv.body i:perlv.intel i:perlv.social i:perlv.metab', HINT.perlv], ['i:form1 i:form2 i:form3', HINT.form], ['i:order', HINT.order], ['i:each', HINT.each], ['+slotres6', HINT.slotres], ['?lvtop↑', HINT.lvtop], ['-oneof', HINT.oneof], ['i:basic', HINT.basic], ['i:traitnow', HINT.traitnow], ['i:again', HINT.again], ['i:flipw', HINT.flipw], ['i:oracle', HINT.oracle], ['i:orasame', HINT.orasame], ['i:grace', HINT.grace], ['i:organone', HINT.organone], ['i:incnow', HINT.incnow]]; // O-86／O-93 // O-147：基本形質の印
  // 記号の一覧（凡例）
  function legend() {
    const d = el('div', 'fxlegend');
    const row = (sym, txt) => el('div', 'fxlr', el('span', 'fxls', sym), el('span', 'fxld', txt));
    const L = (s) => line(s, null);
    d.appendChild(el('h4', null, 'いつ'));
    Object.keys(WHEN).forEach(w => d.appendChild(row(whenBadge(w), WHEN[w][1] + (w === '∞' ? '。ラウンド終了時の効果はラウンド終了の記号' : ''))));
    d.appendChild(el('h4', null, '並び'));
    [['手 +E6', '得る（緑地・いつも ＋）'], ['! -P20 > +gem1', '払う（赤地）→ 得る'], ['∞ ↓trait:G:6', '軽減：対象の後に赤い値札（G が 6 安い）'], ['∞ ?star↑ +E6', '条件：記号＋「：」（星海を 1 段上げるたび E+6）'], ['手 +E4 /organ', 'につき：×［絵］（器官 1 枚につき）'], ['! +bless1 /organ3', '札の中の数字＝ひと組の数（×［器官 3］＝器官 3 枚につき）'], ['∞ =trait1', '～として数える（形質 1 枚）'], ['! @join!', '手番なし（コマに赤い斜線）で行う行動・無料で取る'], ['∞ i:launch x4', '倍・回数：× 数字'], ['手 +E2 xR', '×［ラウンド］＝今のラウンド数を掛ける（ラウンド 3 なら E+6）'], ['∞ =trait4 …', '書ききれない：マウスを当てると全文'], ['! +L1 (先 +P30 )', '（先 …）＝先駆がさらに得るぶん（身体・知性・社会・代謝の★の段は、E を払って進んだ人も）'], ['手 ?lincount +E① +G② +P③ +any④ +4', '小さな丸数字＝前の条件の数がその数以上のときだけ受け取る（系統の数 3 なら E・G・P に +4）']].forEach(([s, t]) => d.appendChild(row(L(s), t)));
    d.appendChild(el('h4', null, '記号'));
    const g = el('div', 'fxlicons'); ['E', 'G', 'P', 'L', 'coop', 'gem', 'bless', 'trait', 'organ', 'breed', 'up', 'rslot', 'star', 'join', 'launch', 'any'].forEach(k => g.appendChild(el('span', null, ic(k), JP[k]))); g.appendChild(el('span', null, chip('gain', 'all', '+4'), '全種')); g.appendChild(el('span', null, cbPer('E'), '協調加算（＋1×［協調］＝協調 1 つにつき +1）')); d.appendChild(g);
    d.appendChild(el('h4', null, '補足の記号')); EXTRA.forEach(([s, t]) => d.appendChild(row(L(s), t))); // O-61
    return d;
  }

  // 星海の段：額（赤地）→ 痕跡、先駆の選択肢、Lv6 の先着・後着・神の裁定。withCost＝この局の額（無ければ「額」の語）
  function star(st, lv, withCost) {
    const R = R_(st), S = R.star; if (!on(st) || !S) return null; const c = withCost && st.shared && st.shared.starCards ? G.starCost(st, lv) : null;
    const pay = c ? Object.keys(c).filter(k => c[k]).map(k => '-' + k + c[k]).join(' ') : '~額'; const ct = c ? G.starCostText(c) : `額（${G.STAR_CARD_NAME}の 2 種）`;
    const top = G.starTop(st, lv), LG = G.starTopGems(R), SJ = S.top && S.top.judge, g = G.starGem(st, lv), F = G.starFirstDef(st, lv), fg = F ? G.starFirstGem(st, lv) : 0;
    const full = `${ct}を払う` + (top ? `。${R.timeWords === 2 ? '即時' : R.timeWords ? '到達時' : '着いたとき'}：先駆（最初に着いた 1 人）＝痕跡+${LG.first}・祝福+1。${R.timeWords === 2 ? '即時' : R.timeWords ? '到達時' : '着いたとき'}：追随（2 人目から・全員）＝痕跡+${LG.later}（祝福なし）${SJ ? `。終了時（着いた順に関係なく Lv6 の全員）：祝福+${SJ}（神の裁定）` : ''}` : ` → 痕跡+${g}${F && S.followPros && F.pros !== undefined ? ` か ${g - S.followPros > 0 ? `痕跡+${g - S.followPros}・` : ''}繁栄度+1` : ''}${F ? `。先駆は 痕跡+${fg}${F.pros !== undefined ? ` か 痕跡+${F.pros}・繁栄度+1` : ''}` : ''}`);
    const parts = top ? [{ lines: ['! ' + pay] }, { first: true, lines: ['! +gem' + LG.later + ' (先 ' + (LG.first - LG.later > 0 ? '+gem' + (LG.first - LG.later) + ' ' : '') + '+bless1 )'] }].concat(SJ ? [{ lines: ['旗 i:everyone +bless' + SJ] }] : []) // O-52：Lv6 は 4 本と同じ形（後着が基本・（先 …）＝先着の上乗せ）
      : [{ lines: ['! ' + pay + ' > +gem' + g + (F && S.followPros && F.pros !== undefined ? ' i:or ' + (g - S.followPros > 0 ? '+gem' + (g - S.followPros) + ' ' : '') + '+pros1' : '')] }].concat(F ? [{ label: '先駆', first: true, lines: ['! +gem' + fg + (F.pros !== undefined ? ' i:or ' + (F.pros ? '+gem' + F.pros + ' ' : '') + '+pros1' : '')] }] : []);
    return { parts, full: R.timeWords === 2 && !top ? full.replace('を払う → ', 'を払う。即時、') : full, top: !!top, star: !!F }; // O-195：星海の段も「即時、」 // O-130：★は Lv3・Lv5 だけ（Lv6 は★なし）
  }
  // 一覧（ガイドの「カードの記号一覧」・テスト）：T32 の器官・特殊器官・形質・トラックの報酬・恩寵枠
  function all(st) {
    const out = [], R = R_(st);
    (R.organSet || []).forEach(l => [1, 2, 3].forEach(t => { const id = l + t; out.push({ group: '器官（' + G.LINEAGES[l] + '）', id, name: G.ORGANS[id].name, lines: lines(st, 'organ', id), full: organFull(st, id) }); }));
    ['SpE', 'SpG', 'SpP', 'SpC', 'SpM'].forEach(id => { if (R.spFlip) { out.push({ group: '特殊器官', id, name: G.ORGANS[id].name, label: '表', lines: lines(st, 'organ', id), full: organFull(st, id) }); out.push({ group: '特殊器官', id, name: G.ORGANS[id].name, label: '裏', lines: lines(st, 'organ', id + '_b'), full: organFull(st, id, true, true) }); } else out.push({ group: '特殊器官', id, name: G.ORGANS[id].name, lines: lines(st, 'organ', id), full: organFull(st, id) }); }); // T63（O-170）：表と裏
    (R.traitPool ? G.traitSortView(st, R.traitPool) : []).forEach(id => ['s', 'w'].forEach(w => out.push({ group: '形質', id, name: G.TRAITS[id].name, label: w === 's' ? '強' : '弱', lines: lines(st, 'trait', id, w), full: traitFull(st, id, w === 's') })));
    G.TRACKS.forEach(t => { for (let l = 2; l <= 6; l++) { const nm = G.TRACK_INFO[t].name + ' Lv' + l + (l === 3 || l === 5 ? '★' : ''); const full = trackFull(st, t, l); if (trackSplit(st, t, l)) ['s', 'w'].forEach(w => out.push({ group: '進化トラック', id: t + l, name: nm, label: l === 6 ? (w === 's' ? '先駆' : '追随') : (w === 's' ? '強' : '弱'), lines: lines(st, 'track', [t, l], w), full })); else out.push({ group: '進化トラック', id: t + l, name: nm, lines: lines(st, 'track', [t, l]), full }); } });
    if (R.star && R.star.lv1) for (let lv = 1; lv <= G.STAR_MAX; lv++) { const x = star(st, lv, false); x.parts.forEach(pt => out.push({ group: '進化トラック', id: 'star' + lv, name: G.STAR_NAME + ' ' + G.starLvText(st, lv) + (x.star ? '★' : ''), label: pt.label, lines: pt.lines, full: x.full })); }
    if (R.oracle) Object.keys(R.oracle.cards).forEach(id => out.push({ group: '神託', id, name: R.oracle.cards[id].name || R.oracle.cards[id].text, lines: lines(st, 'oracle', id), full: R.oracle.cards[id].text })); // O-99 の 2 段目
    ((R.tribute && R.tribute.pool) || []).forEach(id => out.push({ group: '恩寵枠', id, name: G.SLOT_BY_ID[id].name, lines: lines(st, 'trib', id), full: G.slotText(st, id) }));
    return out;
  }
  G.FX = { or: orSep, SETS, ORGAN, TRAIT, TRACK, TRIB, ORACLE, EXTRA, HINT, JP, on, txt, organFull, traitFull, trackFull, lines, trackSplit, star, render, line, legend, all, ic, WHEN, cbPer, perChip, perLv, banned };
})();
