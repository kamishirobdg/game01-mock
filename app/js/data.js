/* game01 デジタルモック — 静的データ（design.md 2026-10-18 時点）
   すべて仮値。名称は機能名＋ID（二段名は未確定）。 */
(function (G) {
  'use strict';

  G.ROUNDS = 7;
  G.TRACKS = ['body', 'intel', 'social', 'metab'];
  G.TRACK_INFO = {
    body:   { name: '身体',   color: 'red',   jp: '赤', res: 'P' },
    intel:  { name: '知性', color: 'blue',  jp: '青', res: 'G' },
    social: { name: '社会',     color: 'white', jp: '白', res: 'coop' },
    metab:  { name: '代謝', color: 'green', jp: '緑', res: 'E' },
  };
  G.STEP_COST = [0, 2, 3, 5, 8]; // index = 現在Lv（1→2 は STEP_COST[1]）※現行値。実際の参照は G.RULESETS[st.rules]
  G.BASE_INCOME = { E: 3, G: 1, P: 4 };  // E は G.RULESETS[st.rules].incE が優先
  // 試作：ルールセット（meta.rules）。v1＝現行（design.md）／t1＝初回テストプレイ後の仮値セット（design.md 未変更・A/B比較用）
  //   step=進行コスト(index=現在Lv)／incE=基礎E収入／gemPt=宝石1個の点数（×係数）／devPt=形質・協調1つの点数／organPt=器官1枚の点数／regimePt=体制完成
  //   incG/incP=基礎G/P収入／massCost・massMin=大量消費／breed=繁殖コスト2段／scoreMode='add'（加算）|'mult'（形質×宝石色数・器官×協調〔上限4〕）
  //   gauge=係数ゲージ（コマは全てW・AT/強Wなし）／noUpgrade=形質買い替えなし／organExcl=器官の場の各カードは1R1人／noAlt=代替払いなし／x1=拡張x1を含む
  //   massDiscLv=身体Lv4/Lv5の大量消費軽減（各）／mbDisc=増殖暴走の身体大量消費軽減／mcDisc=耐性の軽減（T2以降は大量消費P12に合わせて縮小）
  const base = { incG: 1, incP: 4, massCost: 20, massMin: { other: 8, body: 10 }, breed: [30, 50], massDiscLv: 5, mbDisc: 8, mcDisc: 6, scoreMode: 'add', gauge: false, noUpgrade: false, organExcl: false, noAlt: false, x1: false };
  G.RULESETS = {
    v1: Object.assign({}, base, { name: '現行', step: [0, 2, 3, 5, 8], incE: 3, gemPt: 10, devPt: 7, organPt: 0, regimePt: 50 }),
    t1: Object.assign({}, base, { name: '仮値セットT1', step: [0, 3, 5, 8, 13], incE: 2, gemPt: 2, devPt: 3, organPt: 2, regimePt: 15 }),
    // T2（2026-10-18・ユーザー承認の推奨案）：基礎収入ゼロ（生命核のみ）・掛け算得点・係数ゲージ・形質買い替えなし・器官1R1人・代替払いなし・Pコスト再スケール・拡張x1込み
    t2: Object.assign({}, base, { name: '仮値セットT2', step: [0, 3, 5, 8, 13], incE: 0, incG: 0, incP: 0, gemPt: 2, devPt: 3, organPt: 2, regimePt: 15, massCost: 12, massMin: { other: 6, body: 6 }, breed: [20, 35], massDiscLv: 2, mbDisc: 4, mcDisc: 3, scoreMode: 'mult', gauge: true, noUpgrade: true, organExcl: true, noAlt: true, x1: true }),
  };
  // T3（2026-10-18）：T2をベースに、トラックは対応する収集物の数が閾値に達すると自動で上がる（Eでの進行は廃止・適応進化のみ可）。得点は宝石×係数＋体制に戻す（形質・器官・協調はトラック経由で宝石に化ける）
  //   gates[track][目標Lv] = 必要数。緑=器官枚数／青=形質枚数／白=協調トークン数／赤=個体数の投入回数（繁殖変換＋大量消費）
  //   Eでの進行は制限なし（収集で上がる段はEを払わずに済む、という関係）。器官の場は8系統24枚・1R1人の制限なし（弱版の意味を残す）
  G.RULESETS.t3 = Object.assign({}, G.RULESETS.t2, { name: '仮値セットT3', scoreMode: 'add', devPt: 0, organPt: 0, organExcl: false, organLineages: 8, gates: { metab: [0, 0, 3, 6, 9, 12], intel: [0, 0, 2, 4, 6, 8], social: [0, 0, 2, 4, 6, 8], body: [0, 0, 1, 2, 3, 4] } });
  // T4（2026-10-19・試作）：T3 の土台（基礎収入ゼロ・収集物で自動進行・係数ゲージ・買い替えなし・代替払いなし・x1）を維持し、歪みを構造で正す
  //   ①P系コストを現行v1に戻す（大量消費20〔下限8・身体10〕・繁殖30/50・身体Lv4/5軽減-5・MB-8・MC-6）②協調の自己参照を切る＝社会トラック報酬から協調を外す（Lv2 P+6／Lv3★強 Wなし実行権+1・弱 P+10／Lv5★強 権+2・弱 権+1）
  //   ③協調の新しい入手経路＝群体E/G を「P6を払い 資源＋協調+1」に再設計（herd）④大量消費(社会)は協調+2 ⑤協調加算（資源スロット+協調数）は最大+4 ⑥赤ゲートのP投入＝繁殖変換＋大量消費(身体)のみ
  //   ⑦身体Lv5★強の排他無視は1ラウンド1回 ⑧器官の場＝6系統18枚（累積3＋機能3を抽選）・各カード1R1人 ⑨知性Lv4↗＝形質購入コスト-1（恒久）⑩ゲート：緑3/6/9/12・青2/4/6/9・白2/4/6/8・赤1/2/3/4
  G.RULESETS.t4 = Object.assign({}, G.RULESETS.t3, { name: '仮値セットT4', massCost: 20, massMin: { other: 8, body: 10 }, breed: [30, 50], massDiscLv: 5, mbDisc: 8, mcDisc: 6,
    msCoop: 2, coopBonusCap: 4, scanCoop: 1, organCost: [[3, 1], [4, 1], [6, 1]], lineageCoefMax: 2, organEscalate: 3, traitShared: true, herd: true, herdCost: 6, socialRewards: 'shield', pInvKinds: 'bodyOnly', body5Once: true, organLineages: 6, organExcl: true, intel4: 'traitDisc',
    gates: { metab: [0, 0, 3, 6, 9, 12], intel: [0, 0, 2, 4, 6, 9], social: [0, 0, 2, 4, 6, 8], body: [0, 0, 1, 2, 3, 4] } });
  // T5（2026-10-19・試作＝T4＋身体の別性能化 D-6「生命核軸」）：
  //   全員：収入時、保有している生命核1個につき E+1（lYield。その収入で受け取る分は数えない）。基礎収入ゼロはT4のまま
  //   身体トラック（bodyAxis='L'）：ゲート＝生命核を投入した回数（代用払い・緊急発進・適応進化）1/2/3/4。報酬は「Lの質」＝
  //     Lv2 利回りの資源をLごとにE/Gから選べる／Lv3★強 今すぐL+1＋緊急発進の対象に形質購入・宝石セット・大量消費を追加・弱 L+1／Lv4 1L＝E4/G4＋利回りでPも可／Lv5★強 利回り2倍＋L+1・弱 L+1
  //   大量消費(身体)は全員のP→宝石の出口として残す。身体Lv4/5の軽減（massDiscLv）とLv5★強の排他無視は廃止。利回りが強ければ身体の価値を上げる方向で調整する（上限・半減はしない＝ユーザー方針）
  //   2026-10-19 ユーザー判断：利回りは2（1では全員が即投入）、身体ゲートは奇数個 1/3/5/7（覚えやすさ優先。7投入は終盤になるが、E進行と別口のL獲得で補う）
  G.RULESETS.t5 = Object.assign({}, G.RULESETS.t4, { name: '仮値セットT5', bodyAxis: 'L', lYield: 2, massDiscLv: 0, body5Once: false, step: [0, 3, 5, 8, 13, 21], gates: Object.assign({}, G.RULESETS.t4.gates, { body: [0, 0, 1, 3, 5, 7] }) });
  // 終盤のE/G出口（試作フラグ・observe --set で比較。既定は無効）：
  //   maxLv=6（全トラックにLv6＝Eで買う段〔step[5]〕・痕跡+1・先着なし・自動進行はLv5まで）／crystal={E:15,G:8}（共用アクション「結晶化」＝EまたはGを払って祝福+1）
  //   premium=true（上位形質4種をGで購入）／gemsetShared=true＋gemsetEscalate=3（宝石セットを排他なしにし、購入ごとに+3G）／breedE=[24,40]（繁殖変換をEでも払える）
  // T6（2026-10-20・試作）：T5＋終盤の出口＋身体の得点化。ユーザー方針＝得点を抑えない・資源に見合うリターン・余らせない・手が尽きない
  //   maxLv=6（全トラック Lv6＝E21で宝石+1・先着なし）／gemsetShared（宝石セット共用）＋gemsetEscalate=5（購入ごとに+5G）
  //   身体の得点化：S1 bodyLv4Gem（Lv4で痕跡+1）／S3 lCrystal=2（Lv4で解放：L2→祝福+1・排他なし・W）／S2 lEndGem={per:2,max:2}（終了時、保有L2個につき祝福+1・上限2）
  //   rounds（ラウンド数。未指定なら G.ROUNDS=7。--set=rounds=8 で比較）
  //   2026-10-20 計測（AI8）を受けて既定に追加：bodyNoE（身体はL投入のみ・Eでは進めない。混合の独走が縮み赤が立つ）・rhLife（律動T1を生命核版に）・mmCost=14（大量消費(代謝)）
  //   2026-10-20 ユーザー判断：bodyNoE は外す（ルールの複雑化・特別扱いを避ける）。個人カードは現状では寄与がないため noCards で無効化（ドラフト省略）し他の調整に専念
  //   2026-10-20 ユーザー採用：Lv6＝L6-A 転換（lv6Convert：Lv6 に達した色は終了時、その色の収集物3個につき祝福+1。身体＝保有L・知性＝形質・社会＝協調・代謝＝器官）
  //   身体の葛藤設計：B4 結晶化を Lv2 から解放（lCrystalLv=2）／B2 Lv4 のゲートは「5投入のうち1回は2個以上を同時投入」（bodyBulkLv4）／B7 身体のE進行コストを1段高く（bodyStep 5/8/13/21・Lv6 は21）
  //   2026-10-20 計測（AI11）：S2（終了時の保有L祝福）は「抱える」側を後押しし結晶化が使われないため外す。一括投入は2個では制約にならず3個に
  G.RULESETS.t6 = Object.assign({}, G.RULESETS.t5, { name: '仮値セットT6', maxLv: 6, gemsetShared: true, gemsetEscalate: 5, bodyLv4Gem: true, lCrystal: 2, lCrystalLv: 2, lEndGem: null, rhLife: true, mmCost: 14, noCards: true,
    lv6Convert: 3, bodyBulkLv4: 3, bodyStep: [0, 5, 8, 13, 21, 21],
    // 2026-10-20 第10部（AI12）：利回りは R1〜3＝2・R4〜7＝1（投入の終盤偏りを平準化・ばらつき半減）、繁殖変換を L3 でも払える（生命核ルートに係数の供給源）
    yieldByRound: [0, 2, 2, 2, 1, 1, 1, 1], breedL: 3,
    // 2026-10-20 第11部（AI13）：協調が初めて8に達したら係数+1（協調ルートに係数の供給源）、共用アクション「群れの結晶」協調3→祝福+1（協調を点にするか残すかの葛藤）
    coop8Coef: true, coopCrystal: 3,
    // 2026-10-20 第12部（AI14）：身体Lv2（1投入）で L+1（L総量7→8。生命核ルートの L 不足を緩和・専念者の計測でばらつき109→68）
    body2L: true,
    // 2026-10-20 人間テスト1戦目（ルームJAK9C・491点）の手筋を受けて：形質コストの下限＝元コストの半分（切上。翻訳系統＋遺伝記憶でG1になるのを防ぐ）／知的跳躍・身体覚醒の+2段はLv5まで（Lv6は飛び越えない）／身体Lv6の転換は保有Lでなく投入回数
    traitHalfFloor: true, jumpMaxLv: 5, lv6ConvertBodyInv: true,
    // 2026-10-20 ユーザー指示：適応進化は機能していない（メリットを提示できていない）ため削除
    noAdapt: true,
    // 2026-10-20 種族（第13部・計測 species_20261020）：群泳双盤は E収入+1を廃止し初期資源 E6 G3 P10（案A＝全種族の平均順位が2.45〜2.60に揃った）。万列協和衆の協調2は資源を削っても突出するため協調1のまま
    speciesMod: { manta: { stock: { E: 6, G: 3, P: 10 }, mantaP: 0, mantaIncE: 0 } },
    // 2026-10-20 ユーザー提案：大量消費(社会)は協調+3（群体E/Gの協調+1と差をつける。計測で他ルートへの影響なし）
    msCoop: 3 });
  // 試作フラグ（observe --set）：lv6E=30（Lv6 のEコストを全トラック統一）／traitCostMul=1.5（形質のGコスト倍率・切上）／organCost=[[E,G],…]（器官コスト）／rounds=5
  // 変更候補の試作フラグ（2026-10-20・observe --set で比較）：
  //   bodyNoE=true（身体はEでは進めない＝L投入のみ。Lv6はEで可）／traitGateBoost=true（割引系形質をゲート加速に：DB＝身体の投入+1・DI＝形質+1・DA＝選んだ色の収集+1・DV＝全色+1〔強。弱は半分〕。DG＝毎R最初の形質購入-3G/-2G）
  //   traitCostTweak=true（DV 8/6→6/5・DG 7/5→5/4・MB 7/5→5/4）／cardBoost=1.5（個人カードの獲得量×1.5・切上）／rhLife=true（律動T1＝建造時L+1・1Lの価値+1〔強〕／L+1〔弱〕）／mmCost=14（大量消費(代謝)のコスト）
  // 第10部の試作フラグ（observe --set）：yieldByRound=[0,2,2,2,1,1,1,1]（R別利回り）／lInvPerRound=true（身体ゲートの投入は1R1回だけ加算）／investPrepay=true（投入時に残R数ぶんのE即時）
  //   breedL=3（繁殖変換をLでも）／body5Coef=true（身体Lv5★強＝係数+1）／crystalLv4Rate=1（Lv4以降の結晶化はL1）／massL=2（大量消費(身体)をLでも）
  // 第11部（協調を点に結ぶ）の試作フラグ：coop8Gem（協調が初めて8で痕跡+1）／bypassCoopFull（協調発進の枠は協調加算上限なし）／coopCrystal=3（共用「群れの結晶」協調3→祝福+1）
  //   gemsetCoopDisc（宝石セット −協調÷2）／social4Gem（社会Lv4に痕跡+1）／coop8Coef（協調が初めて8で係数+1）／herdCoop=2（群体E/Gの協調+2）／msGem（大量消費(社会)に痕跡+1）／msCost（大量消費(社会)のコスト）
  // 第12部（生命核ルートの底上げ）の試作フラグ：body2L（身体Lv2で L+1）／body2Gem（身体Lv2で痕跡+1）／lValueLv2（1L＝E4 を Lv2 から）／crystalE=2（結晶化に E+2）
  //   lv6ConvertBodyInv（身体Lv6の転換を投入回数で）／body3YieldAdd（Lv3★強＝L+1＋利回り+1/L。緊急発進の対象拡大は無し）
  // T7（2026-10-20・第14部）：T6＋器官と形質の役割再編。器官＝トラックの色に対応する3段階の成長（代謝/転写/群心/脈動/促進/連結から4系統）・コスト4E+1G/6E+2G/9E+3G（弱はG0）
  //   形質＝突然変異12種（Gのみ・能力ごとの値段・割引は転写系の器官だけ・下限なし）。収入系・細かい割引の形質は廃止。形質4/7枚目で係数+1。大量消費(知性)＝G9以下の形質1種
  G.RULESETS.t7 = Object.assign({}, G.RULESETS.t6, { name: '仮値セットT7',
    organSet: ['Mg', 'Tl', 'Hc', 'Pu', 'Cx', 'Li'], organPick: 4, organSetBeginner: ['Mg', 'Tl', 'Hc', 'Pu'], organLineages: 0,
    organCost: [[4, 1], [5, 2], [7, 2]], organCostBy: { Pu: [[5, 1], [6, 2], [8, 2]] }, organEscalate: 0,
    // 2026-10-22 ユーザー採用（第27部）：器官は「早い者が安い」＝各カード1R1人なし・効果は先着も後続も同じ・後続は後追い料 +1E（T8 で +3E）。形質は「早い者が強い」のまま
    organExcl: false, organSameEffect: true, organLateFee: 1,
    endMajorityGem: true, endMajorityMinLv: 2,
    regimePt: 0, noRegime: true,
    lInvestByCount: true, nbCrystalInvest: true, // 2026-10-25 ユーザー採用（献身 案2）：強は献上（生命核）で払った L も身体の収集物に // 2026-10-24 ユーザー判断：身体の収集物（生命核の投入）は払った回数でなく「個数」で数える（ゲート 1/3/5/7 は据え置き） // 2026-10-24 ユーザー判断：体制完成（4系統1枚ずつ→収入+1・終了時+15点）は T1 の値が残っていただけで機能していないため廃止
    // 2026-10-23 ユーザー採用（第32〜33部）：献上＝資源を祝福に換える経路を統一。共用は定額・各品目1ラウンド1回（遺伝子 G6／生命核 L2／協調4。R6 からエネルギー E12／個体数 P24 が開く＝「神の到来」）。
    //   早取りの恩寵枠（R6 から・1R1人ずつ）＝エネルギー E8／個体数 P16／宝石 E10+P10→痕跡。研究（知性Lv4）＝献上（遺伝子）が1ラウンドに何度でも。数値は基準単位（T8 は3倍）
    tribute: { openRound: 6, shared: { E: 12, P: 24 }, flatG: 6, onceEach: true,
      // 2026-10-24 ユーザー採用（第35部）：恩寵枠は「点数化」から「強力で多彩な一手」へ。候補5枚（pool）から毎ゲーム pick 枚を抽選して R6 に開く（1R1人）。旧枠 TE/TP/TR（E→祝福・P→祝福・E+P→痕跡）は定義だけ残す（--set で比較用）
      //   TO 器官の恩寵＝器官1枚を無料（後追い料なし）＋同じ手番にもう1枚を半額／TT 形質の恩寵＝G4（T8 G12）で形質2枚まで無料／TA 錬金＝痕跡の色を2個まで替える／TB 神の加護＝置いたとき資源枠1つを使用済みでも即時に実行（倍）＋このラウンドの残りの手番、資源枠の獲得量が倍（協調加算・コストはそのまま。計測で −18点だったため即時枠を追加）／TJ 跳躍＝トラック進行を2回（同じでも別でも）・合計コスト −8E（T8 −24E。−15E では使用者 −9点）
      slots: { TE: { E: 8 }, TP: { P: 16 }, TR: { E: 10, P: 10, real: true }, TO: { kind: 'organ', half: true }, TT: { kind: 'trait', G: 4, n: 2 }, TA: { kind: 'alchemy', n: 2 }, TB: { kind: 'boost', mul: 2, instant: true }, TJ: { kind: 'leap', n: 2, disc: 8 } },
      pool: ['TO', 'TT', 'TB', 'TJ'] /* 2026-10-28 ユーザー採用（第41部 B1）：錬金 TA を除外（色の廃止）。旧 ['TO','TT','TA','TB','TJ'] */, pick: 3 }, gemsetEscalate: 0, // 2026-10-23 ユーザー採用（第30部 B1・試行）：終了時、各トラックの単独首位（Lv2 以上）にその色の痕跡+1
    traitChoice: true, // 2026-10-22 ユーザー採用：形質は「強は1枚だけ・早い者勝ち、弱は何枚でも」＝強が残っていても弱（安い）を選べる。先着が弱を選べば強は次の人に残る // 2026-10-22 脈動は全員が3枚そろえる（完成2.7/戦）ため系統別に+1E lineageCoefMax: 2, rhLife: false, // 2026-10-20 採用①：T3まで育てる価値を出すためなだらかに
    traitPool: ['NC', 'NL', 'MC', 'DG', 'NB', 'MB', 'NF', 'DV', 'NM', 'NR', 'JI', 'JB', 'NE', 'NS', 'NP'], sporeCap: 3, // 2026-10-28 第42部：NE/NS/NP 追加（15種）・胞子の上限（T8 は 10）
    // 2026-10-22 全面見直し（第25部）：値段は実効値（×0.75 を廃止）。E換算の価値と T8 の実測（取得数・所持者の得点差）から
    //   群居 7/5（×3 の世界では協調の価値が下がる）・長命 10/8（L+2≈E60 で全員が買っていた）・増殖暴走 10/6（効果を半減→各段-15P に変更）・跳躍 11/8・身体覚醒 13/10（弱を全員が買っていた）
    //   使われない形質を値下げ：耐性 5/4・遺伝記憶 5/4・献身 5/3・適応放散 5/4・突然変異 6/5・擬態 7/5・先見 6/5
    traitCosts: { JI: [11, 8], JB: [13, 10], DV: [6, 5], MB: [10, 6], MC: [5, 4], DG: [5, 4], NC: [7, 5], NB: [5, 3], NM: [7, 5], NL: [10, 8], NF: [6, 5], NR: [5, 4], NE: [3, 2], NS: [3, 2], NP: [3, 2] },
    traitHalfFloor: false, traitCoef: [3, 6] /* 2026-10-28 ユーザー採用（第41部 C4）：コンボ廃止の補填。旧 [4, 7] */, armTraitMax: 5 /* 2026-10-29 ユーザー決定：九腕の初期形質の上限 G21→G15（T8） */, miMaxCost: 7, miCount: 2 /* 2026-10-29 ユーザー決定：design.md どおり2種（九腕の突出は初期形質の上限 G15 と初期資源で抑える・AI55） */, armNoInstant: true, // 閾値は実効値（旧 9×0.75）。九腕の初期形質は即時効果（!・◆）のものを除く dgDisc: [3, 2], firstBonusStrict: true,
    hc1Coop: [1, 1], ncCoop: [2, 1], // 採用③：協調の抑え（群心点 +1・群居 +2/弱+1）
    reserveE: 3, reserveG: 2, p8: 10, // 採用④：手詰まり対策（予備動員 E+3/G+2・P増加 +10）
    // 採用⑤：初期資源は全種族、各資源を強アクション（E5／G3／P10）の0.5〜1.5回分でバランスよく。合計は種族の特性分を差し引いて揃える（群泳は特性なしの代わりに多め）
    speciesMod: { wing: { stock: { E: 5, G: 2, P: 8 } }, arm: { stock: { E: 3, G: 2, P: 6 } } /* 2026-10-29 ユーザー採用（AI55）：九腕 E12 G9 P18 → E9 G6 P18（T8）。大量消費(知性) 2種・群心核/呼吸核の復旧で突出した九腕の抑制 */, ant: { stock: { E: 5, G: 2, P: 6 }, coop: 2 } /* 2026-10-22 採用：初期協調2 */, manta: { stock: { E: 7, G: 4, P: 12 }, mantaP: 0, mantaIncE: 0 } }, // 2026-10-23 第34部：群泳 P14→12（T8 P42→36）。献上で P の余りが点になり群泳が 1.6（63%）に突出したため。献上の P の行（P72/P48）は物差しで E の行より高い（E43/E29 相当）ので据え置き
    // 2026-10-20 ユーザー採用（第15部 R1）：生命核の利回りは全て P（保有L1個につき P+3・逓減なし）／身体報酬は P 版（Lv3★ 1L＝E4/G4・Lv4 痕跡＋利回り2倍・Lv5★ 1L＝E5/G5）／大量消費 P28／協調8到達は係数でなく痕跡+1
    yieldRes: 'P', lYield: 3, yieldByRound: null, bodyRewards: 'P', massCost: 28, coop8Coef: false, coop8Gem: true,
    // 2026-10-20 ユーザー採用（第16部 AI21）：協調加算は＋協調数の半分（切り捨て）＝資源全体を倍にした場合と同じ効き。上限なし（ユーザー判断）。資源倍化は今後の数値調整で実施予定（その時点で＋協調数に戻す）。K3 消費型は保留案
    //   群心核（Hc3）は上限が無くなったので「協調加算の端数を切り上げ（強は＋社会のゲート+1）」に差し替え（hc3RoundUp）
    coopMode: 'half', coopBonusCap: undefined, hc3RoundUp: true,
    // 2026-10-21 ユーザー採用（第19〜21部）：G を払う先取り枠「模倣」（G4・自分を含む誰かが到達済みの Lv2／Lv3★ の !即時効果を1つ。◆生命核の L+1 は対象外）と「発現」（G10・痕跡+1・先着なし）。
    //   知性の報酬＝学習（Lv3★強：G枠を今すぐ1回 G0・排他無視／弱：G枠の G -1 恒久）・研究（Lv4：宝石セットの値上がり無効）・洞察（Lv5★強：常に強のみ／弱：G+6）。形質の割引は知性から外す
    gSlots: true, mimicCost: 4, expressCost: 12, intelRewards: 'learn',
    // 2026-10-22 ユーザー採用（AI25）：形質×0.75・発現 G12・群れの結晶 協調4（献身の協調側 -1 は無し＝nbCoopDisc）・協調発進 協調3（bypassCoopCost）・社会の自動進行 2/5/8/11
    coopCrystal: 4, nbCoopDisc: false, bypassCoopCost: 3, mbBreedDisc: 15,
    jumpNoFirst: true, lv6First: true, // 2026-10-28 ユーザー採用（第40部）：跳躍形質で着いた★は後着扱い（K2）／Lv6 は先着＝痕跡+1＋祝福+1・後着＝痕跡+1（案B）
    gates: Object.assign({}, G.RULESETS.t6.gates, { metab: [0, 0, 2, 4, 7, 10], social: [0, 0, 2, 5, 8, 11] }),
    // 2026-10-22 ユーザー採用（第23部 AI29）：C2 2本係数＝痕跡×2×繁栄度（×3＋繁殖の段数・4段・全段 P50）＋祝福×2×成熟度（×3＋形質4/7枚目・系統完成〔上限+4〕）。手当て(a)は不採用
    coef2: { breedBase: 3, breedMax: 4, collectBase: 3, collectMax: 4 }, breed: [50, 50, 50, 50] });
  // T7 の追加検討（試作フラグ・observe --set）：
  //   yieldRes='P'＋lYield=N（生命核の利回りを全てPで受け取る・Lごとに P+N）＋yieldByRound=null（逓減なし）
  //   bodyRewards='P'（Pの利回り前提の身体報酬：Lv2 L+1・結晶化解放／Lv3★ 1L＝E4/G4＋強L+1／Lv4 痕跡＋利回り×2／Lv5★ 強 1L＝E5/G5＋L+1・弱 L+1）
  //   massCost=N（大量消費のP）／traitCoef=[]・lineageCoefMax=0（係数ゲージの上昇を形質と器官から外す）
  // 第19部 C2（2本係数）の試作フラグ：coef2={ breedBase:3, breedMax:2, collectBase:3, collectMax:4 }
  //   得点＝痕跡×gemPt×繁栄度（breedBase＋繁殖の段数）＋祝福×gemPt×成熟度（collectBase＋形質4/7枚目・系統完成・協調8 等の回数、上限 collectMax）
  //   手当て：massBodyVirtual=true（大量消費(身体)の痕跡を祝福に）／bodyLv4Gem=false（身体Lv4の痕跡なし）
  // 第16部（協調加算の見直し）の試作フラグ：coopMode='spend'（K3 消費型：資源枠で協調1個を払うとその枠の資源+coopSpendGain・1回の行動で1個まで・自動ボーナスなし）
  //   coopMode='half'（協調加算＝＋協調数の半分・切り捨て＝資源倍化の近似。T7 の既定）
  //   coopMode='tier'（K1 段階制：協調1〜3＝+1・4〜7＝+2・8＝+3）＋coopBonusSlots=['E5','G3','P8']（K2 ボーナスが付く枠を絞る）
  // 資源量を k 倍にした数値セットを作る（L・協調・収集物の個数・ゲート・段数は変えない）。エンジン側の直書きは R.scale で同じ倍率が掛かる
  G.scaleRuleset = function (base, k, extra) {
    const R = Object.assign({}, base); const m = (v) => v === undefined || v === null ? v : Math.round(v * k); // extra は倍化の後に適用（倍化後の単位の絶対値で上書き）
    ['massCost', 'mmCost', 'msCost', 'herdCost', 'p8', 'reserveE', 'reserveG', 'mimicCost', 'expressCost', 'lYield', 'incE', 'incG', 'incP', 'gemsetEscalate', 'mcDisc', 'mbDisc', 'crystalE', 'lv6E', 'coopSpendGain', 'massDiscLv'].forEach(key => { if (typeof R[key] === 'number') R[key] = m(R[key]); });
    { const mul = R.traitCostMul || 1; ['miMaxCost', 'armTraitMax'].forEach(key => { if (typeof R[key] === 'number') R[key] = m(Math.ceil(R[key] * mul)); }); } // 形質の値段の閾値：値段と同じく ×mul を先に適用（候補の顔ぶれを変えない）
    ['step', 'bodyStep', 'breed', 'dgDisc'].forEach(key => { if (Array.isArray(R[key])) R[key] = R[key].map(m); });
    if (R.massMin) R.massMin = { other: m(R.massMin.other), body: m(R.massMin.body) };
    if (R.organCost) R.organCost = R.organCost.map(([e, g]) => [m(e), m(g)]);
    if (R.organCostBy) { const ob = {}; Object.entries(R.organCostBy).forEach(([l, arr]) => { ob[l] = arr.map(([e, g]) => [m(e), m(g)]); }); R.organCostBy = ob; }
    if (R.traitCosts) { const mul = R.traitCostMul || 1; const tc = {}; Object.entries(R.traitCosts).forEach(([t, c]) => { tc[t] = c.map(x => m(Math.ceil(x * mul))); }); R.traitCosts = tc; R.traitCostMul = undefined; }
    if (R.speciesMod) { const sm = {}; Object.entries(R.speciesMod).forEach(([sp, v]) => { const o = Object.assign({}, v); if (o.stock) o.stock = { E: m(o.stock.E), G: m(o.stock.G), P: m(o.stock.P) }; if (typeof o.mantaP === 'number') o.mantaP = m(o.mantaP); if (typeof o.mantaIncE === 'number') o.mantaIncE = m(o.mantaIncE); sm[sp] = o; }); R.speciesMod = sm; }
    if (R.crystal) R.crystal = { E: m(R.crystal.E), G: m(R.crystal.G) };
    R.scale = (base.scale || 1) * k;
    Object.assign(R, extra || {});
    return R;
  };
  // T8＝T7 の資源3倍版（2026-10-22 ユーザー採用）：協調加算は「＋協調数」（半分・切り捨てを廃止）、群心核は「協調加算+1」（hc3Bonus）
  G.RULESETS.t8 = G.scaleRuleset(G.RULESETS.t7, 3, { name: '仮値セットT8（T7の資源3倍）', coopMode: undefined, coopMax: 12, sporeCap: 10, noCombo: true, gemPt: 1, pbGain: 50, /* 2026-10-31 ユーザー指示（第44部 AI57）：Pブースト G6→P+30 は P増加（P+30＋協調ぶん）と同値で支配されていたため P+50 に（物差し 価値÷コスト 0.75→1.25）。試作 pbCoop（協調加算の対象にする）は不採用 */ /* 2026-10-28 ユーザー採用（第41部）：宝石コンボと色を廃止（noCombo）・得点式の ×2 を削除（gemPt 2→1）。T8 の得点＝痕跡×繁栄度＋祝福×成熟度 */ gates: Object.assign({}, G.RULESETS.t7.gates, { social: [0, 0, 3, 6, 9, 12] }),
    hc3RoundUp: false, hc3Bonus: 1, mg3Inc: 2, /* 2026-10-29 修正：この3キーは lv6Pay 行末の // コメントに飲み込まれて v3.48〜v3.49 で無効になっていた（群心核のボーナス+3・呼吸核 全種+2） */
    lv6Pay: { body: { L: 5 }, intel: { G: 42 } /* 2026-10-29 G36 を計測（AI53）したが G での調整は保留 */, social: { coop: 8 }, metab: { E: 90 } }, // 2026-10-28 案B：Lv6 はその色の資源で払う（T8 の絶対値・仮値。E63 相当：L1≈9＋利回り・G1＝1.5E・協調1≈3E） /* 2026-10-28 ユーザー判断：協調の上限 8→12・社会のゲート 2/5/8/11→3/6/9/12（上限8では白だけ途中から E 必須だった）*/
    // 2026-10-22 形質の強／弱の選択制（traitChoice）に合わせて弱の値段を効果比で個別に（T8 単位の絶対値・第28部）：弱が安すぎると「安い収集物」として買い占められ、初期資源の多い種族が突出した
    tribute: Object.assign({}, G.RULESETS.t7.tribute, { shared: null }), // 2026-11-03 ユーザー決定（第49部・AI63・v3.55）：献上（エネルギー／個体数）を廃止し、最終ラウンドの祝福枠に一本化（7R・5R とも）
    mcMode: 'freeOnce', mcDiscWeak: 18, mcAfterCap: true, // 2026-11-04 ユーザー決定（第51部 C18・v3.59）：耐性＝強「次の大量消費1回を無料（コスト0）」・弱「大量消費 −18P（恒久）」。軽減は代謝/社会の固定コスト（mmCost/msCost）の後に引く＝代謝にも効く（旧「代謝は対象外」の例外を解消）。旧＝強 恒久 −18・弱 1回 −18（T7 以前はそのまま）
    finalSlotVg: { mode: 'add', vg: 1, noBypass: true }, // v3.55 祝福枠：最終ラウンド、空いている資源枠にコマを置くと資源に加えて祝福+1（Pブーストも対象。空き枠への緊急進出〔T18 以降〕も対象。協調進出・擬態・合流進出・Wなし実行は対象外。神の加護の今すぐの 1 回は T39〜T54 は instantVg で対象・T55 から対象外＝noBoost）（O-147 で処理に合わせて直した）
    traitCosts: { JI: [33, 27], JB: [39, 33], DV: [18, 15], MB: [30, 24], MC: [15, 12], DG: [15, 13], NC: [21, 17], NB: [15, 11], NM: [21, 18], NL: [30, 26], NF: [18, 15], NR: [15, 12], NE: [9, 6], NS: [9, 6], NP: [9, 6] } }); // mg3Inc＝呼吸核の収入（T8 の絶対値・2026-10-22 全種+3→+2：物差しの比 1.6→1.33） // 2026-10-22 ユーザー判断：2倍では協調の効きが残るため3倍（微調整の余地も広がる）
  // 2026-10-24 ユーザー採用：T9＝T7 の資源1倍（数字を直感的に）。協調は上限12・社会の自動進行 3/6/9/12・協調加算＝協調3個につき+1（coopMode 'third'＝T8 の「＋協調数」を 1/3 単位にした等価）・協調9到達で痕跡・群心核＝ボーナス+1。
  //   形質の値段は T8 の絶対値を 1/3 に丸めた（13→4・17→6・11→4・26→9）。呼吸核の収入 +2 は +1（1.5倍相当）。献上（協調）4・協調発進 3 は据え置き
  G.RULESETS.t9 = G.scaleRuleset(G.RULESETS.t7, 1, { name: '仮値セットT9（資源1倍・協調12）', coopMode: 'third', coopMax: 12, coopGemAt: 9, hc3RoundUp: false, hc3Bonus: 1, mg3Inc: 1,
    gates: Object.assign({}, G.RULESETS.t7.gates, { social: [0, 0, 3, 6, 9, 12] }),
    traitCosts: { JI: [11, 9], JB: [13, 11], DV: [6, 5], MB: [10, 8], MC: [5, 4], DG: [5, 4], NC: [7, 6], NB: [5, 4], NM: [7, 6], NL: [10, 9], NF: [6, 5], NR: [5, 4] } });
  G.VERSION = '5.82'; // 画面の表示用（README の版と合わせる。公開時は index.html の ?v= も上げる＝キャッシュ対策）
  // 2026-10-30 ユーザー試行：T8 の5ラウンド版（通常4＋神の到来1）。「全トラック・係数が上がり切る」のを防ぐ（AI56）。既定は T8（7R）のまま
  G.RULESETS.t8s = Object.assign({}, G.RULESETS.t8, { name: '仮値セットT8・5ラウンド（4＋神の到来1・試行）', rounds: 5, tribute: Object.assign({}, G.RULESETS.t8.tribute, { openRound: 5 }),
    lv6Pay: Object.assign({}, G.RULESETS.t8.lv6Pay, { body: { L: 3 } }),
    speciesMod: Object.assign({}, G.RULESETS.t8.speciesMod, { wing: Object.assign({}, G.RULESETS.t8.speciesMod.wing, { stock: { E: 12, G: 6, P: 18 } }), arm: Object.assign({}, G.RULESETS.t8.speciesMod.arm, { stock: { E: 9, G: 9, P: 18 } }), ant: Object.assign({}, G.RULESETS.t8.speciesMod.ant, { stock: { E: 15, G: 6, P: 24 } }) }) }); // 2026-11-04 ユーザー決定（第50部 E1・5R の試遊用）：v3.55 の祝福枠で九腕 41%・万列 11〜17% になったため、九腕 E12 G9 P18→E9 G9 P18・万列 E15 G6 P18→E15 G6 P24（t8s のみ。4人 3シード 16〜32%）。 // 2026-11-01 ユーザー決定（第45部 S12）：5R では光翼 E15 G6 P24→E12 G6 P18・九腕 E9 G6 P18→E12 G9 P18（種族 48/3/10/39%→28/18/32/22%）。// 2026-11-01 ユーザー決定（第45部）：5R では身体 Lv6 を L5→L3（L の入手は 5R で平均8.3・専念で9〜10。ゲート7＋L5＝12 は上限11を超えていた）。7R（t8）は L5 のまま
  // 2026-11-05 T10（第55〜59部・ユーザー決定）＝T8（v3.59 で凍結）＋共用盤の改訂（資源変換・予備動員・模倣・発現を撤去／復元・増幅を追加／パス）・弱形質の効果（第57部）・知性 Lv3★／Lv4 の作り直し・代謝 Lv4＝器官の G なし・E 進行＝二段進行＋自分で払って上げた★は強の報酬・跳躍形質の弱は +1 段（★なら強）・弱の値段 JI 21／JB 27
  G.RULESETS.t10 = Object.assign({}, G.RULESETS.t8, { name: '仮値セットT10（T8＋共用盤改訂・弱形質・E進行・知性/代謝Lv4）',
    gSlots: false, noConvert: true, noReserve: true, restore: { E: 9 }, amplify: { E: 15, lins: ['Mg', 'Tl', 'Cx', 'Li'], organs: ['Hc1', 'Hc2', 'Pu1', 'Pu2'], buildOnly: ['Hc1', 'Pu1'] }, /* 2026-11-06 ユーザー決定（第68部）：増幅は E24→15・対象＝数の効果を持つ器官全て（連結・群心点／網・脈動点／腺を追加。Hc3／Pu3／ゲート+1 は対象外） */ gather: { E: 6, G: 3, P: 9, coop: 1, coopCostP: 18 }, // 2026-11-05 v3.65 採集（第65部：協調は無料だと AI が 14 回/戦＝資源枠より強い。P18〔群体枠と同じ払い・資源なし〕で 3.8 回。E/G/P は 0.1 回＝パス並み）（パスの置き換え・ユーザー指示「パスの代わりになる程度に弱い」）：固定E強 E15・固定G強 G9・P増加 P30 の 4 割弱＝物差し E6≈6・G3≈4.5・P9≈5.4・協調1≈3＋ゲート
    weakTraits2: true, ncCoopW: 1, dgDisc: [6, 4], dgDiscW: 4, dvDisc: [6, 4], dvDiscW: 4, mbBreedDiscWeak: 15, mbDiscWeak: 12,
    intelRewards: 'trait', metab4: 'organNoG', paidStrong: true, firstBonusStrict: true, doubleStep: true,
    tributeOnceGame: true, tributeVg: 2, // 2026-11-05 ユーザー決定（第67部 案 B・v3.67）：献上（共用）＝祭壇 3 マス（遺伝子・生命核・協調）。各祭壇は 1 ゲームに 1 回・祝福+2（旧＝各品目 1R1回・祝福+1）。AI 計測＝得点不変（156→158）・Lv6 1.9→1.6・万列 11→24%
    yieldAfterL: true, // 2026-11-05 ユーザー決定（第62部 案 A）：収入は L+1 を受け取ってから利回り（受け取った L も数える）。全員 +P9/R。種族の崩れ（群泳 42〜51%・万列 6〜8%）は他の調整と一緒に見直す
    traitCosts: Object.assign({}, G.RULESETS.t8.traitCosts, { JI: [27, 21], JB: [33, 27] }), leapStrong: 'res', // 2026-11-06 ユーザー決定（第68部 案 A）：知的跳躍／身体覚醒の強＝+1 段＋色の資源（G+9／L+1）。値段 JI 33/21→27/21・JB 39/27→33/27（旧＝強は +2 段）
    speciesMod: Object.assign({}, G.RULESETS.t8.speciesMod, { ant: { stock: { E: 15, G: 3, P: 12 }, coop: 2 } }) }); // 2026-11-05 ユーザー指示（第61部）：万列の協調2＝群体2回分（約E34）＋恒久ボーナスに見合うよう初期資源を E15 G6 P18→E15 G3 P12（T10 で 40〜48%→29〜31%・2シード）
  G.RULESETS.t10s = Object.assign({}, G.RULESETS.t10, { name: '仮値セットT10・5ラウンド（4＋神の到来1）', rounds: 5, tribute: Object.assign({}, G.RULESETS.t10.tribute, { openRound: 5 }), lv6Pay: G.RULESETS.t8s.lv6Pay,
    speciesMod: Object.assign({}, G.RULESETS.t8s.speciesMod, { ant: { stock: { E: 15, G: 3, P: 18 }, coop: 2 } }) }); // 5R：t8s の E1（万列 E15 G6 P24）から同じ幅（G−3・P−6）を引く＝E15 G3 P18（第61部・5R の種族は揺れが大きく要再計測）
  // 2026-11-05 ユーザー指示（第63部・バランス調査・試作）：T11＝T10 の資源量をすべて 1/3（T7 の単位に戻す）＋協調加算＝協調 2 個ごとに +1（coopMode 'half'・切り捨て）。
  //   scaleRuleset が倍率を掛けるのは基準単位のキーだけなので、T8／T10 で絶対値（×3 の単位）で書いたキーはここで 1/3 に丸めて上書きする：復元 E9→3・増幅 E24→8・耐性 弱 −18→−6・増殖暴走 弱 繁殖 −15→−5／大量消費(身体) −12→−4・突然変異 [6,4]→[2,1]・Lv6 G42→14／E90→30・Pブースト P+50→+17・胞子の上限 10→3・呼吸核 +2→+1（T9 と同じ）。形質の値段・種族の初期資源・大量消費・繁殖・利回り・進行・器官は scaleRuleset が 1/3 に丸める（T9 と同じ丸め）
  G.RULESETS.t11 = G.scaleRuleset(G.RULESETS.t10, 1 / 3, { name: '仮値セットT11（試作：T10 の資源1/3・協調2個ごとに+1）', coopMode: 'half', coopRoundUp: false,
    restore: { E: 3 }, amplify: { E: 5, lins: ['Mg', 'Tl', 'Cx', 'Li'], organs: ['Hc1', 'Hc2', 'Pu1', 'Pu2'], buildOnly: ['Hc1', 'Pu1'] }, gather: { E: 2, G: 1, P: 3, coop: 1, coopCostP: 6 }, mcDiscWeak: 6, mbBreedDiscWeak: 5, mbDiscWeak: 4, dvDisc: [2, 1], dvDiscW: 1, dgDiscW: 1, sporeCap: 3, mg3Inc: 1, pbGain: 17,
    lv6Pay: { body: { L: 5 }, intel: { G: 14 }, social: { coop: 8 }, metab: { E: 30 } } });
  G.RULESETS.t11s = Object.assign({}, G.RULESETS.t11, { name: '仮値セットT11・5ラウンド（試作）', rounds: 5, tribute: Object.assign({}, G.RULESETS.t11.tribute, { openRound: 5 }), lv6Pay: Object.assign({}, G.RULESETS.t11.lv6Pay, { body: { L: 3 } }),
    speciesMod: G.scaleRuleset({ speciesMod: G.RULESETS.t10s.speciesMod }, 1 / 3).speciesMod });
  // 2026-11-07 ユーザー決定（第69部 3a＋K1）：T12＝t10s（5R）＋跳躍形質の強は「+1 段＋そのトラックのゲート+1」（色の資源をやめる）＋緊急発進・協調発進で使った資源枠は獲得量 2 倍（launchMul）。
  //   評価の基準は 5R（7R 版は作らない）。T12 から画面の「ルール数値」は RULES_VISIBLE だけを表示（過去のセットは ?rules= と計測スクリプトからは使える）
  G.RULESETS.t12 = Object.assign({}, G.RULESETS.t10s, { name: '仮値セットT12（5ラウンド：T10＋跳躍の強＝+1段＋ゲート+1・発進は獲得量2倍）', leapStrong: 'gate', launchMul: 2 });
  // 2026-11-07 ユーザー決定（第70部 §5・§6）：T13＝T12＋器官効果の第2版（organFx 2＝5R 向けの「建造時の効果」型）＋適応放散の強＝2 枚で完成＋弱の値段（DV・MB）。
  //   促進＝E・G の支払い割引（系統内の最大値。E＝進行・器官・スキャン・復元・増幅／G＝形質・器官）／連結＝建造時、持っている器官 1 枚につき（自分も含む・上限 liCap）E／好きな資源／転写＝建造時 G＋2 段目に知性のゲート+1・3 段目は形質 1 枚無料（G15 以下）／群心＝建造時 協調+2（1・2 段）／呼吸腺＝建造時 E+6／脈動腺＝建造時 L+1。
  //   連結は建造時だけの効果になったので増幅の対象から外す。changed＝この版で変えた効果・値段（画面に「改」を付ける。次の数値セットでは外す）
  G.RULESETS.t13 = Object.assign({}, G.RULESETS.t12, { name: '仮値セットT13（5ラウンド：T12＋器官効果の第2版・適応放散・弱の値段）', organFx: 2,
    cxDisc: [[3, 0], [6, 3], [9, 6]], liPer: [6, 6, 9], liCap: 6, liRes: [false, true, true], tlBuild: [6, 9, 0], tlFreeMax: 15, tlGateTier: 2, hc1Coop: [2, 2], hc2Coop: 2, mg2Build: 6, pu2L: 1, nrMode: 'two',
    traitCosts: Object.assign({}, G.RULESETS.t12.traitCosts, { NR: [18, 12], DV: [18, 9], MB: [30, 15] }),
    amplify: { E: 15, lins: ['Mg', 'Tl', 'Cx'], organs: ['Hc1', 'Hc2', 'Pu1', 'Pu2'], buildOnly: ['Hc1', 'Pu1'] },
    // 2026-11-07 v3.74（ユーザー指示「調整して公開して」）：器官の値段の一括調整＝value_scale の比（効果の価値÷手番込みのコスト）と items.js（2 シード）で並べ、脈動 +3E（点 15→18・腺 18→21・核 24 据え置き）・群心網 15→18・連結膜 12→9。代謝・転写・促進は据え置き（比 0.57〜1.0。転写・促進を AI が建てないのは AI 側の癖）。基準の表は [[12,3],[15,6],[21,6]]
    organCostBy: { Pu: [[18, 3], [21, 6], [24, 6]], Hc: [[12, 3], [18, 6], [21, 6]], Li: [[9, 3], [15, 6], [21, 6]] },
    changed: ['Cx1', 'Cx2', 'Cx3', 'Li1', 'Li2', 'Li3', 'Tl1', 'Tl2', 'Tl3', 'Hc1', 'Hc2', 'Mg2', 'Pu1', 'Pu2', 'NR', 'DV', 'MB'] });
  // 2026-11-08 ユーザー決定（第71部 §11〜§19）：T14＝T13＋ゲート+1 の全廃（群心核＝建造時 Wなし実行権+1／脈動核＝建造時 L+1＋1L＝E18／G18／転写腺＝建造時 弱の形質 1 枚を無料〔弱の値段 G12 以下〕／知的跳躍・身体覚醒の強＝+1 段＋痕跡+1。呼吸核のゲート+1 は据え置き）
  //   ＋適応放散＝2 枚で完成が 強 2 系統 G21／弱 1 系統 G12 ＋突然変異＝三段進行を 強 2 回／弱 1 回（割引をやめる）＋増幅→一気立て（同じ系統の器官を 2〜3 枚続けて建造・W 1 個・制限なし）＋光翼 P18→24
  //   ＋祭壇の内訳（§16 M-a）＝生命核 痕跡+2／遺伝子 痕跡+1＋祝福+1／協調 祝福+2 ＋繁殖変換（§19 S-c）＝P150 の 1 段と L3 の 1 段を同時に払える（増殖暴走の強＝それぞれ 2 段まで・各段 −45P の割引はやめる。弱は現行）。changed（「改」）は外す。
  //   計測用：Q-b（繁殖 P120）は --set breed=[120,120,120,120] で。
  G.RULESETS.t14 = Object.assign({}, G.RULESETS.t13, { name: '仮値セットT14（5ラウンド：T13＋ゲート全廃・一気立て・祭壇の痕跡・繁殖の同時払い）',
    noOrganGate: true, hc3Shield: 1, pu3L: 1, pu3Rate: 6, tlFreeTier2: 12, leapStrong: 'gem', nrTwoN: [2, 1], dvMode: 'triple', dvTriple: [2, 1], mbMode: 'multi', mbBreedN: 2,
    amplify: null, burst: { max: 3 }, tributeVg: { G: 1, L: 0, coop: 2 }, tributeReal: { G: 1, L: 2 },
    traitCosts: Object.assign({}, G.RULESETS.t13.traitCosts, { NR: [21, 12] }),
    speciesMod: Object.assign({}, G.RULESETS.t13.speciesMod, { wing: Object.assign({}, G.RULESETS.t13.speciesMod.wing, { stock: { E: 12, G: 6, P: 24 } }) }),
    changed: [] });
  // 2026-11-09 ユーザー決定（第71部 §23〜§26・ORDERS O-03）：T15＝T14＋器官の造り直し。
  //   差額払い（organCumulative：1 枚ずつは同じ系統の 1 つ前の段の定価を引いた差額・一気立ては各段の定価）／係数 B（lineageCoefAt：系統完成の成熟度+1 は 1・3 系統目）／
  //   促進 Cx・共生 NS・代替燃料 NE・適応放散 NR の廃止／代謝ゲート 2/4/6/8／代謝 Lv4＝特殊器官（metab4 'special'・場の 5 枚から先着 1 枚）／
  //   器官の恩寵＝系統 1 つを 1 段目の定価 1 回で 3 段目まで（toLineage）／新系統 孵化 Fk・神経 Nv・発光 Lm（8 系統から 4 を抽選・初心者固定は Mg/Tl/Hc/Pu のまま）
  G.RULESETS.t15 = Object.assign({}, G.RULESETS.t14, { name: '仮値セットT15（5ラウンド：T14＋器官の造り直し＝差額払い・系統完成 1/3 系統目・代謝Lv4 特殊器官・新系統 3）',
    organCumulative: true, lineageCoefAt: [1, 3], metab4: 'special', specialOrgans: ['SpE', 'SpG', 'SpP', 'SpC', 'SpM'], toLineage: true,
    organSet: ['Mg', 'Tl', 'Hc', 'Pu', 'Li', 'Fk', 'Nv', 'Lm'],
    gates: Object.assign({}, G.RULESETS.t14.gates, { metab: [0, 0, 2, 4, 6, 8] }),
    traitPool: G.RULESETS.t14.traitPool.filter(t => !['NE', 'NS', 'NR'].includes(t)),
    fkInc: 12, fk2Build: 24, nvTrait: true, nv2Inc: 3, nv3Vg: 1, lm1Inc: 3, lm2Vg: 1, lm3Vg: 1, lm3Real: 1,
    spInc: { SpE: { E: 3 }, SpG: { G: 2 }, SpP: { P: 5 }, SpC: { coop: 0.5 }, SpM: { E: 1, G: 1 } },
    changed: [] });
  // 2026-11-09 ORDERS O-05（第71部 §28・ユーザー承認）：T16＝T15＋器官の定価を全系統一律に 2 段目 +E3・3 段目 +E6 G3／特殊器官 循環腔 E+2 G+1・交信腔 E+1＋2 枚につき協調+1
  G.RULESETS.t16 = Object.assign({}, G.RULESETS.t15, { name: '仮値セットT16（5ラウンド：T15＋器官の定価 2 段目+E3・3 段目+E6 G3・特殊器官 2 枚の強化）',
    organCost: [[12, 3], [18, 6], [27, 9]],
    organCostBy: { Pu: [[18, 3], [24, 6], [30, 9]], Hc: [[12, 3], [21, 6], [27, 9]], Li: [[9, 3], [18, 6], [27, 9]] },
    spInc: { SpE: { E: 3 }, SpG: { G: 2 }, SpP: { P: 5 }, SpC: { E: 1, coop: 0.5 }, SpM: { E: 2, G: 1 } },
    spText: { SpC: '収入 器官 1 枚につき E+1 ＋ 2 枚につき 協調+1', SpM: '収入 器官 1 枚につき E+2 G+1' },
    changed: [] });
  // 2026-11-09 ORDERS O-07（第71部 §30・ユーザー承認）：T17＝T16＋光翼の初期 P24→P21・九腕の初期 E9→E15（O-06 の (h)）
  G.RULESETS.t17 = Object.assign({}, G.RULESETS.t16, { name: '仮値セットT17（5ラウンド：T16＋光翼 P21・九腕 E15）',
    speciesMod: Object.assign({}, G.RULESETS.t16.speciesMod, { wing: { stock: { E: 12, G: 6, P: 21 } }, arm: { stock: { E: 15, G: 9, P: 18 } } }),
    changed: [] });
  // 2026-11-10 ORDERS O-12（第71部 §36〜§38・ユーザー承認）：T18＝T17＋緊急進出（空いている資源枠にワーカーを置くとき生命核 1 個で獲得量 3 倍・使用済みの枠への緊急進出は廃止）・生命核→資源の廃止・連結（連結核＝完成した系統 1 つにつき好きな資源+12）・交信腔＝収入 協調+1・淘汰(代謝) E20+G20・社会 Lv6 の神の裁定＝祝福+3 固定
  G.RULESETS.t18 = Object.assign({}, G.RULESETS.t17, { name: '仮値セットT18（5ラウンド：T17＋緊急進出 3 倍・生命核→資源の廃止・連結・交信腔・淘汰(代謝)・社会 Lv6 の神の裁定）',
    launchFree: 3, noLToRes: true, liMode: 'lineage', liPer: [6, 6, 12], mmGain: 20, lv6Fixed: { social: 3 },
    spInc: Object.assign({}, G.RULESETS.t17.spInc, { SpC: { coopFlat: 1 } }),
    spText: Object.assign({}, G.RULESETS.t17.spText, { SpC: '収入 協調+1' }),
    changed: ['Li1', 'Li2', 'Li3', 'SpC'] });
  // 2026-11-11 ORDERS O-13（第71部 §44・§45・ユーザー承認）：T19＝T18＋#1〜#9。t19a＝#1〜#5 だけ（計測用の内部セット・画面には出さない）
  //   #1 呼び名（進出／合流進出）#2 合流進出＝得たその場で使う（joinNow）#3 代謝トラックと器官の収入は得たときにも 1 回（incNow）
  //   #4 代謝 Lv5★ 全種+8／+4・呼吸核 全種+4・神経網／発光点 G+6 #5 神経は各段 形質 2 枚ぶん（nvTrait: 2・知性の数えの全部）
  G.RULESETS.t19a = Object.assign({}, G.RULESETS.t18, { name: '計測用 T19a（T18＋O-13 #1〜#5：合流進出・収入の即時・収入の値・神経 2 枚ぶん）',
    joinNow: true, incNow: true, metab5Inc: [8, 4], mg3Inc: 4, nv2Inc: 6, lm1Inc: 6, nvTrait: 2,
    changed: ['Mg3', 'Nv1', 'Nv2', 'Nv3', 'Lm1'] });
  //   #6 資源枠（slotGain）#7 Lv6 のコスト #8 Lv6 の得点（先着 痕跡+3＋祝福+1／後着 痕跡+2）#9 知性の神の裁定は Lv4 のぶんを引かない（lv6IntelFull）
  G.RULESETS.t19 = Object.assign({}, G.RULESETS.t19a, { name: '仮値セットT19（5ラウンド：T18＋合流進出・収入の即時・神経 2 枚ぶん・資源枠の強化・Lv6 のコストと得点・知性の神の裁定）',
    slotGain: { E5: 20, G3: 12, EG: 12, GG: 8, ALL: [8, 4, 12] },
    lv6Pay: { body: { L: 5 }, intel: { G: 66 }, social: { coop: 12 }, metab: { E: 120 } },
    lv6Gems: { first: 3, later: 2 }, lv6IntelFull: true });
  // 2026-11-11 ORDERS O-14（第71部 §46・計測のみ）：T19 の切り分け用の内部セット（画面には出さない）
  G.RULESETS.t19b = Object.assign({}, G.RULESETS.t19, { name: '計測用 T19b（T19−器官の形成時の即時収入）', noIncNowOrg: true });
  G.RULESETS.t19c = Object.assign({}, G.RULESETS.t19b, { name: '計測用 T19c（T19b＋★の強は自動進化なら先着だけ）', autoWeak: true });
  G.RULESETS.t19d = Object.assign({}, G.RULESETS.t19c, { name: '計測用 T19d（T19c＋神経 1・1・2 枚ぶん・身体 Lv6 L4）', nvW: [1, 1, 2], lv6Pay: Object.assign({}, G.RULESETS.t19.lv6Pay, { body: { L: 4 } }) });
  G.RULESETS.t19e = Object.assign({}, G.RULESETS.t19, { name: '計測用 T19e（T19 の資源枠だけ T18 の値）', slotGain: undefined });
  // 2026-11-11 ORDERS O-15（第71部 §47 案 A・§48 ユーザー承認）：T20＝T19 − 器官の形成時の即時収入 ＋ ★の強は第59部どおり ＋ 神経 1・1・2 枚ぶん ＋ 身体 Lv6 L4（中身は O-14 の T19d と同じ）
  //   2026-11-11 ユーザー指示「収入を得たときに受け取るかは器官と代謝で合わせる。収入は即時に受け取らない方針でそろえる」→ T20 は収入の即時なし（incNow: false・代謝トラックの報酬も次の収入フェイズから）
  G.RULESETS.t20 = Object.assign({}, G.RULESETS.t19, { name: '仮値セットT20（5ラウンド：T19−収入の即時（代謝・器官とも次の収入から）・★の強は自力で上げた段だけ追随でも・神経 1・1・2 枚ぶん・身体 Lv6 L4）',
    incNow: false, noIncNowOrg: true, autoWeak: true, nvW: [1, 1, 2], lv6Pay: Object.assign({}, G.RULESETS.t19.lv6Pay, { body: { L: 4 } }) });
  G.spText = (R, id, flip) => (flip && R && R.spTextB && R.spTextB[id]) || (R && R.spText && R.spText[id]) || G.ORGANS[id].strong; // 特殊器官の効果文（数値セットで差し替え）・T63（O-170）flip＝裏返した後の文
  // T21（2026-11-11 ユーザー指示・試遊 T20-H1：人の卓で P1 が 292 点）＝T20 ＋ 献上（遺伝子）は生命核で払えない（noLTribute）＋ Lv6 のコストを上げる（既に十分な点数源なので割が悪くなってもよい）
  //   ユーザー指示（2026-11-12）：トラックごとに難しさは違ってよい。協調は 12 だけ（上限 12・ほかのコストは足さない）。主に知性と代謝のコストを上げる
  //   計測用：t21a＝知性 G84・代謝 E150（×1.25）／t21b＝知性 G99・代謝 E180（×1.5）。身体 L4・社会 協調12 は据え置き
  G.RULESETS.t21a = Object.assign({}, G.RULESETS.t20, { name: '計測用T21a（T20＋献上（遺伝子）の生命核代用なし＋知性・代謝 Lv6 ×1.25）', noLTribute: true, lv6Pay: { body: { L: 4 }, intel: { G: 84 }, social: { coop: 12 }, metab: { E: 150 } } });
  G.RULESETS.t21b = Object.assign({}, G.RULESETS.t20, { name: '計測用T21b（T20＋献上（遺伝子）の生命核代用なし＋知性・代謝 Lv6 ×1.5）', noLTribute: true, lv6Pay: { body: { L: 4 }, intel: { G: 99 }, social: { coop: 12 }, metab: { E: 180 } } });
  // T21（2026-11-12 ユーザー決定：A 案で試す）＝t21a と同じ
  G.RULESETS.t21 = Object.assign({}, G.RULESETS.t21a, { name: 'T21（T20＋献上（遺伝子）の生命核代用なし＋Lv6 のコスト 知性 G84・代謝 E150）' });
  // T22a〜T22d（2026-11-12・ORDERS O-17・計測のみ・第71部 §53）：代用払いの廃止はユーザー決定、置き換え・身体 Lv6 L6・最果ての痕跡は設計の案（承認待ち）
  G.RULESETS.t22a = Object.assign({}, G.RULESETS.t21, { name: '計測用T22a（T21−代用払い）', noLSub: true });
  G.RULESETS.t22b = Object.assign({}, G.RULESETS.t22a, { name: '計測用T22b（T22a＋置き換え：身体 Lv3★ 弱 P+30・Lv5★ 強 生命核+2・脈動核 緊急進出 4 倍）', body3WeakP: 30, body5StrongL: 2, pu3Launch: 4 });
  G.RULESETS.t22c = Object.assign({}, G.RULESETS.t22b, { name: '計測用T22c（T22b＋身体 Lv6 L6）', lv6Pay: Object.assign({}, G.RULESETS.t21.lv6Pay, { body: { L: 6 } }) });
  G.RULESETS.t22d = Object.assign({}, G.RULESETS.t22c, { name: '計測用T22d（T22c＋最果ての痕跡は Lv6 のいないトラックだけ）', endMajorityNoLv6: true });
  // T22（2026-11-12・ORDERS O-18・ユーザー承認・第71部 §57）＝T21 ＋ 代用払いなし ＋ 身体 Lv3★／Lv5★ を生命核と P に ＋ 脈動点 収入 P+15・脈動腺 収入 P+25・脈動核 緊急進出 4 倍（脈動は生命核を出さない）＋ 身体 Lv6 L3 ＋ 最果ての痕跡の廃止
  G.RULESETS.t22 = Object.assign({}, G.RULESETS.t21, { name: 'T22（T21＋代用払いなし・身体★と脈動の置き換え・身体 Lv6 L3・最果ての痕跡の廃止）', noLSub: true,
    bodyStar: { 3: { s: { L: 1, P: 30 }, w: { L: 1 } }, 5: { s: { L: 1, P: 60 }, w: { L: 1, P: 20 } } },
    pulseInc: { Pu1: 15, Pu2: 25 }, pu2L: 0, pu3L: 0, pu3Launch: 4,
    lv6Pay: Object.assign({}, G.RULESETS.t21.lv6Pay, { body: { L: 3 } }), endMajorityGem: false });
  // T23（ORDERS O-19・第71部 §62・2026-11-13 ユーザー承認）＝T22 ＋ 祭壇を払い口 5 つに作り替える（旧の献上 3 種＝遺伝子・生命核・協調は廃止）。
  //   altar.cost＝払い口の値段（種別に固定・割引なし・代用なし・絶対値）／altar.vg＝その人の何個目の献上かで祝福。各払い口は 1 ゲーム 1 回・1 手番。生命核の払い口は身体 Lv2 で解放（lCrystalLv）
  G.RULESETS.t23 = Object.assign({}, G.RULESETS.t22, { name: 'T23（T22＋祭壇を払い口 5 つに）', altar: { cost: { E: 60, G: 40, P: 120, coop: 6, L: 3 }, vg: [2, 2, 3, 3, 4] }, lCrystal: 0, coopCrystal: 0 });
  G.RULESETS.t23L = Object.assign({}, G.RULESETS.t23, { name: 'T23L（計測のみ・祭壇の値段と報酬を軽く）', altar: { cost: { E: 45, G: 30, P: 90, coop: 5, L: 2 }, vg: [2, 2, 2, 3, 3] } });
  // T24（O-20・第71部 §65）：T23＋試練（隠しセット・?rules=t24 でだけ）。試練 5 種を R1〜R5 に乱数で 1 種ずつ・額は種別×R・報酬は R で痕跡 +2／+2／+2／+3／+3。t24H・t24F は計測のみ
  G.RULESETS.t24 = Object.assign({}, G.RULESETS.t23, { name: 'T24（T23＋試練）', trial: { cost: { E: [20, 30, 45, 60, 75], G: [10, 20, 30, 40, 50], P: [30, 60, 90, 120, 150], coop: [1, 2, 3, 4, 5], L: [1, 1, 2, 2, 3] }, gem: [2, 2, 2, 3, 3] } });
  G.RULESETS.t24H = Object.assign({}, G.RULESETS.t24, { name: 'T24H（計測のみ・試練の額 約 1.5 倍）', trial: { cost: { E: [30, 45, 70, 90, 110], G: [15, 30, 45, 60, 75], P: [45, 90, 135, 180, 225], coop: [2, 3, 5, 6, 8], L: [2, 2, 3, 3, 4] }, gem: [2, 2, 2, 3, 3] } });
  G.RULESETS.t24F = Object.assign({}, G.RULESETS.t24, { name: 'T24F（計測のみ・試練の報酬 全 R 痕跡+2）', trial: Object.assign({}, G.RULESETS.t24.trial, { gem: [2, 2, 2, 2, 2] }) });
  // T25（O-23・第71部 §71〜§75）：T24 − 試練 ＋ 星海（進化で進める 5 本目のトラック・段のコスト＝着く段の条件カードの額）− 器官の後追い料。t25S・t25N は計測のみ
  G.STAR_NAME = '星海'; G.STAR_CARD_NAME = '星海の条件'; G.STAR_JUMP_NAME = '星渡'; // O-27：「星渡り」→「星渡」（全セットの表示） // 表示名はここだけで持つ（O-23：あとで差し替えやすく）
  { const STAR2 = { EG: { E: [10, 20, 30, 40, 50], G: [5, 10, 15, 20, 25] }, GP: { G: [5, 10, 15, 20, 25], P: [15, 30, 45, 60, 75] }, Pc: { P: [15, 30, 45, 60, 75], coop: [1, 1, 2, 2, 3] }, cL: { coop: [1, 1, 2, 2, 3], L: [1, 1, 1, 2, 2] }, LE: { L: [1, 1, 1, 2, 2], E: [10, 20, 30, 40, 50] } };
    const STAR1 = { E: { E: [20, 30, 45, 60, 75] }, G: { G: [10, 20, 30, 40, 50] }, P: { P: [30, 60, 90, 120, 150] }, coop: { coop: [1, 2, 3, 4, 5] }, L: { L: [1, 1, 2, 2, 3] } };
    // star.first[段]：先駆の段（3・5 段目）。先駆は「痕跡 gem+1」か「痕跡 pros・繁栄度 +1」を選ぶ（pros がなければ痕跡 +1 だけ）
    G.RULESETS.t25 = Object.assign({}, G.RULESETS.t24, { name: 'T25（T24−試練＋星海）', trial: null, organLateFee: 0, star: { cards: STAR2, gem: [2, 3, 4, 4, 5], first: { 3: { pros: 0 }, 5: { pros: 1 } } } });
    G.RULESETS.t25S = Object.assign({}, G.RULESETS.t25, { name: 'T25S（計測のみ・条件 1 種払い）', star: { cards: STAR1, gem: [2, 2, 3, 4, 5], first: { 3: { pros: 0 }, 5: { pros: 1 } } } });
    G.RULESETS.t25N = Object.assign({}, G.RULESETS.t25, { name: 'T25N（計測のみ・先駆の繁栄度なし）', star: Object.assign({}, G.RULESETS.t25.star, { first: { 3: {}, 5: {} } }) });
    // T26（2026-11-14・ORDERS O-26・ユーザー承認・第71部 §78〜§79・隠しセット）＝T25 ＋ 星海を Lv1〜Lv6 に（内部は 0〜5 のまま・表示は +1）・Lv5／Lv6 の値上げ（×6・×8）・最上段は Lv6 の扱い（先着 痕跡 3＋祝福 1・後着 痕跡 2・二段／三段進化では入れない・神の裁定 祝福 +2）・先駆は Lv4 だけ ＋ 代謝 Lv6 E100 ＋ 開拓の跳躍形質（JS・強 G40／弱 G35）
    const STAR3 = { EG: { E: [10, 20, 30, 60, 80], G: [5, 10, 15, 30, 40] }, GP: { G: [5, 10, 15, 30, 40], P: [15, 30, 45, 90, 120] }, Pc: { P: [15, 30, 45, 90, 120], coop: [1, 1, 2, 3, 4] }, cL: { coop: [1, 1, 2, 3, 4], L: [1, 1, 1, 2, 3] }, LE: { L: [1, 1, 1, 2, 3], E: [10, 20, 30, 60, 80] } };
    const STAR3L = { EG: { E: [10, 20, 30, 50, 70], G: [5, 10, 15, 25, 35] }, GP: { G: [5, 10, 15, 25, 35], P: [15, 30, 45, 75, 105] }, Pc: { P: [15, 30, 45, 75, 105], coop: [1, 1, 2, 3, 4] }, cL: { coop: [1, 1, 2, 3, 4], L: [1, 1, 1, 2, 3] }, LE: { L: [1, 1, 1, 2, 3], E: [10, 20, 30, 50, 70] } };
    const T25 = G.RULESETS.t25, star26 = { cards: STAR3, gem: [2, 3, 4, 4, 0], first: { 3: { pros: 0 } }, lv1: true, top: { judge: 2 } }; // lv1＝表示は Lv（内部の段＋1）／top＝最上段（内部 5＝Lv6）は 4 本の Lv6 と同じ（lv6Gems・先着の祝福+1・二段／三段進化では入れない）＋神の裁定 祝福 judge
    G.RULESETS.t26 = Object.assign({}, T25, { name: 'T26（T25＋星海 Lv1〜Lv6・Lv5／Lv6 の値上げ・代謝 Lv6 E100・星渡り）', star: star26, lv6Pay: Object.assign({}, T25.lv6Pay, { metab: { E: 100 } }), traitPool: T25.traitPool.concat(['JS']), traitCosts: Object.assign({}, T25.traitCosts, { JS: [40, 35] }) });
    G.RULESETS.t26L = Object.assign({}, G.RULESETS.t26, { name: 'T26L（計測のみ・星海の Lv5／Lv6 が ×5／×7）', star: Object.assign({}, star26, { cards: STAR3L }) });
    G.RULESETS.t26M = Object.assign({}, G.RULESETS.t26, { name: 'T26M（計測のみ・代謝 Lv6 E120）', lv6Pay: Object.assign({}, T25.lv6Pay, { metab: { E: 120 } }) });
    // T27（2026-11-14・ORDERS O-27・ユーザー承認・第71部 §79・§81）＝T26 ＋ 器官の系統「遊泳」（Pr1〜Pr3・propel）＋ 星渡の改定（star.jump 'half'＝着く Lv の 2 種のうち 1 種を 1.5 倍〔切り上げ〕払う・払わなければ進まない・星渡で着いても先駆・強 G15／弱 G12）＋ 星海の先駆を Lv3・Lv5 に（内部の段 2・4）
    const T26 = G.RULESETS.t26, star27 = Object.assign({}, T26.star, { first: { 2: { pros: 0 }, 4: { pros: 0 } }, jump: 'half' });
    G.RULESETS.t27 = Object.assign({}, T26, { name: 'T27（T26＋推進・星渡の片方払い・先駆を Lv3／Lv5 に）', organSet: T26.organSet.concat(['Pr']), propel: { pr1E: 6, pr2P: 6 }, star: star27, traitCosts: Object.assign({}, T26.traitCosts, { JS: [15, 12] }) });
    G.RULESETS.t27a = Object.assign({}, G.RULESETS.t27, { name: 'T27a（計測のみ・T27−推進）', organSet: T26.organSet.slice(), propel: null }); }
    // T28（2026-11-14・ORDERS O-29・ユーザー承認・第71部 §84〜§85・隠しセット）＝T27 ＋ 群心網の協調を +1 ずつに（形成時 hc2Coop・群体同期／融合 hc2Herd）＋ 星海で払った生命核を投入に数える（starLInvest）
    const T27 = G.RULESETS.t27; G.RULESETS.t28 = Object.assign({}, T27, { name: 'T28（T27＋群心網 +1/+1・星海の生命核を投入に）', hc2Coop: 1, hc2Herd: 1, starLInvest: true });
    G.RULESETS.t28a = Object.assign({}, T27, { name: 'T28a（計測のみ・T27＋星海の生命核を投入に）', starLInvest: true });
    // T29（2026-11-15・ORDERS O-30・ユーザー承認・第71部 §88〜§91・隠しセット）＝T28 ＋ ①祭壇 +2/+3/+4/+5/+6 ②星海の先駆 痕跡 +2（Lv3 5・Lv5 6＝star.first[].add）③代謝ゲート 3/6/9/12＋Lv3★ 強 収入 E/G+4（metab3Inc）・Lv5★ +10/+5 ④知性ゲート 2/4/7/10 ⑤知的跳躍＝形質 4／3 枚として数える（jiCount・段は上げない・痕跡なし）⑥身体覚醒＝生命核の投入数 +3／+2（jbInv・段は上げない・強の痕跡+1 はそのまま）⑦身体 Lv4 のまとめ払いの条件なし（bodyBulkLv4: 0）
    { const T28 = G.RULESETS.t28; const A = { altar: Object.assign({}, T28.altar, { vg: [2, 3, 4, 5, 6] }), star: Object.assign({}, T28.star, { first: { 2: { pros: 0, add: 2 }, 4: { pros: 0, add: 2 } } }) }, MG = { gates: { metab: [0, 0, 3, 6, 9, 12] } }, MR = { metab3Inc: 4, metab5Inc: [10, 5] }, IG = { gates: { intel: [0, 0, 2, 4, 7, 10] } }, JI = { jiCount: [4, 3] }, JB = { jbInv: [3, 2] }, BK = { bodyBulkLv4: 0 }; // ⑦（ユーザー決定 2026-11-15）：身体 Lv4 のまとめ払いの条件を外す
      const mk = (name, ...xs) => Object.assign({}, T28, ...xs, { name, gates: Object.assign({}, T28.gates, ...xs.map(x => x.gates || {})) }); // gates はトラックごとに重ねる
      G.RULESETS.t29 = mk('T29（T28＋祭壇・星海の先駆・代謝と知性のゲート・跳躍を数える形に）', A, MG, MR, IG, JI, JB, BK);
      G.RULESETS.t29a = mk('T29a（計測のみ・T28＋祭壇と星海の先駆）', A); G.RULESETS.t29b = mk('T29b（計測のみ・T28＋代謝のゲートと報酬）', MG, MR); G.RULESETS.t29c = mk('T29c（計測のみ・T28＋知性のゲートと知的跳躍）', IG, JI);
      G.RULESETS.t29d = mk('T29d（計測のみ・T28＋身体覚醒）', JB); G.RULESETS.t29e = mk('T29e（計測のみ・T28＋代謝のゲートだけ）', MG); G.RULESETS.t29f = mk('T29f（計測のみ・T28−身体 Lv4 のまとめ払いの条件）', BK); }
  // O-34（2026-11-16・計測のみ・第71部 §96・画面に出さない）＝T29 ＋ 淘汰（代謝）・自己複製を身体・知性の Lv で伸ばす：X1＝mmLv（E に〔身体 Lv−1〕×5・G に〔知性 Lv−1〕×5）／X2＝1 手で複数口（身体 Lv4 で 2・さらに知性 Lv4 で 3）／X3＝X1＋どちらか Lv4 で 2 口／X4＝X1＋自己複製の P に（身体 Lv−1＋知性 Lv−1）×5
  { const T29 = G.RULESETS.t29; G.RULESETS.t29x1 = Object.assign({}, T29, { name: 'T29X1（計測のみ・淘汰（代謝）に身体・知性の Lv）', mmLv: 5 }); G.RULESETS.t29x2 = Object.assign({}, T29, { name: 'T29X2（計測のみ・淘汰（代謝）を複数口）', mmMulti: 'both' });
    G.RULESETS.t29x3 = Object.assign({}, T29, { name: 'T29X3（計測のみ・X1＋どちらか Lv4 で 2 口）', mmLv: 5, mmMulti: 'either' }); G.RULESETS.t29x4 = Object.assign({}, T29, { name: 'T29X4（計測のみ・X1＋自己複製に身体・知性の Lv）', mmLv: 5, pbLv: 5 }); }
  // O-35（2026-11-16・計測のみ・第71部 §97・画面に出さない）＝T29 ＋ K（知性 Lv2 G+15・Lv3★ 弱 その場で G+15〔割引なし〕・Lv5★ 弱 G+25・強 G+25＋以後すべて強）／Y1＝K＋X1／Y2＝K＋淘汰（代謝）の E・G に（代謝 Lv−1）×5／Y3＝K＋淘汰 4 種の P を（代謝 Lv−1）×5 軽減／Y4＝Y1＋Y3 の軽減
  { const T29 = G.RULESETS.t29, K = { intelK: { g2: 15, g3w: 15, g5w: 25, g5s: 25 } }; G.RULESETS.t29k = Object.assign({}, T29, K, { name: 'T29K（計測のみ・知性の段の手直し）' }); G.RULESETS.t29y1 = Object.assign({}, T29, K, { name: 'T29Y1（計測のみ・K＋X1）', mmLv: 5 });
    G.RULESETS.t29y2 = Object.assign({}, T29, K, { name: 'T29Y2（計測のみ・K＋淘汰（代謝）に代謝の Lv）', mmLvMetab: 5 }); G.RULESETS.t29y3 = Object.assign({}, T29, K, { name: 'T29Y3（計測のみ・K＋淘汰の P を代謝の Lv で軽減）', massDiscMetab: 5 }); G.RULESETS.t29y4 = Object.assign({}, T29, K, { name: 'T29Y4（計測のみ・Y1＋Y3 の軽減）', mmLv: 5, massDiscMetab: 5 }); }
  // O-36（第71部 §98・計測のみ・画面に出さない）：I＝知性の段を「弱の形質を強に裏返す」能力に（intelFlip）／Z1＝I＋淘汰（代謝）に身体・知性の Lv（+5）＋淘汰 4 種のあと P が（代謝 Lv−1）×5 返る（massRetMetab）／Z2＝Z1 の上乗せを +3 に／Z3＝I＋Y2 の淘汰（代謝）／I9＝I で知性 Lv2 の G+9 を残す（参考）
  { const T29 = G.RULESETS.t29, I = { intelFlip: true }; G.RULESETS.t29i = Object.assign({}, T29, I, { name: 'T29I（計測のみ・知性の段を裏返しの能力に）' }); G.RULESETS.t29i9 = Object.assign({}, T29, I, { name: 'T29I9（計測のみ・I＋知性 Lv2 の G+9 を残す）', flipKeepG2: true });
    G.RULESETS.t29z1 = Object.assign({}, T29, I, { name: 'T29Z1（計測のみ・I＋淘汰（代謝）に身体・知性の Lv＋代謝で P が返る）', mmLv: 5, massRetMetab: 5 }); G.RULESETS.t29z2 = Object.assign({}, T29, I, { name: 'T29Z2（計測のみ・Z1 の上乗せを 1 段 +3 に）', mmLv: 3, massRetMetab: 5 }); G.RULESETS.t29z3 = Object.assign({}, T29, I, { name: 'T29Z3（計測のみ・I＋淘汰（代謝）に代謝の Lv）', mmLvMetab: 5 }); }
  // T30（2026-11-16・ORDERS O-37・ユーザー承認・第71部 §99 の 1.）＝T29 ＋ ①知性 Lv3★ 弱／Lv5★ 弱／Lv5★ 強を「弱の形質を強に裏返す」能力に（intelFlip・Lv2 は G+9 のまま＝flipKeepG2・枠の通り抜けなし）②淘汰（代謝）の E に（身体 Lv−1）×5・G に（知性 Lv−1）×5（mmLv）③淘汰 4 種のあと P が代謝 Lv×5 返る（massRetMetab＋lvTimes）＝O-36 の t29i9 の知性＋t29z1 の淘汰（リターンは Z1 より毎回 P5 多い）
  G.RULESETS.t30 = Object.assign({}, G.RULESETS.t29, { name: 'T30（T29＋知性の裏返し・淘汰（代謝）に身体・知性の Lv・淘汰で P が返る）', intelFlip: true, flipKeepG2: true, intelFlipSlot: false, mmLv: 5, massRetMetab: 5, lvTimes: true }); // lvTimes（O-37 追記・ユーザー決定）：式を「Lv×5」にそろえる＝淘汰（代謝）E15＋身体 Lv×5／G15＋知性 Lv×5（値は同じ）・P のリターンは代謝 Lv×5（Lv1 でも P5）
  // O-38（第71部 §99 の 2.・計測のみ・画面に出さない）＝T30 ＋ 知性 Lv4 だけ。V1＝祝福をやめ変異（同じ面）／V2＝祝福をやめ変異（強で受け取る）／V3＝祝福を残し V2 の変異を足す／V4＝祝福をやめ再発動（群居・長命の弱の効果）
  { const T30 = G.RULESETS.t30; G.RULESETS.t30v1 = Object.assign({}, T30, { name: 'T30V1（計測のみ・知性 Lv4＝変異〔同じ面〕）', intel4NoVg: true, intel4Mut: 'same' }); G.RULESETS.t30v2 = Object.assign({}, T30, { name: 'T30V2（計測のみ・知性 Lv4＝変異〔強で受け取る〕）', intel4NoVg: true, intel4Mut: 'strong' });
    G.RULESETS.t30v3 = Object.assign({}, T30, { name: 'T30V3（計測のみ・知性 Lv4＝祝福＋変異〔強〕）', intel4Mut: 'strong' }); G.RULESETS.t30v4 = Object.assign({}, T30, { name: 'T30V4（計測のみ・知性 Lv4＝再発動）', intel4NoVg: true, intel4Re: true });
    G.RULESETS.t30w1 = Object.assign({}, T30, { name: 'T30W1（計測のみ・淘汰の 2 人目＝協調 3）', massSecond: { pay: 'coop', n: 3 } }); G.RULESETS.t30w2 = Object.assign({}, T30, { name: 'T30W2（計測のみ・淘汰の 2 人目＝生命核 1）', massSecond: { pay: 'L', n: 1 } });
    G.RULESETS.t30w3 = Object.assign({}, T30, { name: 'T30W3（計測のみ・淘汰は 1 R に 2 人まで）', massSecond: { pay: null, n: 0 } });
    G.RULESETS.t30s0 = Object.assign({}, T30, { name: 'T30S0（計測のみ・祭壇は 1 手で 2 個まで）', altarDouble: { extraL: 0, perRound: false } }); G.RULESETS.t30s1 = Object.assign({}, T30, { name: 'T30S1（計測のみ・祭壇の 2 個目に生命核 1）', altarDouble: { extraL: 1, perRound: false } });
    G.RULESETS.t30s2 = Object.assign({}, T30, { name: 'T30S2（計測のみ・祭壇は 1 手で 2 個まで・1 R に 1 回）', altarDouble: { extraL: 0, perRound: true } }); } // O-39（第71部 §101・計測のみ）・O-43（第71部 §105 の 2.・計測のみ）
  // T31（2026-11-17・ORDERS O-44・ユーザー承認・第71部 §106）＝T30 ＋ A. 淘汰の 2 人目（協調 3 または生命核 1 個・打つ人が選ぶ）B. 知性 Lv5★ 強の裏返しは 3 枚まで C. 祭壇は 1 手に払い口 2 つまで・同じ R の自分の 2 回目以降の祭壇の手は手ごとに生命核 1 個を足す（投入に数える）
  G.RULESETS.t31 = Object.assign({}, G.RULESETS.t30, { name: 'T31（T30＋淘汰の 2 人目・先駆の裏返し 3 枚まで・祭壇は 1 手 2 個まで）', massSecond: { pay: 'either', coop: 3, L: 1 }, flip5sMax: 3, altarDouble: { extraL: 0, perRound: false, repeatL: 1 } });
  // T32（2026-11-17・ORDERS O-47・ユーザー承認・第71部 §108）＝T31 ＋ 探索・復元を削除／恩寵枠の候補＝器官の恩寵・神の加護・進化の恩寵・祭壇の恩寵・命の恩寵・繁殖の恩寵（形質の恩寵を外す）／自己複製 手番→P40（払いなし・緊急進出の対象）／特殊器官 蓄電嚢 E4・遺伝嚢 G3・貯蔵腔 P8／発光腺 祝福+2・発光核 痕跡+1＋祝福+2
  { const T31 = G.RULESETS.t31; G.RULESETS.t32 = Object.assign({}, T31, { name: 'T32（T31＋探索・復元を削除・恩寵 6 種から 3 つ・自己複製 P40・特殊器官と発光の値上げ）', noScan: true, restore: null,
      tribute: Object.assign({}, T31.tribute, { slots: Object.assign({}, T31.tribute.slots, { TAL: { kind: 'altarHalf' }, TLF: { kind: 'life', L: 3 }, TBR: { kind: 'breedHalf' } }), pool: ['TO', 'TB', 'TJ', 'TAL', 'TLF', 'TBR'] }),
      pbG: 0, pbGain: 40, pbLaunch: true, spInc: Object.assign({}, T31.spInc, { SpE: { E: 4 }, SpG: { G: 3 }, SpP: { P: 8 } }), spText: Object.assign({}, T31.spText, { SpE: '収入 器官 1 枚につき E+4', SpG: '収入 器官 1 枚につき G+3', SpP: '収入 器官 1 枚につき P+8' }), lm2Vg: 2, lm3Vg: 2 }); }
  // T33（2026-11-17・ORDERS O-51・ユーザー承認・第71部 §110）＝T32 ＋ 身体 Lv2 の祭壇の解放を削る（祭壇の生命核の口は最初から）／自己複製 P+25＋身体 Lv×5（倍率は基礎の 25 だけ）／自己複製にも協調進出（基礎 2 倍）
  G.RULESETS.t33 = Object.assign({}, G.RULESETS.t32, { name: 'T33（T32＋身体 Lv2 の祭壇の解放を削る・自己複製 P25＋身体 Lv×5・自己複製にも協調進出）', lCrystalLv: 1, pbGain: 25, pbBodyLv: 5, pbCoopBypass: true });
  G.RULESETS.t34 = Object.assign({}, G.RULESETS.t33, { name: 'T34（T33＋急速形成の 1 枚目は通常どおり＝前の形態を形成済みなら差額・2 枚目からは定価）', burstFirstDiff: true }); // O-62（第71部 §115・2026-11-18 ユーザー「1枚目だけ差額にしたい。」）
  G.RULESETS.t35 = Object.assign({}, G.RULESETS.t34, { name: 'T35（T34＋祭壇の 1 手で払える 2 つは隣り合う払い口だけ＝並び E・G・P・協調・生命核）', altarDouble: Object.assign({}, G.RULESETS.t34.altarDouble, { adjacent: true }) }); // O-63（第71部 §116・2026-11-18 ユーザー「アクションボード上で隣り合っている2種のみ支払い可能とするのはどうか」「A 今の資源の順」）
  G.RULESETS.t36 = Object.assign({}, G.RULESETS.t35, { name: 'T36（T35＋個体培養の基礎 P30→P35）', p8: 35 }); // O-64（第71部 §117・2026-11-18 ユーザー「P+1は崩したくないので、個体培養の数値を35にして試す」）
  G.RULESETS.t37 = Object.assign({}, G.RULESETS.t35, { name: 'T37（T35＋繁殖の恩寵＝P の段と生命核の段を 1 段ずつ・2 段まで・額は定価の 2/3）', breedTrib: { num: 2, den: 3, both: true } }); // O-65（第71部 §118・2026-11-18 ユーザー「繁殖の恩寵が生命核/Pの片方しか払えないが、どちらも使えるようにしたい。両方半分がやりすぎなら、2/3でもよい。」）
  G.RULESETS.t37h = Object.assign({}, G.RULESETS.t35, { name: 'T37h（計測用・T37 の額を半額に＝P75＋生命核2 で 2 段まで）', breedTrib: { num: 1, den: 2, both: true } }); // O-65 の参考（計測だけ・既定にはしない）
  G.RULESETS.t38 = Object.assign({}, G.RULESETS.t37, { name: 'T38（T37＋繁殖の恩寵＝通常の繁殖と同じ動き・額だけ 2/3＝増殖暴走が掛かる）', breedTrib: { num: 2, den: 3, both: true, normal: true } }); // O-67（第71部 §119・2026-11-19 ユーザー「恩寵は通常アクションの上位互換であるべきなので、4段進行出来て良いと考えてる。」「Aで起票する」）：段数と割引は通常の繁殖と同じ（breedMaxN・breedCost）・額はその人の払う額の 2/3（切り上げ）
  { const T38 = G.RULESETS.t38; G.RULESETS.t39 = Object.assign({}, T38, { name: 'T39（T38＋祭壇の恩寵＝祭壇の手 1 回を半額・隣り合う 2 口まで／跳躍 E −40／神の加護 3 倍＋今すぐの 1 回にも最終 R の祝福）', tribute: Object.assign({}, T38.tribute, { slots: Object.assign({}, T38.tribute.slots, { TAL: { kind: 'altarHalf', pair: true }, TB: { kind: 'boost', mul: 3, instant: true, instantVg: true }, TJ: { kind: 'leap', n: 2, disc: 40 / 3 } }) }) }); } // O-68（第71部 §121・2026-11-19 ユーザー「命と繁殖についてはT38のままとする。神の加護は今すぐ3倍、残りも3倍とした上で、通常時と同じく実行時に祝福を獲得出来るように（上位互換とするため）他は推奨案で。」）：TAL pair＝通常の祭壇の手と同じ口数（altarDouble）を半額／TJ disc 40/3＝scale 3 で E40／TB instantVg＝即時枠にも finalSlotVg
  { const T39 = G.RULESETS.t39; G.RULESETS.t40 = Object.assign({}, T39, { name: 'T40（T39＋神の加護を取った人はその R の残り 緊急進出・協調進出ができない＝資源枠の倍率は 1 つだけ）', tribute: Object.assign({}, T39.tribute, { slots: Object.assign({}, T39.tribute.slots, { TB: Object.assign({}, T39.tribute.slots.TB, { lockBypass: true }) }) }) }); } // O-69（第71部 §122・2026-11-19 ユーザー「資源獲得の倍数は基本的に一つだけしか反映されないのが望ましい。…神の加護の後に4倍の緊急進出は得られる資源が増えるが、ややこしいので一律禁止とした方が良いと感じる」）：TB lockBypass＝取った人は p.round.boostLock（その R の資源枠で緊急進出・協調進出を断る）
  { const T40 = G.RULESETS.t40; G.RULESETS.t41 = Object.assign({}, T40, { name: 'T41（T40＋星海の先駆で繁栄度を選んでも痕跡が残る＝Lv3 痕跡 2・Lv5 痕跡 3）', star: Object.assign({}, T40.star, { first: { 2: Object.assign({}, T40.star.first[2], { pros: 2 }), 4: Object.assign({}, T40.star.first[4], { pros: 3 }) } }) }); } // O-74（第71部 §123・2026-11-20 ユーザー「案 A で起票」）：先駆で繁栄度を選んだときの痕跡 0→Lv3 2・Lv5 3（first のキーは段＝Lv−1）
  { const T41 = G.RULESETS.t41, SN = G.STAR_NAME, CN = G.STAR_CARD_NAME, cap = T41.sporeCap; G.RULESETS.t42 = Object.assign({}, T41, { name: 'T42（T41＋淘汰(身体) 痕跡+2・胞子は E を減らさない・突然変異は回数なしで Lv6 へ〔弱 G6〕・孵化核 P+30・協調進出 3 倍・推進の作り直し・社会 Lv5★ の強は合流進出 1 回＋好きな資源+12）',
    massBodyGem: 2, sporeKeep: [2, 1], dvMode: 'perm', dvTriple: null, fk3P: 30, launchMul: 3, propel: { pr1Any: 9, pr2Star: true, pr3Jump: true }, social5Res: 12, traitCosts: Object.assign({}, T41.traitCosts, { DV: [T41.traitCosts.DV[0], 6] }), /* O-76 追記（2026-11-20 ユーザー「1. 入れて良い」「2. 下げる」）：social5Res＝社会 Lv5★ の強は合流進出 1 回＋好きな資源+12／突然変異の弱 G9→G6 */
    organTextOv: { Fk3: { strong: '形成時 P+30 → 繁殖を 1 回、手番なしで（支払いは通常・同時払いも可）＋ 収入 P+12', weak: '同' },
      Pr1: { strong: `${SN}を 1 段上げるたび 好きな資源+9（E・G・P から段ごとに選ぶ・上げ方を問わない）`, weak: '同' },
      Pr2: { strong: `形成時 ${SN}の進化を 1 回、手番なしで（額は払う・1 段か二段進化）`, weak: '同' },
      Pr3: { strong: `形成時 ${SN}を 1 段、手番なしで（着く Lv の${CN}の 2 種のうち 1 種を 1.5 倍〔切り上げ〕払う・もう 1 種は払わない・Lv6 には入れない・見送れる）`, weak: '同' } },
    traitTextOv: { NP: [`ラウンド終了時、残っている E1 につき P+2（上限 E${cap}＝最大 P+${cap * 2}・E は減らない）`, `ラウンド終了時、残っている E1 につき P+1（上限 E${cap}＝最大 P+${cap}・E は減らない）`],
      DV: ['二段進化・三段進化で Lv6 に入れる（Lv4 から二段・Lv3 から三段）。三段進化を回数の制限なく使える（通過する段の額を合算・手番 1 つ）', '二段進化で Lv6 に入れる（Lv4 から二段＝Lv5 の額と Lv6 の払いを合わせて手番 1 つ）'] } }); } // O-76（第71部 §124・2026-11-20 ユーザー「K2 は採用」「突然変異は回数制限無く Lv6 にも一括上昇出来るようにする。強は更に 3 段階上昇も可能」「上記の内容以外は全て推奨でよい」）：massBodyGem＝淘汰(身体) の痕跡／sporeKeep＝胞子 [強, 弱] の E1 あたりの P（E は減らない）／dvMode 'perm'＝突然変異は回数なし・Lv6 に二段（強は三段も）／fk3P＝孵化核の形成時 P／launchMul 3＝協調進出／propel：遊泳膜 好きな資源+9・遊泳腺 形成時の進化・遊泳核 星渡の払い方で 1 段
  { const T42 = G.RULESETS.t42; G.RULESETS.t43 = Object.assign({}, T42, { name: 'T43（T42＋手番順は R1 から痕跡の多い順〔同数は祝福の多い順・前のラウンドの順〕・種族の初期の痕跡 光翼 3・九腕 2・群泳 1・万列 0）', turnOrder: 'gemsDesc', speciesStart: { wing: { gem: 3, bless: 0 }, arm: { gem: 2, bless: 0 }, manta: { gem: 1, bless: 0 }, ant: { gem: 0, bless: 0 } } }); } // O-78（§125・§126・2026-11-20 ユーザー「多い順で進める」「推奨で良い。…実装して試プレイできるように公開までして」）：turnOrder 'gemsDesc'＝毎 R 開始時（R1 も）痕跡の多い順 → 祝福の多い順 → 前 R の順（R1 は手番値の大きい順）／speciesStart＝種族ごとの初期の痕跡・祝福（痕跡は種族の対応トラック G.SPECIES[].track に）
  { const T43 = G.RULESETS.t43; G.RULESETS.t44 = Object.assign({}, T43, { name: 'T44（T43＋形質 4 種〔分化・渇望・共鳴・化石〕＋器官の系統「貯蔵」）', traitPool: T43.traitPool.concat(['ND', 'NH', 'NK', 'NZ']), traitCosts: Object.assign({}, T43.traitCosts, { ND: [15, 9], NH: [12, 9], NK: [15, 12], NZ: [15, 9] }), ndDisc: [5, 3], nhGain: [6, 4], nkCoop: 2, nzGem: [2, 1], organSet: T43.organSet.concat(['Sv']), svInc: { Sv1: 4, Sv2: 9, Sv3: 12 } }); } // O-79（§128・2026-11-20 ユーザー「渇望を採用。貯蔵核は +9 から +12 に変更して。以上で問題無ければ T44 起票」）：ndDisc＝分化の器官の E −[強,弱]／nhGain＝渇望の +[強,弱]／nkCoop＝共鳴の強の協調／nzGem＝化石の痕跡 [強,弱]／svInc＝貯蔵膜 G・貯蔵腺 E・貯蔵核 好きな資源
  { const T44 = G.RULESETS.t44; G.RULESETS.t45 = Object.assign({}, T44, { name: 'T45（T44＋淘汰(身体) を生命核 +1・痕跡 +1 に・化石 G18／G12）', massBodyGem: 1, massBodyL: 1, traitCosts: Object.assign({}, T44.traitCosts, { NZ: [18, 12] }) }); } // O-83（§129・2026-11-20 ユーザー「この形で起票」）：massBodyL＝淘汰(身体) で得る生命核（手持ちに入る本物の生命核）
  { const T45 = G.RULESETS.t45; G.RULESETS.t46 = Object.assign({}, T45, { name: 'T46（T45＋化石 G30／G16）', traitCosts: Object.assign({}, T45.traitCosts, { NZ: [30, 16] }) }); } // O-84（§129 の 10.・2026-11-20 ユーザー「G30/G16 でやってみる」）：化石の値段だけ
  { const T46 = G.RULESETS.t46; G.RULESETS.t47 = Object.assign({}, T46, { name: 'T47（T46＋形質「結実」〔収入のたび、繁殖した段 1 つにつき E・G・P 各 5／3〕）', traitPool: T46.traitPool.concat(['NY']), traitCosts: Object.assign({}, T46.traitCosts, { NY: [18, 12] }), nyGain: [5, 3] }); } // O-88（§131・2026-11-21 ユーザー「元のアで 3 種、5/3 で進めて」「結実にしよう」）：nyGain＝結実の 1 段あたりの E・G・P [強, 弱]（段＝繁殖で繁栄度を上げた回数・星海の先駆の繁栄度は数えない）
  { const T47 = G.RULESETS.t47; G.RULESETS.t48 = Object.assign({}, T47, { name: 'T48（T47＋結実の段に星海の先駆の繁栄度も数える）', nyStar: true, traitTextOv: Object.assign({}, T47.traitTextOv, { NY: ['収入のたび、繁栄度を上げた段 1 つにつき E・G・P 各+5', '収入のたび、繁栄度を上げた段 1 つにつき E・G・P 各+3'] }) }); } // O-90（§131 の 7.・2026-11-22 ユーザー「結実は星海の先駆繁殖度も対象に含めたい（別管理する気が無いので）」）：nyStar＝結実の段に星海の先駆で選んだ繁栄度も数える（＝繁栄度を上げた段すべて）
  { const T48 = G.RULESETS.t48, TR = T48.tribute; G.RULESETS.t49 = Object.assign({}, T48, { name: 'T49（T48＋形質 5 種〔犠牲・供物・互恵・標本・極致〕・器官の系統 2 つ〔消化・年輪〕・恩寵 2 種〔星・淘汰〕・形質の場は 23 枚から卓ごとに 18 枚）',
    traitPool: T48.traitPool.concat(['NG', 'NO', 'NU', 'NV', 'NT']), traitDraw: 18, traitPoolBeginner: T48.traitPool.slice(),
    traitCosts: Object.assign({}, T48.traitCosts, { NG: [18, 12], NO: [27, 12], NU: [9, 6], NV: [24, 15], NT: [33, 15] }),
    ngLaunchP: [50, 60], noAltarHalf: true, nuGain: [6, 4], nvBless: { per: [3, 4], cap: [3, 2] }, ntBless: [2, 1],
    organSet: T48.organSet.concat(['Di', 'Yr']), diPay: { Di1: { P: 10, E: 12 }, Di2: { P: 10, G: 8 }, Di3: 9 }, yrInc: { Yr1E: 2, Yr2G: 6, Yr2Inc: 1, Yr3: 6 },
    tribute: Object.assign({}, TR, { slots: Object.assign({}, TR.slots, { TST: { kind: 'star' }, TCU: { kind: 'cull', P: 100, n: 2 } }), pool: TR.pool.concat(['TST', 'TCU']) }) }); } // O-91（§133・proposals_pool.md の 7-1・8-3・2026-11-22 ユーザー「残りは入れ方も含めて推奨でよい」）：traitPool＝全 23 枚・traitDraw＝卓ごとに場へ出す枚数（初心者は traitPoolBeginner）／ngLaunchP＝犠牲の P [強, 弱]／noAltarHalf＝供物（強 E・G・P の口・弱 P の口を半額）／nuGain＝互恵／nvBless＝標本（器官 per 枚につき祝福+1・上限 cap）／ntBless＝極致／diPay＝消化／yrInc＝年輪／恩寵 TST＝星の恩寵・TCU＝淘汰の恩寵
  G.RULESETS.t50 = Object.assign({}, G.RULESETS.t49, { name: 'T50（T49＋協調が初めて 8 の痕跡+1 を無くす）', coop8Gem: false }); // O-98（§135・2026-11-24 ユーザー「協調 8 で痕跡って無くしても良い気がする」）：協調の段のほかの決まり（上限 12・社会 Lv6 の協調 12・協調加算・払い）は T49 のまま
  { const T50 = G.RULESETS.t50; G.RULESETS.t51 = Object.assign({}, T50, { name: 'T51（T50＋形質 7 種〔共生・脱皮・多能・開花・巡礼・孤高・多様〕・器官の系統「寄生」・ラウンドの神託〔切り替え〕・標本 G30／18・形質の場は 30 枚から卓ごとに 18 枚）',
    traitPool: T50.traitPool.concat(['NA', 'NW', 'NI', 'NQ', 'NJ', 'NX', 'NN']),
    traitCosts: Object.assign({}, T50.traitCosts, { NV: [30, 18], NA: [12, 6], NW: [15, 9], NI: [33, 12], NQ: [18, 12], NJ: [27, 15], NX: [15, 9], NN: [18, 9] }),
    naDisc: 1, nwMolt: { E: 20, max: [3, 2] }, niGain: { gem: 1, any: 9 }, nqGain: [6, 4], njGem: 1, nxInc: { coop: 2, E: [12, 6] }, nnGain: [4, 2],
    organSet: T50.organSet.concat(['Ad']), adJoin: 1, adCoopDisc: 1, adLaunch: 4,
    oracle: { n: 4, cards: { OBR: { name: '神託：繁殖', gem: 1, text: '繁殖で繁栄度を 1 段上げるたび 痕跡+1' }, OCU: { name: '神託：淘汰', gem: 1, text: '淘汰をするたび 痕跡+1' }, OLA: { name: '神託：進出', gem: 1, text: '緊急進出・協調進出をするたび 痕跡+1' }, OST: { name: '神託：星海', gem: 1, text: '星海を 1 段進めるたび 痕跡+1' }, OAL: { name: '神託：祭壇', bless: 1, text: '祭壇の口を 1 つ払うたび 祝福+1' }, OLI: { name: '神託：系統', bless: 1, text: '系統を完成させるたび 祝福+1' } } } }); } // O-104：神託の名前（name＝吹き出し・ログ・記号の一覧・ガイド。札の面には出さない） // O-99（§138・2026-11-24 ユーザー「起票して」）：naDisc＝共生（協調の払い −1・1 より下げない）／nwMolt＝脱皮（取得時 E20 ごとに痕跡+1・回数 [強, 弱]）／niGain＝多能（Lv4 に着くたび 強 痕跡+1・弱 好きな資源+9）／nqGain＝開花（★の段ごとに好きな資源）／njGem＝巡礼／nxInc＝孤高／nnGain＝多様／adJoin・adCoopDisc・adLaunch＝寄生の第 1〜3 形態／oracle＝ラウンドの神託（卓の設定 meta.oracle のときだけ・6 枚から n 枚を R1〜Rn に）
  { const T51 = G.RULESETS.t51; G.RULESETS.t52 = Object.assign({}, T51, { name: 'T52（T51＋遺伝記憶 G20／15・開花と多能を 1 枚に〔開花＝Lv5★ に着くたび 強 痕跡+1／弱 好きな資源+10・G30／20〕・形質の場は 29 枚から卓ごとに 18 枚）',
    traitPool: T51.traitPool.filter(t => t !== 'NI'), traitCosts: Object.assign({}, T51.traitCosts, { DG: [20, 15], NQ: [30, 20] }), nq5: { gem: 1, any: 10 },
    traitTextOv: Object.assign({}, T51.traitTextOv, { NQ: ['Lv5★ に着くたび 痕跡+1（身体・知性・社会・代謝の Lv5★ と星海の Lv5。取る前に着いた段は数えない）', 'Lv5★ に着くたび 好きな資源（E・G・P）+10（身体・知性・社会・代謝の Lv5★ と星海の Lv5。取る前に着いた段は数えない）'] }) }); } // O-108（§141 と追記 1〜3・2026-11-25 ユーザー「アでよい」「殆ど同じ能力なので統合し、lv5毎に痕跡/好きな資源10でコストを調整して」）：nq5＝開花を Lv5★ だけに（強 痕跡 gem・弱 好きな資源 any）・多能（NI）は場から外す（T51 以前は今のまま）
  { const T52 = G.RULESETS.t52, CB = T52.organCostBy; G.RULESETS.t53 = Object.assign({}, T52, { name: 'T53（T52＋神経・群心・転写の G を 2 倍・神経網と発光点の収入 G+4・転写の形成時の G なし・寄生腺 協調進出 −2／擬態 獲得量 2 倍・脱皮 E15・犠牲 P30／40・渇望 20／15 まで補う・耐性 強 −24P・先見 強弱を選ぶ）',
    organCostBy: Object.assign({}, CB, { Nv: [[12, 6], [18, 12], [27, 18]], Tl: [[12, 6], [18, 12], [27, 18]], Hc: [[12, 6], [21, 12], [27, 18]] }),
    nv2Inc: 4, lm1Inc: 4, tlBuild: [0, 0, 0], adCoopDiscBypass: 2,
    nmMul: 2, nwMolt: { E: 15, max: [3, 2] }, ngLaunchP: [30, 40], nhFill: [20, 15], mcStrongPerm: 24, nfPick: ['intel3', 'intel5', 'metab3'],
    organTextOv: Object.assign({}, T52.organTextOv, { Tl1: { strong: '形質のGコスト−6', weak: '同' }, Tl2: { strong: '弱の形質 1 枚を無料で（弱の値段 G12 以下）＋ 形質のGコスト−9（系統内の最大値）', weak: '同' }, Ad2: { strong: '協調進出の協調 −2・淘汰の 2 人目の協調 −1（共生と重ねても 1 より下がらない）', weak: '同' } }),
    traitTextOv: Object.assign({}, T52.traitTextOv, {
      NM: ['1ラウンド1回、使用済みの資源獲得枠（だれが使った枠でも）を無償で使え、獲得量 2 倍（協調加算は倍にしない）', '1ラウンド1回、使用済みの資源獲得枠（だれが使った枠でも）を E{2} を払って使え、獲得量 2 倍（協調加算は倍にしない）'],
      NW: ['取得時、E15 を払うごとに 痕跡+1（3 回まで・0 回でもよい・取った手の中だけ）', '取得時、E15 を払うごとに 痕跡+1（2 回まで・0 回でもよい・取った手の中だけ）'],
      NG: ['1 ラウンドに 1 回、緊急進出の生命核 1 の代わりに P30 を払える', '1 ラウンドに 1 回、緊急進出の生命核 1 の代わりに P40 を払える'],
      NH: ['収入のとき、E・G・P のそれぞれについて、手持ちが 20 に足りないぶんを受け取る（手持ち 7 なら +13・20 以上なら 0）', '収入のとき、E・G・P のそれぞれについて、手持ちが 15 に足りないぶんを受け取る（手持ち 7 なら +8・15 以上なら 0）'],
      MC: ['淘汰コスト-24P（恒久）', '淘汰コスト-18P（恒久）'],
      NF: ['Lv3★／Lv5★ の報酬を、着いた順や上がり方に関係なく強・弱の好きなほうで受け取る＋Lv5★ では先駆の痕跡+1 も受け取る（身体・知性・社会・代謝。知性の Lv3★・Lv5★ と代謝の Lv3★ は着いたときに選ぶ・ほかは強）', 'Lv3★ の報酬を、着いた順や上がり方に関係なく強・弱の好きなほうで受け取る（身体・知性・社会・代謝。知性・代謝の Lv3★ は着いたときに選ぶ・ほかは強）'] }) }); } // O-137（§145 の 5.・2026-11-28 ユーザー承認）：organCostBy＝神経・転写・群心の G を 2 倍（E は今のまま）／nv2Inc・lm1Inc＝神経網・発光点の収入 G+4／tlBuild＝転写膜・転写腺の形成時の G なし／adCoopDiscBypass＝寄生腺で協調進出の協調 −2（淘汰の 2 人目は adCoopDisc の −1 のまま）／nmMul＝擬態で入った資源枠の獲得量 2 倍（協調加算・互恵は倍にしない）／nhFill＝渇望（収入の前の手持ちが [強, 弱] に足りないぶん）／mcStrongPerm＝耐性の強＝淘汰コスト −24P 恒久（次の 1 回無料はなし）／nfPick＝先見（強＝Lv3★・Lv5★・弱＝Lv3★ で強弱を選ぶ・選ぶ枠は知性 Lv3★・Lv5★・代謝 Lv3★ だけ・ほかは強）
  { const T53 = G.RULESETS.t53; G.RULESETS.t54 = Object.assign({}, T53, { name: 'T54（T53＋渇望 G18／12・胞子＝繁栄度を 1 段上げるたび E25・G15・P40 のどれか〔弱 E15・G9・P25〕・G30／18）',
    traitCosts: Object.assign({}, T53.traitCosts, { NH: [18, 12], NP: [30, 18] }), sporeKeep: null, npGain: [{ E: 25, G: 15, P: 40 }, { E: 15, G: 9, P: 25 }],
    traitTextOv: Object.assign({}, T53.traitTextOv, { NP: ['繁栄度を 1 段上げるたび、E25・G15・P40 のどれか 1 つを受け取る（繁殖・繁殖の恩寵・孵化核・星海の先駆。取る前に上げた段は数えない・受け取るのは繁殖の払いの後）', '繁栄度を 1 段上げるたび、E15・G9・P25 のどれか 1 つを受け取る（繁殖・繁殖の恩寵・孵化核・星海の先駆。取る前に上げた段は数えない・受け取るのは繁殖の払いの後）'] }) }); } // O-145（§146・2026-11-28 ユーザー承認）：渇望の値段 G18／12（効果は T53 のまま）／npGain＝胞子［強, 弱］＝繁栄度を 1 段上げるたび E・G・P のどれか（数える段は結実と同じ・取る前の段は数えない）・sporeKeep なし＝ラウンドの境目の胞子の処理は走らない
  { const T54 = G.RULESETS.t54; G.RULESETS.t55 = Object.assign({}, T54, { name: 'T55（T54＋器官 1 枚 E9+G3〔急速形成の 2 枚目から 3 倍・器官の恩寵 E9+G3〕・神経／群心／転写の作り直し・基本形質〔強 G20 以下〕・そろえる決まり 8 件）',
    organCost: [[9, 3], [9, 3], [9, 3]], organCostBy: {}, organCumulative: false, burstFirstDiff: false, burstMul: 3,
    liPer: [9, 9, 12], pulseInc: { Pu1: 12, Pu2: 20 }, nvW: [0, 1, 2], nv1Inc: 4, nv2Inc: 0, nv2Vg: 1, nv3Vg: 0, hc2Herd: 0, hc2Join: 1, hc3Herd: 1, hc3Shield: 0, tlDiscV: [6, 6, 12], adCoopDisc: 2,
    traitCosts: Object.assign({}, T54.traitCosts, { NH: [21, 12], DG: [21, 15], MC: [21, 12], JS: [18, 15] }), nq5: { gem: 1, any: 9 }, nvBless: { per: [3, 3], cap: [3, 2] }, nbAltarL: [2, 1], nmPB: true,
    basicMax: 20, tlBasic: true, miMaxCost: 20, armTraitMax: 20, intel3Basic: true, traitDrawBasic: true,
    finalSlotVg: Object.assign({}, T54.finalSlotVg, { noBoost: true }), countAll: true, flip5sG: 9, star: Object.assign({}, T54.star, { jumpMul: 1, top: Object.assign({}, T54.star.top, { judge: 3 }) }), massMin: { other: 24, body: 24 }, altarLInvest: true,
    organTextOv: Object.assign({}, T54.organTextOv, {
      Mg3: { strong: '収入 全種+4 ＋ 器官 2 枚として数える（器官の枚数を数える所すべて）', weak: '同' },
      Li1: { strong: '形成時 E+9', weak: '同' }, Li2: { strong: '形成時 好きな資源+9', weak: '同' },
      Pu1: { strong: '収入 P+12', weak: '同' }, Pu2: { strong: '収入 P+20', weak: '同' },
      Nv1: { strong: '収入 G+4（形質としては数えない）', weak: '同' },
      Nv2: { strong: '形質 1 枚として数える（形質の枚数を数える所すべて）＋ 形成時 祝福+1', weak: '同' },
      Nv3: { strong: '形質 2 枚として数える（形質の枚数を数える所すべて）', weak: '同' },
      Hc2: { strong: '形成時 協調+1 ＋ 形成時 合流進出 1 回（その場で使う）', weak: '同' },
      Hc3: { strong: '協調加算+3 ＋ 群体同期・群体融合を行うたび協調+1', weak: '同', strongB: '協調加算+3 ＋ 群体同期・群体融合を行うたび協調+1', weakB: '同' },
      Tl2: { strong: '形成時 弱の基本形質 1 枚を無料で（形質の G コストの割引は転写膜の −6 のまま）', weak: '同' },
      Tl3: { strong: '形成時 基本形質 1 枚を無料で（強が残っていれば強・無ければ弱）＋ 形質のGコスト−12', weak: '同' },
      Ad2: { strong: '協調進出と淘汰の 2 人目の協調 −2（共生と重ねても 1 より下がらない）', weak: '同' },
      Pr3: { strong: '形成時 星海を 1 段、手番なしで（着く Lv の星海の条件の 2 種のうち 1 種を定価で払う・もう 1 種は払わない・Lv6 には入れない・見送れる）', weak: '同' } }),
    traitTextOv: Object.assign({}, T54.traitTextOv, {
      NB: ['祭壇（生命核）の必要数が 2 つ少ない', '祭壇（生命核）の必要数が 1 つ少ない'],
      JS: ['星海を 1 段進めてよい（着く Lv の星海の条件の 2 種のうち 1 種を定価で払う・もう 1 種は払わない・Lv6 には入れない）＋進んだら痕跡+1（取得時）', '星海を 1 段進めてよい（着く Lv の星海の条件の 2 種のうち 1 種を定価で払う・もう 1 種は払わない・Lv6 には入れない）（取得時）'],
      NQ: ['Lv5★ に着くたび 痕跡+1（身体・知性・社会・代謝の Lv5★ と星海の Lv5。取る前に着いた段は数えない）', 'Lv5★ に着くたび 好きな資源（E・G・P）+9（身体・知性・社会・代謝の Lv5★ と星海の Lv5。取る前に着いた段は数えない）'],
      NV: ['取得時、器官 3 枚につき 祝福+1（上限 3・器官の数え方は代謝の臨界と同じ）', '取得時、器官 3 枚につき 祝福+1（上限 2・器官の数え方は代謝の臨界と同じ）'],
      NM: ['1ラウンド1回、使用済みの資源獲得枠か自己複製（だれが使った枠でも）を無償で使え、獲得量 2 倍（協調加算と自己複製の身体 Lv×5 は倍にしない）', '1ラウンド1回、使用済みの資源獲得枠か自己複製（だれが使った枠でも）を E{2} を払って使え、獲得量 2 倍（協調加算と自己複製の身体 Lv×5 は倍にしない）'] }) }); } // O-147（§149・2026-11-29 ユーザー承認）：器官＝どの形態も 1 枚 E9+G3（差額払いなし）・burstMul＝急速形成の 2 枚目から 3 倍／nv1Inc＝神経点の収入 G・nvW＝神経点は形質に数えない・nv2Vg＝神経網の形成時 祝福／hc2Join＝群心網の形成時 合流進出・hc3Herd＝群心核で群体同期・群体融合のたび協調+1／tlDiscV＝転写の G コストの割引（系統内の最大値・転写腺は足さない）／basicMax＝基本形質（強の値段 G20 以下）・tlBasic＝転写腺・転写核の無料口は基本形質・intel3Basic＝知性 Lv3★ の強＝その場で基本形質 1 枚・traitDrawBasic＝場の抽選は基本形質から半分／nbAltarL＝献身［強, 弱］の祭壇（生命核）−2／−1・nmPB＝擬態で自己複製も・finalSlotVg.noBoost＝神の加護の今すぐの 1 回に最終 R の祝福なし・countAll＝呼吸核・神経・知的跳躍の枚数をどこでも同じに・flip5sG＝知性 Lv5★ 強の裏返さない 1 枚の G・star.jumpMul＝星渡・遊泳核の払いは定価・altarLInvest＝祭壇の生命核も投入に
  { const T55 = G.RULESETS.t55; G.RULESETS.t56 = Object.assign({}, T55, { name: 'T56（T55＋連結膜 好きな資源+9・連結網 +12・寄生膜 協調+1＋合流進出・札の文を紙の用語に）',
    liRes: [true, true, true], liPer: [9, 12, 12], liPick: true, adCoop: 1,
    organTextOv: Object.assign({}, T55.organTextOv, {
      Li1: { strong: '形成時 好きな資源+9', weak: '同' }, Li2: { strong: '形成時 好きな資源+12', weak: '同' },
      Ad1: { strong: '形成時 協調+1 ＋ 形成時 合流進出 1 回（その場で使う）', weak: '同' } }),
    traitTextOv: Object.assign({}, T55.traitTextOv, {
      NU: ['使用済みの資源枠を使ったとき、その枠の資源 +6（協調加算と同じ資源・倍にならない）', '使用済みの資源枠を使ったとき、その枠の資源 +4（協調加算と同じ資源・倍にならない）'],
      DV: ['二段進化・三段進化で Lv6 に入れる（Lv4 から二段・Lv3 から三段）。三段進化を使える（通過する段の額を合算・手番 1 つ）', '二段進化で Lv6 に入れる（Lv4 から二段＝Lv5 の額と Lv6 の払いを合わせて手番 1 つ）'],
      NC: ['その場で 協調+2', 'その場で 協調+1＋P+{3}'],
      NL: ['その場で 生命核+2', 'その場で 生命核+1＋E+{3}'],
      NM: ['1 ラウンドに 1 回、使用済みの資源枠か自己複製（だれが使った枠でも）を無償で使え、獲得量 2 倍（協調加算と自己複製の身体 Lv×5 は倍にしない）', '1 ラウンドに 1 回、使用済みの資源枠か自己複製（だれが使った枠でも）を E{2} を払って使え、獲得量 2 倍（協調加算と自己複製の身体 Lv×5 は倍にしない）'],
      JI: ['形質 4 枚として数える（自身を含む・形質の枚数を数える所すべて）', '形質 3 枚として数える（自身を含む・形質の枚数を数える所すべて）'] }) }); } // O-149（§150・2026-11-29 ユーザー承認）：liRes＋liPer＝連結膜 好きな資源+9・連結網 +12（連結核は T55 のまま）／liPick＝bot が連結の資源を E・G・P から評価で選ぶ／adCoop＝寄生膜の形成時 協調+1（合流進出の前）／traitTextOv＝紙のカード（print_trait_cards）の文にそろえた（表示だけ）
  { const T56 = G.RULESETS.t56; G.RULESETS.t57 = Object.assign({}, T56, { name: 'T57（T56＋寄生膜＝形成時 合流進出 1 回＋好きな資源+9）',
    adCoop: 0, adRes: 9,
    organTextOv: Object.assign({}, T56.organTextOv, {
      Ad1: { strong: '形成時 合流進出 1 回（その場で使う） ＋ 形成時 好きな資源+9', weak: '同' } }) }); } // O-151（§150 の 9.・2026-11-29 ユーザー承認）：adCoop＝0（協調+1 をなくす）・adRes＝寄生膜の形成時 好きな資源（合流進出の後に選ぶ・見送っても受け取る）
  { const T57 = G.RULESETS.t57, sm = (id, st) => Object.assign({}, T57.speciesMod[id], { stock: st }); G.RULESETS.t58 = Object.assign({}, T57, { name: 'T58（T57＋種族 4 つの初期資源を 5 手に＝光翼 E24 G6 P36・九腕 E12 G6 P9・群泳 E30 G18 P36・万列 E15 G9 P36）',
    speciesMod: Object.assign({}, T57.speciesMod, { wing: sm('wing', { E: 24, G: 6, P: 36 }), arm: sm('arm', { E: 12, G: 6, P: 9 }), manta: sm('manta', { E: 30, G: 18, P: 36 }), ant: sm('ant', { E: 15, G: 9, P: 36 }) }) }); } // O-154（§152 の 4.・2026-11-30 ユーザー承認）：R1 開始時点を「資源 0 から 5 手」にそろえる（1 手＝E20＝G12＝P30・初期の痕跡 1 個 0.5 手）。初期の痕跡・特性・手番値・手番順は T57 のまま
  { const T58 = G.RULESETS.t58, sm = (id, st) => Object.assign({}, T58.speciesMod[id], { stock: st }), ss = (id, gem) => Object.assign({}, T58.speciesStart[id], { gem }); G.RULESETS.t59 = Object.assign({}, T58, { name: 'T59（T58＋初期の痕跡を九腕から群泳へ 1 個＝九腕 痕跡 1・E15 G9 P12・群泳 痕跡 2・E30 G12 P36）',
    speciesStart: Object.assign({}, T58.speciesStart, { arm: ss('arm', 1), manta: ss('manta', 2) }),
    speciesMod: Object.assign({}, T58.speciesMod, { arm: sm('arm', { E: 15, G: 9, P: 12 }), manta: sm('manta', { E: 30, G: 12, P: 36 }) }) }); } // O-157（§152 の 8.・K5・2026-11-30 ユーザー承認）：合計は 5 手のまま（痕跡 1 個＝0.5 手）。最初の手番順は 翼 → 群泳 → 九腕 → 万列。特性・手番値・痕跡を置くトラックは T58 のまま
  { const T59 = G.RULESETS.t59; G.RULESETS.t60 = Object.assign({}, T59, { name: 'T60（T59＋九腕の初期形質に取得時に効果が出る基本形質〔星渡・共鳴・脱皮〕も・取得時の効果は R1 の収入のときに解く）', armNoInstant: false, armFxR1: true }); } // O-160（§153・2026-12-01 ユーザー承認）：armNoInstant＝false（候補＝場にある基本形質すべて）／armFxR1＝取得時に効果が出る札は準備では持つだけ・効果は R1 の収入のとき（収入時の選択＝手番順に 1 人ずつ）に通常の取得と同じ処理で解く
  { const T60 = G.RULESETS.t60; G.RULESETS.t61 = Object.assign({}, T60, { name: 'T61（T60＋特殊器官の量＝蓄電嚢 収入 器官 1 枚につき E+6・遺伝嚢 G+2）',
    spInc: Object.assign({}, T60.spInc, { SpE: { E: 6 }, SpG: { G: 2 } }), spText: Object.assign({}, T60.spText, { SpE: '収入 器官 1 枚につき E+6', SpG: '収入 器官 1 枚につき G+2' }) }); } // O-167（§154 の 5.・2026-12-03 ユーザー承認）：手の効率を E＞P＞E+G＞G に（蓄電嚢 E+4 → E+6・遺伝嚢 G+3 → G+2）。育児嚢・循環腔・交信腔と取り方は T60 のまま
  { const T61 = G.RULESETS.t61; G.RULESETS.t62 = Object.assign({}, T61, { name: 'T62（T61＋払いの順番を 1 本に＝基本値 → 倍率 1 つ → 値引き → 下限・恩寵の 4 点）', payOrder: true }); } // O-168（§155・2026-12-03 ユーザー承認）：繁殖の恩寵×増殖暴走（弱）P85・祭壇の恩寵は半額の後に共生・献身の値引き（協調の口 2）・祭壇の恩寵×供物は半額 1 回（E30／G20／P60）・器官の恩寵の払う 1 枚に分化（E4+G3／弱 E6+G3）・星海を進める払いは倍率の後に共生
  { const T62 = G.RULESETS.t62; G.RULESETS.t63 = Object.assign({}, T62, { name: 'T63（T62＋寄生の系統を外す・下限と標本の上限をなくす・特殊器官を表と裏に〔代謝 Lv5★ の強で裏返す／弱はその場で全種+10〕・★の強を受ける人は弱も選べる・協調進出と淘汰の 2 人目の協調 2）',
    organSet: T62.organSet.filter(l => l !== 'Ad'), noFloor: true, massMin: { other: 0, body: 0 }, nvBless: { per: [3, 4], cap: [Infinity, Infinity] },
    spInc: { SpE: { E: 3 }, SpG: { G: 1 }, SpP: { P: 4 }, SpC: { coopFlat: 1 }, SpM: { E: 1, G: 1 } }, spIncB: { SpE: { E: 6 }, SpG: { G: 2 }, SpP: { P: 8 }, SpC: { coopFlat: 2 }, SpM: { E: 2, G: 1 } },
    spText: { SpE: '収入 器官 1 枚につき E+3', SpG: '収入 器官 1 枚につき G+1', SpP: '収入 器官 1 枚につき P+4', SpC: '収入 協調+1', SpM: '収入 器官 1 枚につき E+1 G+1' },
    spTextB: { SpE: '収入 器官 1 枚につき E+6', SpG: '収入 器官 1 枚につき G+2', SpP: '収入 器官 1 枚につき P+8', SpC: '収入 協調+2', SpM: '収入 器官 1 枚につき E+2 G+1' },
    spFlip: true, metab5Inc: null, metab5Now: 10, starPick: ['intel3', 'social3', 'metab3', 'metab5'], bypassCoopCost: 2, massSecond: Object.assign({}, T62.massSecond, { coop: 2 }),
    traitTextOv: Object.assign({}, T62.traitTextOv, { NV: ['取得時、器官 3 枚につき 祝福+1（器官の数え方は代謝の臨界と同じ）', '取得時、器官 4 枚につき 祝福+1（器官の数え方は代謝の臨界と同じ）'], NA: ['協調を払う所すべてで協調 −1（協調進出・淘汰の 2 人目・祭壇の協調の口・星海の協調・社会 Lv6 の協調12）', '協調進出と淘汰の 2 人目の協調 −1'] }) }); } // O-170（§156・2026-12-03〜04 ユーザー承認）：noFloor＝下限なし（値引きしても 0 より下にはならない＝形質の G・繁殖の P・協調の払い・祭壇の口）・massMin 0／nvBless 上限なし（弱は 4 枚につき）／spInc＝表（代謝 Lv4 で取った時）・spIncB＝裏（代謝 Lv5★ の強で裏返した後）／spFlip＝代謝 Lv5★ 強＝持っている特殊器官を裏返す・弱＝その場で全種+metab5Now（収入の全種+10／+5 はなし）／starPick＝★の強を受ける人が弱を選ぶ口を出す段（決まりは 8 か所とも）／bypassCoopCost・massSecond.coop＝協調 2
  { const T63 = G.RULESETS.t63; G.RULESETS.t64 = Object.assign({}, T63, { name: 'T64（T63＋強い器官 4 枚を削る＝発光核 祝福+1・呼吸核の「器官 2 枚」なし・神経網の祝福なし・転写核の無料の形質なし）', // O-181（提案書 §157 の 9.・ユーザー承認 2026-12-06）
    lm3Vg: 1, mg3One: true, mg3NoGate: true, nv2Vg: 0, tl3NoFree: true, // mg3One＝器官の枚数（organCountX）・mg3NoGate＝代謝の臨界（gateBonus）のどちらでも呼吸核は 1 枚
    organTextOv: Object.assign({}, T63.organTextOv, {
      Mg3: { strong: '収入 全種+4', weak: '同' },
      Nv2: { strong: '形質 1 枚として数える（形質の枚数を数える所すべて）', weak: '同' },
      Tl3: { strong: '形質のGコスト−12', weak: '同' } }),
    changed: ['Lm3', 'Mg3', 'Nv2', 'Tl3'] }); }
  { const T64 = G.RULESETS.t64; G.RULESETS.t65 = Object.assign({}, T64, { name: 'T65（T64＋呼吸核の収入を 全種+5 に）',
    boostMax: true, tribTip2: true, actTip2: true, spTip2: true, // O-199（2026-12-07 ユーザー承認・設計の判断）：アクションの札の文（表示だけ）
    tribute: Object.assign({}, T64.tribute, { slots: Object.assign({}, T64.tribute.slots, { TB: Object.assign({}, T64.tribute.slots.TB, { lockBypass: false }) }) }), // O-198（2026-12-07 ユーザー承認・設計の判断）：神の加護の後も緊急進出・協調進出・擬態ができる（lockBypass をやめる）・倍率は高い方 1 つ（boostMax）・恩寵の札の文（tribTip2）。T66 も引き継ぐ
    mg3Inc: 5, organTextOv: Object.assign({}, T64.organTextOv, { // O-192（2026-12-07 ユーザー承認）：器官の文を「時」にそろえる（即時、／収入時、）・値と決まりは T64 のまま
      Mg1: { strong: '収入時、E+{2}', weak: '収入時、E+{1}' },
      Li1: { strong: '即時、好きな資源+9', weak: '同' },
      Li2: { strong: '即時、好きな資源+12', weak: '同' },
      Li3: { strong: '即時、3 枚そろえた系統 1 つにつき好きな資源+12（この連結も数える）', weak: '同' },
      Mg2: { strong: '即時、E+6。収入時、E+3 G+3', weak: '同' },
      Mg3: { strong: '収入時、全種+5', weak: '同' },
      Tl1: { strong: '形質の G の払い −6', weak: '同' },
      Tl2: { strong: '即時、基本形質 1 枚を弱で無料で取る', weak: '同' },
      Tl3: { strong: '形質の G の払い −12（転写膜の −6 と足さない）', weak: '同' },
      Hc1: { strong: '即時、協調+2', weak: '同' },
      Hc2: { strong: '即時、協調+1・合流進出 1 回（その場で使う）', weak: '同' },
      Hc3: { strong: '資源枠を使うたび、その枠の資源 +3（協調加算に足す）。群体同期・群体融合を行うたび協調+1', weak: '同', strongB: '資源枠を使うたび、その枠の資源 +3（協調加算に足す）。群体同期・群体融合を行うたび協調+1', weakB: '同' },
      Pu1: { strong: '収入時、P+12', weak: '同' },
      Pu2: { strong: '収入時、P+20', weak: '同' },
      Pu3: { strong: '緊急進出の獲得量が 4 倍', weak: '同' },
      Fk1: { strong: '収入時、P+12', weak: '同' },
      Fk2: { strong: '即時、P+24。収入時、P+12', weak: '同' },
      Fk3: { strong: '即時、P+30。さらに手番を使わずに繁殖を 1 回してよい（払いは通常通り）。収入時、P+12', weak: '同' },
      Nv1: { strong: '収入時、G+4（形質としては数えない）', weak: '同' },
      Lm1: { strong: '収入時、G+{lm1Inc:3}', weak: '同' },
      Lm2: { strong: '即時、祝福+2', weak: '同' },
      Lm3: { strong: '即時、痕跡+1・祝福+1', weak: '同' },
      Pr2: { strong: '即時、手番を使わずに星海を 1 段か 2 段進めてよい（払いは通常通り）', weak: '同' },
      Pr3: { strong: '即時、手番を使わずに星海を 1 段進めてよい（条件の 2 種のうち 1 種だけ払う・Lv6 には入れない）', weak: '同' },
      Sv1: { strong: '収入時、G+4', weak: '同' },
      Sv2: { strong: '収入時、E+9', weak: '同' },
      Sv3: { strong: '収入時、好きな資源（E・G・P）を 1 種選んで +12', weak: '同' },
      Di1: { strong: '収入時、P10 を払って E+12 してよい（収入を受け取ったあとに選ぶ）', weak: '同' },
      Di2: { strong: '収入時、P10 を払って G+8 してよい（消化膜とは別に払える）', weak: '同' },
      Yr1: { strong: '収入時、E+2×今のラウンド数（ラウンド 3 の収入なら E+6）', weak: '同' },
      Yr2: { strong: '即時、G+6。収入時、G+1×今のラウンド数', weak: '同' },
      Yr3: { strong: '即時、好きな資源（E・G・P）+6×今のラウンド数（ラウンド 4 に形成すれば +24）', weak: '同' } }),
    spText: { SpE: '収入時、器官 1 枚につき E+3（この札も 1 枚に数える。裏返すと E+6）', SpG: '収入時、器官 1 枚につき G+1（この札も 1 枚に数える。裏返すと G+2）', SpP: '収入時、器官 1 枚につき P+4（この札も 1 枚に数える。裏返すと P+8）', SpC: '収入時、協調+1（裏返すと協調+2）', SpM: '収入時、器官 1 枚につき E+1・G+1（この札も 1 枚に数える。裏返すと E+2・G+1）' }, /* O-205（2026-12-07 ユーザー承認・設計の判断）：特殊器官は自分も 1 枚に数える・表の面だけ裏の値を添える */ spTextB: { SpE: '収入時、器官 1 枚につき E+6（この札も 1 枚に数える）', SpG: '収入時、器官 1 枚につき G+2（この札も 1 枚に数える）', SpP: '収入時、器官 1 枚につき P+8（この札も 1 枚に数える）', SpC: '収入時、協調+2', SpM: '収入時、器官 1 枚につき E+2・G+1（この札も 1 枚に数える）' }, timeWords: 2, trackTextOv: { body2: '即時、生命核+1', body3: '強：即時、生命核+1・P+30／弱：即時、生命核+1', body4: '即時、痕跡+1。収入時、生命核の産出（P）が 2 倍', body5: '強：即時、生命核+1・P+60／弱：即時、生命核+1・P+20', intel2: '即時、G+9', intel3: '強：即時、基本形質 1 枚を無料（強が残っていれば強・無ければ弱・見送ると消える）／弱：即時、弱で持っている形質 1 枚を強に裏返す（裏返さなければ G+9）', intel4: '永続、形質 3 枚ごとに祝福+1（着く前に持っていたぶんは、着いたときに受け取る。Lv6 の神の裁定でもこのぶんを引かずに数える）', intel5: '強：即時、持っている弱の形質を 3 枚まで強に裏返す（裏返さない 1 枚につき G+9）。永続、形質をいつでも強で取れる／弱：即時、弱の形質を 2 枚まで強に裏返す（裏返さない 1 枚につき G+9）', social2: '即時、P+18', social3: '強：即時、合流進出 1 回（その場で使う）／弱：即時、P+30', social4: '即時、合流進出 1 回（その場で資源枠を 1 つ使う・使用済みも自己複製も可・使わなければ消える）', social5: '強：即時、合流進出 1 回＋好きな資源+12（E・G・P から 1 種）／弱：即時、合流進出 1 回（その場で使う）', metab2: '収入時、E+3', metab3: '強：収入時、E+4・G+4／弱：即時、E+24', metab4: '即時、代謝 Lv4 に達した順に、残っている特殊器官から 1 枚を表で（値段なし・器官 1 枚に数える）', metab5: '強：即時、持っている特殊器官を裏返す／弱：即時、E+10 G+10 P+10' }, // O-195：! の文は「即時、」・収入は「収入時、」・印の違う効果は「。」で区切る（Lv6 は「即時：」）
    obrStar: true, oracle: Object.assign({}, T64.oracle, { cards: Object.assign({}, T64.oracle.cards, { OBR: Object.assign({}, T64.oracle.cards.OBR, { text: '繁栄度を 1 段上げるたび 痕跡+1' }), OLI: Object.assign({}, T64.oracle.cards.OLI, { text: '同じ系統の器官を 3 枚そろえるたび 祝福+1' }) }) }), // O-194：神託：繁殖は胞子と同じ数え方（星海の先駆も）・系統の文
    // O-192：特殊器官も「収入時、」・timeWords＝段の Lv6 の「着いたとき：」を「到達時：」に
   
    traitTextOv: Object.assign({}, T64.traitTextOv, { // O-187・O-188（2026-12-07 ユーザー承認）：形質の札の文を言い直す（値と決まりは T64 のまま・札から外した細目はルールブックの補足へ）
      NC: ['即時、協調+2','即時、協調+1＋P+9'],
      NL: ['即時、生命核+2','即時、生命核+1＋E+9'],
      MC: ['淘汰の P の払い −24','淘汰の P の払い −18'],
      DG: ['収入時、形質を 1 枚、G の払い −6 で取ってよい（手番を使わない）','収入時、形質を 1 枚、G の払い −4 で取ってよい（手番を使わない）'],
      MB: ['繁殖 1 回で、P で上げる段と生命核で上げる段をそれぞれ 2 段まで進めてよい。淘汰(身体)の P の払い −24','繁殖の P の払い −15（1 段ごと）。淘汰(身体)の P の払い −12'],
      NF: ['身体・知性・社会・代謝の Lv3★・Lv5★ で、後から着いても強の報酬を選べる。Lv5★ では先駆の痕跡+1 も','身体・知性・社会・代謝の Lv3★ で、後から着いても強の報酬を選べる'],
      DV: ['二段進化・三段進化で Lv6 に入れる（Lv4 から二段・Lv3 から三段）。三段進化を使える','二段進化で Lv6 に入れる（Lv4 から二段＝Lv5 の額と Lv6 の払いを合わせて手番 1 つ）'],
      NM: ['1 ラウンドに 1 回、使用済みの資源枠（自己複製も）を無料で使える。獲得量は 2 倍','1 ラウンドに 1 回、E6 を払って、使用済みの資源枠（自己複製も）を使える。獲得量は 2 倍'],
      JB: ['即時、生命核の投入 +3（生命核は減らない・届けば身体が自動進化）＋痕跡+1','即時、生命核の投入 +2（生命核は減らない・届けば身体が自動進化）'],
      NP: ['繁栄度を 1 段上げるたび、E25・G15・P40 から 1 つ受け取る','繁栄度を 1 段上げるたび、E15・G9・P25 から 1 つ受け取る'],
      JS: ['即時、星海を 1 段進めてよい（条件の 2 種のうち 1 種だけ払う・Lv6 には入れない）。進んだら痕跡+1','即時、星海を 1 段進めてよい（条件の 2 種のうち 1 種だけ払う・Lv6 には入れない）'],
      ND: ['器官を形成するたび、その器官の E の払い −5（1 枚ごと・0 より下にはならない）','器官を形成するたび、その器官の E の払い −3（1 枚ごと・0 より下にはならない）'],
      NK: ['即時、合流進出 1 回＋協調+2','即時、合流進出 1 回'],
      NZ: ['即時、痕跡+2','即時、痕跡+1'],
      NY: ['収入時、繁栄度を上げた段 1 つにつき E・G・P 各+5','収入時、繁栄度を上げた段 1 つにつき E・G・P 各+3'],
      NU: ['使用済みの資源枠を使ったとき、その枠の資源 +6','使用済みの資源枠を使ったとき、その枠の資源 +4'],
      NV: ['即時、持っている器官 3 枚につき 祝福+1（特殊器官も 1 枚に数える）','即時、持っている器官 4 枚につき 祝福+1（特殊器官も 1 枚に数える）'],
      NA: ['協調を払う所すべてで協調 −1（協調進出・淘汰の 2 人目・祭壇・星海・社会 Lv6）','協調進出と淘汰の 2 人目の協調 −1'],
      NW: ['即時、E15 を払うごとに 痕跡+1（3 回まで・0 回でもよい・取った手の中だけ）','即時、E15 を払うごとに 痕跡+1（2 回まで・0 回でもよい・取った手の中だけ）'],
      NQ: ['Lv5★ に着くたび 痕跡+1（身体・知性・社会・代謝の Lv5★ と星海の Lv5。取る前に着いた段は数えない）', 'Lv5★ に着くたび 好きな資源+9（身体・知性・社会・代謝の Lv5★ と星海の Lv5。取る前に着いた段は数えない）'],
      NH: ['収入時、E・G・P のそれぞれについて、手持ちが 20 に足りないぶんを受け取る（手持ち 7 なら +13・20 以上なら 0）','収入時、E・G・P のそれぞれについて、手持ちが 15 に足りないぶんを受け取る（手持ち 7 なら +8・15 以上なら 0）'],
      NX: ['収入時、協調が 2 以下なら E+12','収入時、協調が 2 以下なら E+6'],
      NN: ['収入時、持っている器官の系統の数だけ、E→G→P→好きな資源 の順に +4。例：3 系統なら E・G・P に +4','収入時、持っている器官の系統の数だけ、E→G→P→好きな資源 の順に +2。例：3 系統なら E・G・P に +2'] }),
    changed: ['Mg3'] }); } // O-186（§157 の 12.・2026-12-07 ユーザー「全種5でテストしてみる」）
  { const T65 = G.RULESETS.t65; G.RULESETS.t66 = Object.assign({}, T65, { name: 'T66 試し（T65＋開拓の報酬）',
    boon: { cards: ['L1', 'join2', 'coop2', 'trait', 'organ', 'gem4', 'bless4', 'EP'], pick: 5 }, changed: [] }); } // O-190（§158 の 7.・8.・2026-12-07 ユーザー承認）：計測用・既定にしない（?rules=t66）。5 本の Lv2 に越境の印・Lv4 に札（8 枚から 5 枚）・最初に着いた 1 人が取る
  { const T66 = G.RULESETS.t66; G.RULESETS.t67 = Object.assign({}, T66, { name: 'T67（T65＋開拓の報酬・星海の開拓の報酬は人数−1 枚・星海の追随も繁栄度）',
    boon: Object.assign({}, T66.boon, { starMulti: ['body', 'intel', 'social', 'metab'] }), star: Object.assign({}, T66.star, { followPros: 3 }), changed: [] }); } // O-209（§158 の 11.・2026-12-08 ユーザー承認）：既定。A＝星海の Lv2 に星海用の印（4 種から人数−1 枚）・Lv4 に札（人数−1 枚）・着いた順に 1 枚選ぶ／4 本の Lv2 は 5 種の印から 4 枚・Lv4 は 1 枚ずつ。B＝星海 Lv3・Lv5 の追随も痕跡 3 を繁栄度+1 に替えられる（followPros＝替える痕跡）
  G.oracleLabel = (c) => c ? (c.name ? `${c.name}　${c.text}` : c.text) : ''; // O-104：神託の名前と文の 1 行
  G.RULES_VISIBLE = ['t72']; // v5.68（O-229）：既定を T72 に・ v5.66（O-225）：既定を T70 に・ v5.65（O-223）：既定を T69 に・ v5.54（O-209）：既定を T67 に・ v5.37（O-186）：既定を T65 に・ v5.33（O-181）：既定を T64 に・ v5.28（O-170）：既定を T63 に・ v5.27（O-168）：既定を T62 に・ v5.26（O-167）：既定を T61 に・ v5.20（O-160）：既定を T60 に・ v5.19（O-157）：既定を T59 に・ v5.15（O-154）：既定を T58 に・ v5.12（O-151）：既定を T57 に・ v5.11（O-149）：既定を T56 に・ v5.09（O-147）：既定を T55 に・v5.08（O-145）：既定を T54 に・v5.06（O-137）：既定を T53 に・ v3.193（O-108）：既定を T52 に・v3.186（O-99）：既定を T51 に・v3.184（O-98）：既定を T50 に・v3.178（O-91）：既定を T49 に・v3.177（O-90）：既定を T48 に・v3.176（O-88）：既定を T47 に・ v3.173（O-84）：既定を T46 に・v3.172（O-83）：既定を T45 に・v3.169（O-79）：既定を T44 に・v3.168（O-78）：既定を T43 に・v3.165（O-74）：既定を T41 に・v3.160（O-69）：既定を T40 に・v3.159（O-68）：既定を T39 に・v3.158（O-67）：既定を T38 に・v3.154（O-65）：既定を T37 に・v3.146（O-64）：T36 は隠しセット（計測で万列協和衆の勝率が基準を超えた）・v3.143（O-63）：既定を T35 に・v3.142（O-62）：既定を T34 に（T33 以前は ?rules= で打てる）・v3.128（O-51）：T33
  G.RULESET_ORDER = ['v1', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't8s', 't9', 't10', 't10s', 't11', 't11s', 't12', 't13', 't14', 't15', 't16', 't17', 't18', 't19a', 't19', 't19b', 't19c', 't19d', 't19e', 't20', 't21a', 't21b', 't21', 't22a', 't22b', 't22c', 't22d', 't22', 't23L', 't23', 't24H', 't24F', 't24', 't25S', 't25N', 't25', 't26L', 't26M', 't26', 't27a', 't27', 't28a', 't28', 't29a', 't29b', 't29c', 't29d', 't29e', 't29f', 't29x1', 't29x2', 't29x3', 't29x4', 't29k', 't29y1', 't29y2', 't29y3', 't29y4', 't29i', 't29i9', 't29z1', 't29z2', 't29z3', 't29', 't30v1', 't30v2', 't30v3', 't30v4', 't30w1', 't30w2', 't30w3', 't30s0', 't30s1', 't30s2', 't30', 't31', 't32', 't33', 't34', 't35', 't36', 't37', 't37h', 't38', 't39', 't40', 't41', 't42', 't43', 't44', 't45', 't46', 't47', 't48', 't49', 't50', 't51', 't52', 't53', 't54', 't55', 't56', 't57', 't58', 't59', 't60', 't61', 't62', 't63', 't64', 't65', 't66', 't67', 't68', 't69', 't70', 't71', 't72'];
  // O-214（§158 の 12-5・2026-12-08 ユーザー承認）：場を固定した試遊セット＝親のセット＋場に必ず入れる札（fix＝器官の系統 organs・形質 traits・開拓の報酬の Lv4 の札 boon4）。
  //   規則と数値は親と同じ（親の写し）。準備で指定の札を先に場へ入れ、残りの枠は今と同じ無作為で埋める（engine の fixFill）。親を替えるときは trialSet の 1 つ目の引数だけを替える
  G.trialSet = (parent, short, fix) => Object.assign({}, G.RULESETS[parent], { name: short, short, parent, fix, changed: [] });
  G.RULESETS.t67a = G.trialSet('t67', 'T67 試遊A', { organs: ['Hc', 'Li'], traits: ['MC', 'NV', 'NK', 'NP', 'NM', 'NC', 'NU'], boon4: ['bless4', 'gem4', 'EP'] }); // 器官 群心・連結／形質 耐性・標本・共鳴・胞子・擬態・群居・互恵／Lv4 の札 祝福+4・痕跡+4・E+20＋P+30
  { const T67 = G.RULESETS.t67; G.RULESETS.t68 = Object.assign({}, T67, { name: 'T68 試し（T67＋胞子・開花・極致は取る前の分も取ったときに受け取る）', traitCatchUp: true,
    traitTextOv: Object.assign({}, T67.traitTextOv, { NP: ['繁栄度を上げた段 1 つにつき、E25・G15・P40 から 1 つ受け取る（取る前に上げた段のぶんは、取ったときに受け取る）', '繁栄度を上げた段 1 つにつき、E15・G9・P25 から 1 つ受け取る（取る前に上げた段のぶんは、取ったときに受け取る）'],
      NQ: ['着いた Lv5★ 1 つにつき 痕跡+1（身体・知性・社会・代謝の Lv5★ と星海の Lv5。取る前に着いたぶんは、取ったときに受け取る）', '着いた Lv5★ 1 つにつき 好きな資源+9（身体・知性・社会・代謝の Lv5★ と星海の Lv5。取る前に着いたぶんは、取ったときに受け取る）'],
      NT: ['着いた Lv6 1 つにつき 祝福+2（身体・知性・社会・代謝・星海のどれでも。取る前に着いたぶんは、取ったときに受け取る）', '着いた Lv6 1 つにつき 祝福+1（身体・知性・社会・代謝・星海のどれでも。取る前に着いたぶんは、取ったときに受け取る）'] }), changed: [] }); } // O-220（§159・2026-12-09 ユーザー承認）：試し・既定にしない（?rules=t68）。traitCatchUp＝胞子・開花・極致は取ったときに、すでに着いている分をその場で受け取る（engine の traitCatchUp）
  G.RULESETS.t68b = G.trialSet('t68', 'T68 試遊B', { traits: ['NP', 'NQ', 'NT', 'NZ', 'NV', 'NY'] }); // O-220：形質 胞子・開花・極致・化石・標本・結実を場に固定（器官と未踏の糧は固定しない）
  { const T68 = G.RULESETS.t68; G.RULESETS.t69 = Object.assign({}, T68, { name: 'T69（T68＋星海の痕跡・未踏の糧・万列・化石の値段）',
    star: Object.assign({}, T68.star, { gem: [2, 4, 5, 6, 0], first: { 2: Object.assign({}, T68.star.first[2]), 4: Object.assign({}, T68.star.first[4], { pros: 4 }) }, followPros: 4, top: Object.assign({}, T68.star.top, { gems: { first: 5, later: 4 } }) }),
    boon: Object.assign({}, T68.boon, { ep: [30, 50] }), speciesMod: Object.assign({}, T68.speciesMod, { ant: Object.assign({}, T68.speciesMod.ant, { stock: { E: 25, G: 9, P: 50 } }) }),
    traitCosts: Object.assign({}, T68.traitCosts, { NZ: [24, 16] }), changed: [] }); } // O-223（§160 の 7.・2026-12-13 ユーザー承認）：既定。星海の痕跡 Lv3★ 4・Lv4 5・Lv5★ 6（先駆は +2）・★では 4 を繁栄度+1 に・Lv6 の即時は追随 4／先駆 5（star.top.gems＝星海だけ。4 本の Lv6 は lv6Gems のまま）
  G.RULESETS.t69a = G.trialSet('t69', 'T69 試遊A', { organs: ['Hc', 'Li'], traits: ['MC', 'NV', 'NK', 'NP', 'NM', 'NC', 'NU'], boon4: ['bless4', 'gem4', 'EP'] }); // 場の固定は T67 試遊A と同じ
  G.RULESETS.t69b = G.trialSet('t69', 'T69 試遊B', { traits: ['NP', 'NQ', 'NT', 'NZ', 'NV', 'NY'], boon4: ['EP'] }); // T68 試遊B の形質 6 枚＋未踏の糧 E+30＋P+50
  { const T69 = G.RULESETS.t69, C = T69.oracle.cards; G.RULESETS.t70 = Object.assign({}, T69, { name: 'T70（T69＋神託：繁殖 痕跡+2・神託：祭壇 祝福+2・胞子〔強〕の量）',
    oracle: Object.assign({}, T69.oracle, { cards: Object.assign({}, C, { OBR: Object.assign({}, C.OBR, { gem: 2, text: '繁栄度を 1 段上げるたび 痕跡+2' }), OAL: Object.assign({}, C.OAL, { bless: 2, text: '祭壇の口を 1 つ払うたび 祝福+2' }) }) }),
    npGain: [{ E: 40, G: 24, P: 60 }, Object.assign({}, T69.npGain[1])],
    traitTextOv: Object.assign({}, T69.traitTextOv, { NP: ['繁栄度を上げた段 1 つにつき、E40・G24・P60 から 1 つ受け取る（取る前に上げた段のぶんは、取ったときに受け取る）', T69.traitTextOv.NP[1]] }), changed: [] }); } // O-225（§162〜§164・2026-12-13 ユーザー承認）：既定。神託 2 枚の報酬と胞子（強）の量だけ
  G.RULESETS.t70a = G.trialSet('t70', 'T70 試遊A', G.RULESETS.t69a.fix); G.RULESETS.t70b = G.trialSet('t70', 'T70 試遊B', G.RULESETS.t69b.fix); // 場の固定は T69 試遊A・試遊B と同じ
  { const T70 = G.RULESETS.t70; G.RULESETS.t71 = Object.assign({}, T70, { name: 'T71 計測用（T70＋形質 6 枚〔回帰・啓示・祈願・早熟・異形・俊敏〕）',
    traitPool: T70.traitPool.concat(['KA', 'KE', 'KI', 'KS', 'KG', 'KB']), traitCosts: Object.assign({}, T70.traitCosts, { KA: [24, 15], KE: [21, 12], KI: [21, 12], KS: [21, 12], KG: [24, 15], KB: [21, 9] }),
    keE: 6, kiPay: { coop: 2, L: 1 }, changed: [] }); } // O-227（§167・§168・2026-12-14 ユーザー承認＝計測のため）：既定にしない（?rules=t71）。形質の場は 35 種から基本 9・残り 9（神託なしの卓は啓示を外す）。keE＝啓示（弱）の E・kiPay＝祈願（弱）の払い
  { const T70 = G.RULESETS.t70, T71 = G.RULESETS.t71; G.RULESETS.t72 = Object.assign({}, T70, { name: 'T72（T70＋形質 4 枚〔回帰・啓示・祈願・早熟〕）',
    traitPool: T70.traitPool.concat(['KA', 'KE', 'KI', 'KS']), traitCosts: Object.assign({}, T70.traitCosts, { KA: [24, 15], KE: [21, 12], KI: [21, 12], KS: [15, 9] }),
    keE: T71.keE, kiPay: T71.kiPay, lvAfter: true, changed: [] }); } // lvAfter（O-234・2026-12-25 ユーザー決定）：同じ手の中で段が上がるとき、Lv を数えて受け取る量は上がった後の Lv で数える（T71 以前は今までどおり） // O-229（§169・2026-12-16 ユーザー決定「4 枚で既定に・早熟は少し安く」）：早熟は G15＝基本形質（14 種）。俊敏・異形は見送り。場は 33 種から基本 9・残り 9
  { const T = G.RULESETS.t72.tribute; G.RULESETS.t72.tribute = Object.assign({}, T, { slots: Object.assign({}, T.slots, { TJ: Object.assign({}, T.slots.TJ, { min: 1 }) }) }); } // 2026-12-26 ユーザー「進化の恩寵では1段階進化だけでも出来るようにしておいて」：1 回だけでもよい（E の値引きは同じ額）。2 回の手の結果は変わらない＝保存した対局の再生も同じ
  G.RULESETS.t72a = G.trialSet('t72', 'T72 試遊A', G.RULESETS.t70a.fix); G.RULESETS.t72b = G.trialSet('t72', 'T72 試遊B', G.RULESETS.t70b.fix); // 場の固定は T70 試遊A・試遊B と同じ
  G.RULESETS.t72c = G.trialSet('t72', 'T72 試遊C', { traits: ['KA', 'KE', 'KI', 'KS', 'JB', 'JS'], oracle: { 3: 'OBR', 4: 'OAL' } }); // O-238（§175・2026-12-26 ユーザー「用意して」）：回帰・啓示・祈願・早熟・身体覚醒・星渡＋神託 R3 繁殖・R4 祭壇。神託なしの卓は啓示と神託の固定を外す
  G.RULES_TRIAL = ['t72a', 't72b', 't72c']; /* T67〜T70 の試遊セットは ?rules= と保存の再生で動く */ // セットアップのプルダウンで既定の下に並べる（RULES_VISIBLE[0] が既定のまま）
  G.GATE_LABEL = { metab: '器官', intel: '形質', social: '協調', body: '個体数の投入（繁殖・淘汰）' };
  G.GATE_LABEL_L = '生命核の投入（支払い・緊急進出・適応進化）'; G.GATE_SHORT_L = '投入'; // T5：身体＝生命核軸 // T4 では赤＝繁殖変換＋大量消費(身体)のみ（engine の gateCount）
  G.GATE_SHORT = { metab: '器官', intel: '形質', social: '協調', body: '投入' };
  G.MASS_COST = 20;
  G.MASS_MIN = { other: 8, body: 10 }; // 身体は2026-10-18に12→10
  G.BREED_COST = [30, 50];
  G.GEMSET_BASE = 10; G.GEMSET_FLOOR = 5;
  G.ORGAN_COST = [[2, 1], [3, 1], [5, 1]]; // [E,G] 階層1..3（強）。弱はG0
  G.COOP_MAX = 8;
  G.HAND_SIZE = { 3: 2, 4: 3 };

  // トラック報酬の説明（表示用）。処理は engine 側
  G.TRACK_REWARDS = {
    body: {
      2: 'P+8', 3: '強：淘汰を1回無料（4種から選択・排他無視）／弱：P+15', 4: '淘汰コスト恒久-5',
      5: '強：淘汰(身体)を排他無視で使用可＋恒久-5／弱：恒久-5',
    },
    intel: {
      2: 'G+{3}', 3: '強：今すぐ形質1枚をG-{3}で獲得可／弱：G+{1}/R', 4: '追加アクション1回（排他なし・Eコスト半額）',
      5: '強：形質コスト永続-{2}＋追随でも常に強効果／弱：G+{6}',
    },
    social: {
      2: '協調+1', 3: '強：協調+2／弱：協調+1＋G+3', 4: '自由行動+1（資源枠をワーカーを置かずに使う・占有しない）',
      5: '強：協調+1＋自由行動+2／弱：協調+1＋自由行動+1',
    },
    metab: {
      2: 'E収入+{1}', 3: '強：E収入+{1}かつG収入+{1}／弱：即時E+{8}', 4: 'いつでもE↔G 1:1変換（無料・無制限）',
      5: '強：収入が全種+{2}／弱：全種+{1}',
    },
  };

  // T4 の差し替え報酬文（socialRewards='shield'／intel4='traitDisc'）
  G.TRACK_REWARDS_T5_BODY = { 2: '収入の産出（保有L1個につき+1）を、Lごとに E か G から選べる', 3: '強：今すぐL+1 ＋ 緊急進出の対象に形質獲得・宝石セット・淘汰を追加／弱：今すぐL+1', 4: '1L＝E4／G4（投入の価値上昇）＋ 産出で P も選べる', 5: '強：産出が保有L1個につき2 ＋ 今すぐL+1／弱：今すぐL+1' };
  G.TRACK_REWARDS_T6_BODY4 = '痕跡+1 ＋ 1L＝E4／G4 ＋ 産出で P も選べる ＋ 結晶化（L2→祝福+1・排他なし）を解放';
  G.TRACK_REWARDS_T7_INTEL = { 2: 'G+{3}', 3: '強：Gを払う占有盤の枠（模倣・発現）を今すぐ1回 G0 で実行（排他無視）／弱：以後それらの G -{1}', 4: '研究：献上（遺伝子）が1ラウンドに何度でも', 5: '強：追随でも常に強効果／弱：G+{6}' };
  // 2026-11-05 T10（第58〜59部）：知性 Lv3★／Lv4 の作り直し・代謝 Lv4 の無料変換撤去
  G.TRACK_REWARDS_T10_INTEL = { 2: 'G+{3}', 3: '強：その場で形質1枚を「弱なら無料・強は差額」で（見送ると消える）／弱：次の形質1枚 -{3}G', 4: '形質3枚ごとに祝福+1（即時。Lv6の神の裁定とは重ねない）', 5: '強：追随でも常に強効果／弱：G+{6}' };
  G.TRACK_REWARDS_T10_METAB4 = '以後、器官形成のGコストなし＋追随の代償なし';
  G.TRACK_REWARDS_T15_METAB4 = '代謝 Lv4 に達した順に、残っている特殊器官から 1 枚（値段なし・器官 1 枚に数える）';
  G.MIMIC_EFFECTS = [ // 模倣の対象（!即時効果のみ。◆L+1・∞恒久・手収入は対象外）。誰かがそのLv以上に到達していること
    { id: 'intel2', track: 'intel', lv: 2, label: '知性Lv2：G+{3}' }, { id: 'social2', track: 'social', lv: 2, label: '社会Lv2：P+{6}' },
    { id: 'social3s', track: 'social', lv: 3, label: '社会Lv3★強：自由行動+1' }, { id: 'social3w', track: 'social', lv: 3, label: '社会Lv3★弱：P+{10}' }, { id: 'metab3w', track: 'metab', lv: 3, label: '代謝Lv3★弱：E+{8}' },
  ];
  G.TRACK_REWARDS_T4 = {
    social: { 2: 'P+{6}', 3: '強：自由行動+1／弱：P+{10}', 4: '自由行動+1（資源枠をワーカーを置かずに使う・占有しない）', 5: '強：自由行動+2／弱：自由行動+1' },
    intel: { 4: '形質獲得コスト-1（恒久）' },
  };
  // 形質14種
  G.TRAITS = {
    IE: { name: 'E収入強化', cat: 'I', cost: [3, 2], strong: 'E+2/R（恒久）', weak: '即時E+6', permWeak: false },
    IG: { name: 'G収入強化', cat: 'I', cost: [2, 1], strong: 'G+1/R（恒久）', weak: '即時G+3', permWeak: false },
    IP: { name: 'P収入強化', cat: 'I', cost: [2, 1], strong: 'P+3/R（恒久）', weak: '即時P+9', permWeak: false },
    DB: { name: '身体加速', cat: 'D', cost: [3, 2], strong: '身体の進化コスト-2（恒久）', weak: '次の身体の進化1回だけ-2', permWeak: false },
    DI: { name: '知性加速', cat: 'D', cost: [3, 2], strong: '知性の進化コスト-2（恒久）', weak: '次の知性の進化1回だけ-2', permWeak: false },
    MC: { name: '耐性', cat: 'M', cost: [3, 2], strong: '次の淘汰1回を無料（コスト0）', weak: '淘汰コスト-{mcDiscWeak:6}P（恒久）', permWeak: true, legacyStrong: '淘汰コスト-{mcDisc:6}P（恒久）', legacyWeak: '次の淘汰1回だけ-{mcDisc:6}P' }, // 2026-11-04 v3.59（第51部 C18）：mcMode='freeOnce' が既定。mcMode の無い数値セット（T7 以前）は legacy の文を ui が表示
    IB: { name: '複合収入', cat: 'I', cost: [4, 3], strong: 'E+1/RかつG+1/R（恒久）', weak: '即時E+3かつG+3', permWeak: false },
    DA: { name: '適応効率', cat: 'D', cost: [2, 1], strong: '選んだ1トラックの進化コスト-1（恒久）', weak: '次の進化1回だけ-1', permWeak: false },
    DV: { name: '突然変異', cat: 'D', cost: [8, 6], strong: '全トラックの進化コスト-{2}（恒久）', weak: '全トラックの進化コスト-{1}（恒久）', weak2: '全トラックの進化コスト-{dvDiscW:4}（恒久）', strongTriple: '三段進化をゲーム中 2 回（3 段分の E を合算・手番 1 つ・Lv5 まで）', weakTriple: '三段進化をゲーム中 1 回（3 段分の E を合算・手番 1 つ・Lv5 まで）', permWeak: true }, // strongTriple／weakTriple＝T14（dvMode 'triple'・第71部 §9 D-a）
    MB: { name: '増殖暴走', cat: 'M', cost: [7, 5], strong: '繁殖 -{15}P（各段）＋淘汰(身体)-{mbDisc:8}P', weak: '淘汰(身体)-{mbDisc:8}Pのみ', weak2: '繁殖 -{mbBreedDiscWeak:15}P（各段）＋淘汰(身体)-{mbDiscWeak:12}P', strongMulti: '繁殖で P の段と生命核の段をそれぞれ 2 段まで同時に ＋ 淘汰(身体)-{mbDisc:8}P', permWeak: true }, // strongMulti＝T14（mbMode 'multi'・第71部 §19 S-c） // 2026-10-22 半減→各段-15P（4段で半減だと P300 の価値になるため）
    IM: { name: '代謝亢進', cat: 'I', cost: [8, 6], strong: '好きな1種の収入+3（取得時固定）', weak: '好きな1種の収入+2（取得時固定）', permWeak: true },
    DG: { name: '遺伝記憶', cat: 'D', cost: [7, 5], strong: '毎R形質1枚を-{2}Gで獲得可（排他不要）', weak: '毎R形質1枚を-{1}Gで獲得可（排他不要）', weak2: '毎R形質1枚を-{dgDiscW:4}Gで獲得可（排他不要）', permWeak: true }, // 2026-11-05 弱の文を単体で読める形に（ユーザー指摘）
    JI: { name: '知的跳躍', cat: 'J', cost: [9, 7], strong: '知性+2段階（即時）', strongRes: '知性+1段階＋G+{3}（即時）', strongGate: '知性+1段階＋知性の臨界+1（即時）', strongGem: '知性+1段階＋痕跡+1（即時）', strongCap: '知性+2段階（即時・Lv4 まで。Lv4 以上なら+1段階）', weak: '知性+1段階＋Lv5★で必ず強効果', weak2: '知性+1段階（その段が★なら強の報酬）', permWeak: false, instant: true },
    JS: { name: G.STAR_JUMP_NAME, cat: 'J', cost: [13, 11], strong: `${G.STAR_NAME}+1段階（${G.STAR_CARD_NAME}は払わない）＋痕跡+1（即時・Lv6 には入れない）`, weak: `${G.STAR_NAME}+1段階（${G.STAR_CARD_NAME}は払わない・即時・Lv6 には入れない）`, permWeak: false, instant: true }, // T26（O-26）：開拓の跳躍形質（表示名は G.STAR_JUMP_NAME と揃える・値段は数値セットの traitCosts）
    JB: { name: '身体覚醒', cat: 'J', cost: [9, 7], strong: '身体+2段階（即時）', strongRes: '身体+1段階＋生命核+1（即時）', strongGate: '身体+1段階＋身体の臨界+1（即時）', strongGem: '身体+1段階＋痕跡+1（即時）', strongCap: '身体+2段階（即時・Lv4 まで。Lv4 以上なら+1段階）', weak: '身体+1段階＋Lv5★で必ず強効果', weak2: '身体+1段階（その段が★なら強の報酬）', permWeak: false, instant: true },
    // 2026-10-28 ユーザー採用（第42部 N5/N8/N9）：コンボ廃止の補填。序盤に取るほど得な「資源を生む／器官に役立つ」形質
    NE: { name: '代替燃料', cat: 'N', cost: [3, 2], strong: '器官形成の E を P で払える（E1＝P1）', weak: '器官形成の E を P で払える（E3＝P5・切り上げ）', permWeak: true }, // 2026-10-30 弱 E1＝P2 → E3＝P5（強弱の差を縮める・ユーザー採用）
    NS: { name: '共生', cat: 'N', cost: [3, 2] /* 2026-10-29 G6→G9（T8）：九腕 39% の是正・AI52 */, strong: '器官形成時、同じ系統の器官を他者が持っていれば G コストなし', weak: '器官形成時、同じ系統の器官を他者が持っていれば G-{1}', permWeak: true },
    NP: { name: '胞子', cat: 'N', cost: [3, 2], strong: 'ラウンド終了時、残った E を P に換える（E1→P3・上限 E{sporeCap:3}）', weak: 'ラウンド終了時、残った E を P に換える（E1→P2・上限 E{sporeCap:3}）', permWeak: true },
  };
  G.TRAIT_ORDER = ['IE', 'IG', 'IP', 'IB', 'DB', 'DI', 'DA', 'MC', 'DV', 'MB', 'IM', 'DG', 'JI', 'JB'];
  // T7（第14部）の新形質＝突然変異。値段は数値セット側（RULESETS.t7.traitCosts）で上書きする
  Object.assign(G.TRAITS, {
    NC: { name: '群居', cat: 'N', cost: [8, 6], strong: '即時 協調+2', weak: '即時 協調+1', weak2: '即時 協調+1＋P+{3}', permWeak: false, instant: true }, // 文言は T7 の ncCoop [2,1] に合わせた（2026-10-24）
    NB: { name: '献身', cat: 'N', cost: [10, 8], strong: '献上（生命核）の必要数が1つ少なく、払った生命核を身体の素材に数える', weak: '献上（生命核）の必要数が1つ少ない', permWeak: true, strongNoCoop: '献上（生命核）の必要数が1つ少ない（強：先駆）' }, // T7 nbCoopDisc=false では強も結晶化側のみ // 文言は T7 の nbCoopDisc=false（協調側の割引なし）に合わせた。強弱で効果が同じ点は要検討（2026-10-24）
    NM: { name: '擬態', cat: 'N', cost: [12, 9], strong: '1ラウンド1回、他者が使用済みの資源獲得枠を無償で使える', weak: '1ラウンド1回、他者が使用済みの資源獲得枠を E{3} を払って使える', weak2: '1ラウンド1回、他者が使用済みの資源獲得枠を E{2} を払って使える', permWeak: true },
    NL: { name: '長命', cat: 'N', cost: [9, 7], strong: '即時 生命核+2', weak: '即時 生命核+1', weak2: '即時 生命核+1＋E+{3}', permWeak: false, instant: true },
    NF: { name: '先見', cat: 'N', cost: [11, 8], strong: 'Lv3★／Lv5★を追随でも強の報酬で受け取る（痕跡の先駆の報酬は除く）', weak: 'Lv5★のみ', weak2: 'Lv3★／Lv5★のどちらか1回、追随でも強の報酬', permWeak: true },
    ND: { name: '分化', cat: 'N', cost: [5, 3], strong: '器官を形成するたび、その器官の E の払い -5（1 枚ごと・0 より下にはならない）', weak: '器官を形成するたび、その器官の E の払い -3（1 枚ごと・0 より下にはならない）', permWeak: true }, // T44（O-79・§128）：新しい形質 4 種（数値は ndDisc・nhGain・nkCoop・nzGem）
    NH: { name: '渇望', cat: 'N', cost: [4, 3], strong: '収入のとき、手持ちが 0 の資源（E・G・P）1 種につき その資源+6', weak: '収入のとき、手持ちが 0 の資源（E・G・P）1 種につき その資源+4', permWeak: true },
    NK: { name: '共鳴', cat: 'N', cost: [5, 4], strong: '取得時 合流進出 1 回＋協調+2', weak: '取得時 合流進出 1 回', permWeak: false, instant: true },
    NZ: { name: '化石', cat: 'N', cost: [5, 3], strong: '取得時 痕跡+2', weak: '取得時 痕跡+1', permWeak: false, instant: true },
    NY: { name: '結実', cat: 'N', cost: [18, 12], strong: '収入のたび、繁殖した段 1 つにつき E・G・P 各+5（星海の先駆の繁栄度は数えない）', weak: '収入のたび、繁殖した段 1 つにつき E・G・P 各+3（星海の先駆の繁栄度は数えない）', permWeak: true }, // T47（O-88・§131）：額は nyGain [強, 弱]
    NG: { name: '犠牲', cat: 'N', cost: [18, 12], strong: '1 ラウンドに 1 回、緊急進出の生命核 1 の代わりに P50 を払える', weak: '1 ラウンドに 1 回、緊急進出の生命核 1 の代わりに P60 を払える', permWeak: true }, // T49（O-91）：額は ngLaunchP
    NO: { name: '供物', cat: 'N', cost: [27, 12], strong: '祭壇の E・G・P の口が半額（E30／G20／P60）', weak: '祭壇の P の口が半額（P60）', permWeak: true }, // T49（O-91）：noAltarHalf
    NU: { name: '互恵', cat: 'N', cost: [9, 6], strong: '使用済みの資源枠を使うたび（協調進出・合流進出・擬態・神の加護）、その枠の資源 +6（協調加算と同じ資源・倍にならない）', weak: '使用済みの資源枠を使うたび（協調進出・合流進出・擬態・神の加護）、その枠の資源 +4（協調加算と同じ資源・倍にならない）', permWeak: true }, // T49（O-91）：nuGain
    NV: { name: '標本', cat: 'N', cost: [24, 15], strong: '取得時、器官 3 枚につき 祝福+1（上限 3・器官の数え方は代謝の臨界と同じ）', weak: '取得時、器官 4 枚につき 祝福+1（上限 2・器官の数え方は代謝の臨界と同じ）', permWeak: false, instant: true }, // T49（O-91）：nvBless
    NT: { name: '極致', cat: 'N', cost: [33, 15], strong: 'Lv6 に着くたび 祝福+2（身体・知性・社会・代謝・星海のどれでも。取る前に着いた Lv6 は数えない）', weak: 'Lv6 に着くたび 祝福+1（身体・知性・社会・代謝・星海のどれでも。取る前に着いた Lv6 は数えない）', permWeak: true }, // T49（O-91）：ntBless
    NA: { name: '共生', cat: 'N', cost: [12, 6], strong: '協調を払う所すべてで協調 −1（協調進出・淘汰の 2 人目・祭壇の協調の口・星海の協調・社会 Lv6 の協調12。1 より下がらない）', weak: '協調進出と淘汰の 2 人目の協調 −1（1 より下がらない）', permWeak: true }, // T51（O-99）：naDisc
    NW: { name: '脱皮', cat: 'N', cost: [15, 9], strong: '取得時、E20 を払うごとに 痕跡+1（3 回まで・0 回でもよい・取った手の中だけ）', weak: '取得時、E20 を払うごとに 痕跡+1（2 回まで・0 回でもよい・取った手の中だけ）', permWeak: false, instant: true }, // T51（O-99）：nwMolt
    NI: { name: '多能', cat: 'N', cost: [33, 12], strong: 'Lv4 に着くたび 痕跡+1（身体・知性・社会・代謝・星海のどれでも。取る前に着いた Lv4 は数えない）', weak: 'Lv4 に着くたび 好きな資源（E・G・P）+9（身体・知性・社会・代謝・星海のどれでも。取る前に着いた Lv4 は数えない）', permWeak: true }, // T51（O-99）：niGain
    NQ: { name: '開花', cat: 'N', cost: [18, 12], strong: '★の段（Lv3★・Lv5★）に着くたび 好きな資源（E・G・P）+6（星海は Lv3・Lv5。取る前に着いた段は数えない）', weak: '★の段（Lv3★・Lv5★）に着くたび 好きな資源（E・G・P）+4（星海は Lv3・Lv5。取る前に着いた段は数えない）', permWeak: true }, // T51（O-99）：nqGain
    NJ: { name: '巡礼', cat: 'N', cost: [27, 15], strong: '祭壇の口を 1 つ払うたび 痕跡+1（1 手で 2 口なら +2・祭壇の恩寵も）', weak: '祭壇の手のたび 痕跡+1（1 手で 2 口でも +1・祭壇の恩寵も）', permWeak: true }, // T51（O-99）：njGem
    NX: { name: '孤高', cat: 'N', cost: [15, 9], strong: '収入のとき、協調が 2 以下なら E+12', weak: '収入のとき、協調が 2 以下なら E+6', permWeak: true }, // T51（O-99）：nxInc
    // O-227（T71）：新しい形質 6 枚（回帰・啓示・祈願・早熟の名前は確定 2026-12-16・異形と俊敏は仮＝T71 だけ）
    KA: { name: '回帰', cat: 'N', cost: [24, 15], strong: '即時、強で持っている即時の形質 1 枚を選び、その強の効果をもう 1 回起こす。その後、その形質を弱に裏返す（知的跳躍と回帰は選べない）', weak: '即時、強で持っている即時の形質 1 枚を選んで弱に裏返し、その弱の効果を起こす（知的跳躍と回帰は選べない）', permWeak: false, instant: true },
    KE: { name: '啓示', cat: 'N', cost: [21, 12], strong: '神託に当たるたび、その神託と同じ種類をもう 1 個（痕跡の神託は痕跡+1・祝福の神託は祝福+1）', weak: '神託に当たるたび E+6', permWeak: true },
    KI: { name: '祈願', cat: 'N', cost: [21, 12], strong: 'ラウンド 5 に 1 回、自分の手番に、手番を使わずに恩寵枠 1 つの効果を使える（使用済みの枠でもよい・枠は埋まらない）', weak: 'ラウンド 5 に 1 回、協調 2 か生命核 1 を払って、自分の手番に、手番を使わずに恩寵枠 1 つの効果を使える（使用済みの枠でもよい・枠は埋まらない）', permWeak: true },
    KS: { name: '早熟', cat: 'N', cost: [21, 12], strong: '器官を形成したとき・特殊器官を取ったとき、その札の収入時の効果をその場で 1 回受け取る', weak: '系統の第 1 形態を形成したとき、その収入時の効果をその場で 1 回受け取る', permWeak: true },
    KG: { name: '異形', cat: 'N', cost: [24, 15], strong: '器官を、形態の順を問わずに形成できる', weak: '第 1 形態を持っていれば、その系統の第 3 形態を形成できる（第 2 形態を飛ばせる）', permWeak: true },
    KB: { name: '俊敏', cat: 'N', cost: [21, 9], strong: 'ラウンドの初めに手番順を決めるとき、自分が先頭になる', weak: 'ラウンドの初めに手番順を決めるとき、自分の順番が 1 つ前になる（すぐ前の人も俊敏を持っていれば変わらない）', permWeak: true },
    NN: { name: '多様', cat: 'N', cost: [18, 9], strong: '収入のたび、器官を持つ系統の数で 1＝E／2＝E・G／3＝E・G・P／4＝E・G・P・好きな資源 を各+4', weak: '収入のたび、器官を持つ系統の数で 1＝E／2＝E・G／3＝E・G・P／4＝E・G・P・好きな資源 を各+2', permWeak: true }, // T51（O-99）：nnGain
    NR: { name: '適応放散', cat: 'N', cost: [12, 9], strong: '器官の系統完成（同じ系統3枚）の成熟度+1を、通常の2系統目までに加えて3系統目でも得る', strongTwo: '器官の系統完成が 2 枚で成立する（1 系統だけ・取得時に 2 枚の系統があれば即時）', strongTwo2: '器官の系統完成が 2 枚で成立する（2 系統まで・取得時に 2 枚の系統があれば即時）', weakTwo: '器官の系統完成が 2 枚で成立する（1 系統だけ・取得時に 2 枚の系統があれば即時）', weak: '系統完成のたびE+{3}', permWeak: true }, // strongTwo2／weakTwo＝T14（nrTwoN [2,1]・第71部 §5） // strongTwo＝T13（nrMode 'two'） // 2026-11-05 文言を具体的に（ユーザー「意味がぴんとこない」）
  });
  // 画像の代替（新しいIDは既存の絵を仮に使う）
  G.ART_ALIAS = { KA: 'DV', KE: 'DI', KI: 'IB', KS: 'DA', KG: 'DB', KB: 'IG', NA: 'IG', NW: 'DB', NI: 'DV', NQ: 'DI', NJ: 'MC', NX: 'IP', NN: 'IB', Ad1: 'Li1', Ad2: 'Li2', Ad3: 'Li3', NG: 'DB', NO: 'MC', NU: 'IG', NV: 'DA', NT: 'DI', Di1: 'Ca1', Di2: 'Ca2', Di3: 'Ca3', Yr1: 'Re1', Yr2: 'Re2', Yr3: 'Re3', NY: 'IB', ND: 'DA', NH: 'IP', NK: 'IG', NZ: 'MC', Sv1: 'Cv1', Sv2: 'Cv2', Sv3: 'Cv3', NC: 'IG', NB: 'MC', NM: 'DA', NL: 'IP', NF: 'DI', NR: 'DV', Mg1: 'Cv1', Mg2: 'Cv2', Mg3: 'Cv3', Tl1: 'Tr1', Tl2: 'Tr2', Tl3: 'Tr3', Hc1: 'Li1', Hc2: 'Li2', Hc3: 'Li3', Pu1: 'St1', Pu2: 'St2', Pu3: 'St3', Cx1: 'Ca1', Cx2: 'Ca2', Cx3: 'Ca3' };
  // 試作：上位形質（終盤のGの出口。RS.premium のときだけアクション 'premium' で購入可。形質として数える＝青ゲート・4/8枚目にも算入）
  Object.assign(G.TRAITS, {
    XA: { name: '結晶核', cat: 'X', cost: [12, 10], strong: '即時 祝福+2', weak: '即時 祝福+1', permWeak: false, instant: true, premium: true },
    XB: { name: '超進化', cat: 'X', cost: [12, 10], strong: '成熟度+1（上限×7）', weak: '即時 祝福+1', permWeak: false, instant: true, premium: true },
    XC: { name: '深層記憶', cat: 'X', cost: [10, 8], strong: '収入時 E+3 G+2（恒久）', weak: '収入時 E+2 G+1（恒久）', permWeak: true, premium: true },
    XD: { name: '適応爆発', cat: 'X', cost: [10, 8], strong: '全トラックの進化コスト-3（恒久）', weak: '全トラックの進化コスト-2（恒久）', permWeak: true, premium: true },
  });
  G.PREMIUM_ORDER = ['XA', 'XB', 'XC', 'XD'];

  // 器官・初期固定12種（連結/翻訳/転流/律動）
  G.ORGANS = {
    Li1: { lin: 'Li', tier: 1, name: '連結膜', strong: '以後、器官を形成するたびE+{2}', weak: '以後、器官を形成するたびE+{1}' },
    Li2: { lin: 'Li', tier: 2, name: '連結網', strong: '形成するたび好きな資源+{3}', weak: '形成するたび好きな資源+{2}' },
    Li3: { lin: 'Li', tier: 3, name: '連結核', strong: '系統を完成させるたび好きな資源+{6}', weak: '同 +{4}' },
    Tr1: { lin: 'Tr', tier: 1, name: '翻訳膜', strong: '形質獲得のGコスト-1', weak: 'ゲーム中3回の形質獲得のみ-1' },
    Tr2: { lin: 'Tr', tier: 2, name: '転写酵素', strong: '形質獲得＋形質強化のG-2', weak: '同 -1' },
    Tr3: { lin: 'Tr', tier: 3, name: '全翻訳', strong: '形質獲得・形質強化・自己複製のG-3', weak: '同 -2' },
    Fl1: { lin: 'Fl', tier: 1, name: '流路', strong: '収入時、E↔Gを最大3振替（1:1）', weak: '最大2' },
    Fl2: { lin: 'Fl', tier: 2, name: '転換槽', strong: '収入時、最大5振替', weak: '最大4' },
    Fl3: { lin: 'Fl', tier: 3, name: '万象炉', strong: 'いつでもE↔G 1:1振替・上限なし', weak: '収入時のみ上限なし' },
    Rh1: { lin: 'Rh', tier: 1, name: '先導', strong: '毎R、整列後の手番順を1つ前に', weak: 'ゲーム中3回' },
    Rh2: { lin: 'Rh', tier: 2, name: '先手核', strong: '毎R、最初のアクションのEコスト-3', weak: '-1' },
    Rh3: { lin: 'Rh', tier: 3, name: '先制権', strong: '毎R、初手のみ占有盤の排他を無視', weak: 'ゲーム中3回' },
    Ca1: { lin: 'Ca', tier: 1, name: '触媒膜', strong: '以後、器官の形成コスト-1E', weak: 'ゲーム中3回の形成のみ-1E' },
    Ca2: { lin: 'Ca', tier: 2, name: '促進酵素', strong: '進化コスト-1E（最低1）', weak: 'ゲーム中3回' },
    Ca3: { lin: 'Ca', tier: 3, name: '全触媒', strong: '進化＋形成＋資源変換(E→G)のコスト-2E（最低1）', weak: '同 -1E' },
    Cv1: { lin: 'Cv', tier: 1, name: '収斂膜', strong: '収入時、保有器官数÷2（切捨）の好きな資源', weak: '÷3' },
    Cv2: { lin: 'Cv', tier: 2, name: '群心器', strong: '器官が3・6・9枚に達するたび協調+1（遡って算入）', weak: '4枚ごと' },
    Cv3: { lin: 'Cv', tier: 3, name: '極相体', strong: '器官6枚で収入全種+1／9枚で+2', weak: '器官7枚で全種+1のみ' },
    Re1: { lin: 'Re', tier: 1, name: '感応点', strong: '形成時、到達済みのLv3★/Lv5★報酬1つの弱版を再発動', weak: '同（恒久効果は一時扱い）' },
    Re2: { lin: 'Re', tier: 2, name: '共鳴膜', strong: '形成時に色を1つ選ぶ。自分の2色コンボ判定でその色をワイルド扱い', weak: '終了時に1コンボのみ' },
    Re3: { lin: 'Re', tier: 3, name: '環境掌握', strong: '形成時、到達済み報酬1つの強版を再発動＋探索-2E', weak: '弱版を再発動＋-1E' },
    St1: { lin: 'St', tier: 1, name: '放出腺', strong: 'アクション：P→E 2:1（最大P15→E7）', weak: '最大P10→E5' },
    St2: { lin: 'St', tier: 2, name: '爆発腔', strong: 'アクション：P→G 3:1（最大P12→G4）', weak: '最大P9→G3' },
    St3: { lin: 'St', tier: 3, name: '臨界炉', strong: 'ラウンド1回・ワーカー不要でP→E（最大P15→E7）とP→G（最大P12→G4）を同時に', weak: 'ワーカー必要（上限は同じ）' },
  };
  // T7（第14部）の器官：系統＝トラックの色に対応する「3段階で育つ体のしくみ」
  Object.assign(G.ORGANS, {
    Mg1: { lin: 'Mg', tier: 1, name: '呼吸膜', strong: '収入 E+{2}', weak: '収入 E+{1}' }, // ※organSameEffect では weak は使わない
    Mg2: { lin: 'Mg', tier: 2, name: '呼吸腺', strong: '収入 E+{1} G+{1}', weak: '収入 G+{1}' },
    Mg3: { lin: 'Mg', tier: 3, name: '呼吸核', strong: '収入 全種+{mg3Inc:1} ＋ 器官 1 枚ぶんとして数える', weak: '収入 全種+{mg3Inc:1}' },
    Tl1: { lin: 'Tl', tier: 1, name: '転写膜', strong: '形質のGコスト-{2}', weak: '-{1}' },
    Tl2: { lin: 'Tl', tier: 2, name: '転写腺', strong: '形質のGコスト-{3}（系統内の最大値）', weak: '-{2}' },
    Tl3: { lin: 'Tl', tier: 3, name: '転写核', strong: '形質のGコスト-{4} ＋ 知性の臨界+1', weak: '-{3}' },
    Hc1: { lin: 'Hc', tier: 1, name: '群心点', strong: '形成時 協調+1', weak: '形成時 協調+1' }, // 文言は T7 の hc1Coop [1,1] に合わせた（2026-10-24）
    Hc2: { lin: 'Hc', tier: 2, name: '群心網', strong: '群体同期・群体融合で協調+2', weak: '群体同期・群体融合で協調+1' },
    Hc3: { lin: 'Hc', tier: 3, name: '群心核', strong: '協調加算の端数を切り上げ ＋ 社会の臨界+1', weak: '協調加算の端数を切り上げ', strongB: '協調加算+{1} ＋ 社会の臨界+1', weakB: '協調加算+{1}' }, // 2026-10-20 上限撤廃に伴い「上限+2/+1」から差し替え。倍化版（hc3Bonus）では strongB/weakB
    Pu1: { lin: 'Pu', tier: 1, name: '脈動点', strong: '形成時 生命核+1', weak: '同' },
    Pu2: { lin: 'Pu', tier: 2, name: '脈動腺', strong: '生命核の産出 +{1}/L', weak: '同' },
    Pu3: { lin: 'Pu', tier: 3, name: '脈動核', strong: '1L＝E{4}／G{4} ＋ 身体の臨界+1', weak: '1L＝E{4}／G{4}' },
    Cx1: { lin: 'Cx', tier: 1, name: '促進点', strong: '進化 -{1}E', weak: '同' },
    Cx2: { lin: 'Cx', tier: 2, name: '促進腺', strong: '進化 -{2}E（系統内の最大値）', weak: '-{1}E' },
    Cx3: { lin: 'Cx', tier: 3, name: '全促進', strong: '進化 -{3}E', weak: '-{2}E' },
  });
  // T15（第71部 §25・§26）：新系統 孵化 Fk／神経 Nv／発光 Lm（定価は基準 12+3／15+6／21+6）と代謝 Lv4 の特殊器官（系統なし＝lin 'Sp'・場の 5 枚から先着 1 枚。名前は仮）
  Object.assign(G.ORGANS, {
    Fk1: { lin: 'Fk', tier: 1, name: '孵化膜', strong: '収入 P+12', weak: '同' },
    Fk2: { lin: 'Fk', tier: 2, name: '孵化腺', strong: '形成時 P+24 ＋ 収入 P+12', weak: '同' },
    Fk3: { lin: 'Fk', tier: 3, name: '孵化核', strong: '形成時 繁殖を 1 回、手番なしで（支払いは通常・同時払いも可）＋ 収入 P+12', weak: '同' },
    Nv1: { lin: 'Nv', tier: 1, name: '神経点', strong: 'この器官は形質 1 枚として数える（知性の臨界・形質 3／6 枚目の成熟度）', weak: '同' },
    Nv2: { lin: 'Nv', tier: 2, name: '神経網', strong: '形質 1 枚として数える ＋ 収入 G+3', weak: '同' },
    Nv3: { lin: 'Nv', tier: 3, name: '神経核', strong: '形質 1 枚として数える ＋ 形成時 祝福+1', weak: '同' },
    Pr1: { lin: 'Pr', tier: 1, name: '遊泳膜', strong: `${G.STAR_NAME}を 1 段上げるたび E+6（上げ方を問わない）`, weak: '同' }, // T27（O-27）：推進（数値は propel）
    Pr2: { lin: 'Pr', tier: 2, name: '遊泳腺', strong: `収入 ${G.STAR_NAME}の Lv2 以上 1 つにつき P+6`, weak: '同' },
    Pr3: { lin: 'Pr', tier: 3, name: '遊泳核', strong: `形成時 ${G.STAR_NAME}の進化を 1 回、手番なしで（額は払う・1 段か二段進化）`, weak: '同' },
    Lm1: { lin: 'Lm', tier: 1, name: '発光点', strong: '収入 G+3', weak: '同' },
    Lm2: { lin: 'Lm', tier: 2, name: '発光腺', strong: '形成時 祝福+1', weak: '同' },
    Lm3: { lin: 'Lm', tier: 3, name: '発光核', strong: '形成時 痕跡+1 ＋ 祝福+1', weak: '同' },
    Sv1: { lin: 'Sv', tier: 1, name: '貯蔵膜', strong: '収入 G+4', weak: '同' }, // T44（O-79）：貯蔵（数値は svInc）
    Sv2: { lin: 'Sv', tier: 2, name: '貯蔵腺', strong: '収入 E+9', weak: '同' },
    Sv3: { lin: 'Sv', tier: 3, name: '貯蔵核', strong: '収入のたびに好きな資源（E・G・P）を 1 種選んで +12', weak: '同' },
    Di1: { lin: 'Di', tier: 1, name: '消化膜', strong: '収入のとき P10 を払って E+12 してよい（収入を受け取ったあとに選ぶ）', weak: '同' }, // T49（O-91）：消化（数値は diPay）
    Di2: { lin: 'Di', tier: 2, name: '消化腺', strong: '収入のとき P10 を払って G+8 してよい（消化膜とは別に払える）', weak: '同' },
    Di3: { lin: 'Di', tier: 3, name: '消化核', strong: '淘汰をするたび 好きな資源（E・G・P）+9', weak: '同' },
    Yr1: { lin: 'Yr', tier: 1, name: '年輪膜', strong: '収入 E+2×今のラウンド数（ラウンド 3 の収入なら E+6）', weak: '同' }, // T49（O-91）：年輪（数値は yrInc）
    Yr2: { lin: 'Yr', tier: 2, name: '年輪腺', strong: '形成時 G+6 ＋ 収入 G+1×今のラウンド数', weak: '同' },
    Yr3: { lin: 'Yr', tier: 3, name: '年輪核', strong: '形成時 好きな資源（E・G・P）+6×今のラウンド数（ラウンド 4 に形成すれば +24）', weak: '同' },
    Ad1: { lin: 'Ad', tier: 1, name: '寄生膜', strong: '形成時 合流進出 1 回（手番なし）', weak: '同' }, // T51（O-99）：寄生（adJoin・adCoopDisc・adLaunch）
    Ad2: { lin: 'Ad', tier: 2, name: '寄生腺', strong: '協調進出と淘汰の 2 人目の協調 −1（共生と重ねても 1 より下がらない）', weak: '同' },
    Ad3: { lin: 'Ad', tier: 3, name: '寄生核', strong: '協調進出の獲得量 4 倍（協調の上乗せは別）', weak: '同' },
    SpE: { lin: 'Sp', tier: 0, special: true, name: '蓄電嚢', strong: '収入 器官 1 枚につき E+3', weak: '同' },
    SpG: { lin: 'Sp', tier: 0, special: true, name: '遺伝嚢', strong: '収入 器官 1 枚につき G+2', weak: '同' },
    SpP: { lin: 'Sp', tier: 0, special: true, name: '育児嚢', /* O-81（2026-11-20）：貯蔵腔 → 育児嚢（名前だけ・系統「貯蔵」と字が重なるため） */ strong: '収入 器官 1 枚につき P+5', weak: '同' },
    SpC: { lin: 'Sp', tier: 0, special: true, name: '交信腔', strong: '収入 器官 2 枚につき 協調+1', weak: '同' },
    SpM: { lin: 'Sp', tier: 0, special: true, name: '循環腔', strong: '収入 器官 1 枚につき E+1 G+1', weak: '同' },
  });
  // T13（第70部 §6・organFx 2）：器官効果の第2版の効果文（数は T13 の絶対値）。organDef(x, id) で数値セットに応じて差し替える
  G.ORGANS_V2 = {
    Cx1: { strong: 'E の支払い −3（進化・器官・共用盤）', weak: '同' },
    Cx2: { strong: 'E の支払い −6・G の支払い −3（形質・器官。系統内の最大値）', weak: '同' },
    Cx3: { strong: 'E の支払い −9・G の支払い −6', weak: '同' },
    Li1: { strong: '形成時、持っている器官 1 枚につき E+6（この器官も数える・6 枚まで）', weak: '同' },
    Li2: { strong: '形成時、持っている器官 1 枚につき好きな資源+6（6 枚まで）', weak: '同' },
    Li3: { strong: '形成時、持っている器官 1 枚につき好きな資源+9（6 枚まで）', weak: '同' },
    Tl1: { strong: '形成時 G+6 ＋ 形質のGコスト−6', weak: '同' },
    Tl2: { strong: '形成時 G+9 ＋ 知性の臨界+1 ＋ 形質のGコスト−9（系統内の最大値）', weak: '同' },
    Tl3: { strong: '形成時 形質 1 枚を無料で（G15 以下・強が残っていれば強）＋ 形質のGコスト−12', weak: '同' },
    Hc1: { strong: '形成時 協調+2', weak: '同' },
    Hc2: { strong: '形成時 協調+2 ＋ 群体同期・群体融合で協調+2', weak: '同' },
    Mg2: { strong: '形成時 E+6 ＋ 収入 E+3 G+3', weak: '同' },
    Pu2: { strong: '形成時 生命核+1 ＋ 生命核の産出 +3/L', weak: '同' },
  };
  // T14（第71部 §11・ユーザー決定）：ゲート+1 を外した 3 段目・転写腺の効果文（noOrganGate のとき V2 の上に重ねる）
  G.ORGANS_V3 = {
    Tl2: { strong: '形成時 G+9 ＋ 弱の形質 1 枚を無料で（弱の値段 G12 以下）＋ 形質のGコスト−9（系統内の最大値）', weak: '同' },
    Hc3: { strong: '協調加算+{1} ＋ 形成時 自由行動+1', weak: '同', strongB: '協調加算+{1} ＋ 形成時 自由行動+1', weakB: '同' },
    Pu3: { strong: '形成時 生命核+1 ＋ 1L＝E18／G18', weak: '同' },
  };
  // T18（O-12・第71部 §36 C1）：連結の効果文（liMode 'lineage' のとき V2／V3 の上に重ねる）
  G.ORGANS_V4 = {
    Li1: { strong: '形成時 E+6', weak: '同' },
    Li2: { strong: '形成時 好きな資源+6', weak: '同' },
    Li3: { strong: '形成時、完成した系統 1 つにつき好きな資源+12（この器官で完成する連結も数える）', weak: '同' },
  };
  // T19（O-13 #4・#5）：神経は形質 2 枚ぶん（知性の数えの全部）・神経網／発光点の収入（nvTrait 2 のとき重ねる）
  G.ORGANS_V5 = {
    Nv1: { strong: 'この器官は形質 2 枚として数える（知性の臨界・形質の成熟度・知性 Lv4 の祝福・知性の神の裁定）', weak: '同' },
    Nv2: { strong: '形質 2 枚として数える ＋ 収入 G+{nv2Inc:3}', weak: '同' },
    Nv3: { strong: '形質 2 枚として数える ＋ 形成時 祝福+1', weak: '同' },
    Lm1: { strong: '収入 G+{lm1Inc:3}', weak: '同' },
  };
  // T20（O-15）：神経は 1 段目・2 段目が形質 1 枚ぶん、3 段目が 2 枚ぶん（nvW のとき V5 の上に重ねる）
  G.ORGANS_V6 = {
    Nv1: { strong: 'この器官は形質 1 枚として数える（知性の臨界・形質の成熟度・知性 Lv4 の祝福・知性の神の裁定）', weak: '同' },
    Nv2: { strong: '形質 1 枚として数える ＋ 収入 G+{nv2Inc:3}', weak: '同' },
    Nv3: { strong: '形質 2 枚として数える ＋ 形成時 祝福+1', weak: '同' },
  };
  // T22（O-18）：脈動の効果文（pulseInc のとき重ねる）
  G.ORGANS_V7 = {
    Pu1: { strong: '収入 P+15', weak: '同' },
    Pu2: { strong: '収入 P+25', weak: '同' },
    Pu3: { strong: '緊急進出の獲得量 4 倍（協調の上乗せは別）', weak: '同' },
  };
  G.organDef = (x, id) => { const R = (x && x.rules !== undefined) ? G.RULESETS[x.rules || 'v1'] : (x || {}); const d = G.ORGANS[id]; if (!d) return d; let o = (R && R.organFx === 2 && G.ORGANS_V2[id]) ? Object.assign({}, d, G.ORGANS_V2[id]) : d; if (R && R.noOrganGate && G.ORGANS_V3[id]) o = Object.assign({}, o, G.ORGANS_V3[id]); if (R && R.liMode === 'lineage' && G.ORGANS_V4[id]) o = Object.assign({}, o, G.ORGANS_V4[id]); if (R && R.nvTrait === 2 && G.ORGANS_V5[id]) o = Object.assign({}, o, G.ORGANS_V5[id]); if (R && R.nvW && G.ORGANS_V6[id]) o = Object.assign({}, o, G.ORGANS_V6[id]); if (R && R.pulseInc && G.ORGANS_V7[id]) o = Object.assign({}, o, G.ORGANS_V7[id]); if (R && R.hc2Herd && id === 'Hc2') o = Object.assign({}, o, { strong: `形成時 協調+${R.hc2Coop} ＋ 群体同期・群体融合で協調+${R.hc2Herd}`, weak: '同' }); /* T28（O-29） */ if (R && R.joinNow && ['strong', 'weak', 'strongB', 'weakB'].some(k => o[k] && o[k].includes('形成時 自由行動+1'))) { const fx = (t) => t && t.replace('形成時 自由行動+1', '形成時 合流進出 1 回（その場で使う）'); o = Object.assign({}, o, { strong: fx(o.strong), weak: fx(o.weak), strongB: fx(o.strongB), weakB: fx(o.weakB) }); } /* O-46：群心核 Hc3 は joinNow（T19 以降）なら合流進出（engine の addShield） */ if (R && ((id === 'Lm2' && R.lm2Vg > 1) || (id === 'Lm3' && R.lm3Vg > 1))) { const v = id === 'Lm2' ? R.lm2Vg : R.lm3Vg; const fx = (t) => t && t.replace('祝福+1', '祝福+' + v); o = Object.assign({}, o, { strong: fx(o.strong), weak: fx(o.weak) }); } /* T32（O-47）：発光腺・発光核の祝福+2 */ if (R && R.organTextOv && R.organTextOv[id]) o = Object.assign({}, o, R.organTextOv[id]); /* T42（O-76）：器官の文の差し替え */ return o; }; // x＝ゲーム状態 or 数値セット
  G.isChanged = (x, id) => { const R = (x && x.rules !== undefined) ? G.RULESETS[x.rules || 'v1'] : (x || {}); return !!(R && R.changed && R.changed.includes(id)); }; // 画面の「改」バッジ
  G.ORGAN_FIELD = ['Li1', 'Li2', 'Li3', 'Tr1', 'Tr2', 'Tr3', 'Fl1', 'Fl2', 'Fl3', 'Rh1', 'Rh2', 'Rh3']; // 初心者固定
  G.LINEAGES = { Ad: '寄生', Di: '消化', Yr: '年輪', Sv: '貯蔵', Li: '連結', Tr: '翻訳', Fl: '転流', Rh: '律動', Ca: '触媒', Cv: '収斂', Re: '感応', St: '応力', Mg: '呼吸', Tl: '転写', Hc: '群心', Pu: '脈動', Cx: '促進', Fk: '孵化', Nv: '神経', Lm: '発光', Pr: '遊泳', Sp: '特殊' };
  G.LINEAGE_TYPE = { cumulative: ['Li', 'Ca', 'Cv', 'Tr'], functional: ['Fl', 'Rh', 'Re', 'St'] };
  G.ST_CAPS = { St1: [15, 10], St2: [12, 9], St3: [15, 12] }; // [強, 弱] or St3:[P→E上限, P→G上限]

  // 個人アクションカード20
  G.CARDS = {
    A: { name: 'E固定獲得', text: '+3E' },
    B: { name: 'G固定獲得', text: '+2G' },
    C: { name: '複合獲得', text: '+2E +1G' },
    D: { name: 'E群体獲得', text: '+2E ＋ P20ごとに+1E（最大+5E）' },
    E: { name: 'G群体獲得', text: '+1G ＋ P20ごとに+1G（最大+4G）' },
    F: { name: 'P→E変換', text: 'P-5 → +3E' },
    G: { name: 'P→G変換', text: 'P-5 → +2G' },
    H: { name: 'P収集', text: '+5P' },
    I: { name: '全資源小収集', text: '+1E +1G +2P' },
    J: { name: '資源→P変換', text: 'E-2→P+6 または G-1→P+5' },
    K: { name: '協調連動獲得', text: '+2E ＋ 協調×1E' },
    L: { name: '痕跡連動獲得', text: '+3P ＋ 保有痕跡×2P' },
    M: { name: '形質連動獲得', text: '+1E ＋ 保有形質×1E（最大+5）' },
    N: { name: '知性連動獲得', text: '+1G ＋ 知性Lv×1G' },
    O: { name: '博打収集', text: '所持Eを全て支払い、1EにつきP+2' },
    P: { name: '個人変換', text: 'E-3 → G+2' },
    Q: { name: '安定収集', text: '+1E +1G' },
    R: { name: 'P収集弱', text: '+3P ＋ P20ごとに+1P' },
    S: { name: '早期形質支援', text: '知性Lv2以下なら+3G、Lv3以上は+1G' },
    T: { name: '繁殖連動獲得', text: 'P+6。繁栄度×4以上ならP+10' },
  };
  G.CARD_ORDER = 'ABCDEFGHIJKLMNOPQRST'.split('');

  // 種族（基本4）
  G.SPECIES = {
    wing:  { name: '光翼類',     track: 'body', order: 1, stock: { E: 2, G: 1, P: 4 }, passive: '身体トラックLv2スタート', type: '速攻', hint: '身体トラックをLv2から始められ、身体Lv3★の先駆の報酬を狙いやすい。' },
    arm:   { name: '九腕知性体', track: 'intel', order: 2, stock: { E: 2, G: 2, P: 4 }, passive: 'コストG4以下の形質1枚を取得済みでスタート', type: '形質', hint: '形質を1枚持って始まる。形質集めと知性トラックに向く。' },
    ant:   { name: '万列協和衆', track: 'social', order: 4, stock: { E: 4, G: 1, P: 6 }, passive: '協調1でスタート', type: '協調・初心者向け', hint: '協調で序盤から行動が強く、資源も多め。クセが少なく扱いやすい。' },
    manta: { name: '群泳双盤',   track: 'metab', order: 3, stock: { E: 2, G: 0, P: 0 }, passive: 'P+10 ＋ E収入+1（恒久）', type: '物量', hint: 'P+10とE収入+1で資源が豊富。形質の取得は遅め。' },
  };

  // コンボ
  G.COMBOS2 = [['body', 'intel'], ['body', 'metab'], ['body', 'social'], ['intel', 'metab'], ['intel', 'social'], ['metab', 'social']];
  G.COMBOS3 = [['body', 'intel', 'metab'], ['body', 'intel', 'social'], ['body', 'metab', 'social'], ['intel', 'metab', 'social']];
  G.BEGINNER_COMBOS = { two: [0, 1, 4, 5], three: [0, 3] };

  // 共有スロット定義（表示順）
  G.SLOTS = [
    { id: 'E5',   group: 'res',  excl: true,  name: '熱源吸収',   text: '+5E' },
    { id: 'EG',   group: 'res',  excl: true,  name: '群体同期',     text: '+2E ＋ P10ごとに+1E' },
    { id: 'G3',   group: 'res',  excl: true,  name: '配列解析',   text: '+3G' },
    { id: 'GG',   group: 'res',  excl: true,  name: '群体融合',     text: '+1G ＋ P10ごとに+1G' },
    { id: 'P8',   group: 'res',  excl: true,  name: '個体培養',     text: '+8P' },
    { id: 'ALL',  group: 'res',  excl: true,  name: '資源合成', text: '+2E +1G +4P' },
    { id: 'PB',   group: 'res',  excl: true,  name: '自己複製', text: 'G2 → P+10' },
    { id: 'TRK',  group: 'trk',  excl: false, name: '進化', text: '2/3/5/8E（ワーカー必須）', worker: true },
    { id: 'BRD',  group: 'trk',  excl: false, name: '繁殖',  text: 'P30→×4 / P50→×5（ワーカー必須）', worker: true },
    { id: 'ORG',  group: 'org',  excl: false, name: '器官形成',  text: '2E+1G / 3E+1G / 5E+1G（弱はG0）' },
    { id: 'MB',   group: 'mass', excl: true,  name: '淘汰(身体)', text: 'P20 → 痕跡+1' },
    { id: 'MI',   group: 'mass', excl: true,  name: '淘汰(知性)', text: 'P20 → G4以下の形質を異なる2種' },
    { id: 'MS',   group: 'mass', excl: true,  name: '淘汰(社会)', text: 'P20 → 協調+2' },
    { id: 'MM',   group: 'mass', excl: true,  name: '淘汰(代謝)', text: 'P20 → E+10 G+10' },
    { id: 'TRT',  group: 'oth',  excl: true,  name: '形質獲得／形質強化', text: 'Gを払い形質を取得・差額+1で上位へ' },
    { id: 'TRT2', group: 'oth',  excl: true,  name: '形質獲得（割増）', text: '通常コスト＋ラウンド数ぶんのE', ext: 'x1' }, // 拡張x1のみ
    { id: 'MIM',  group: 'oth',  excl: true,  name: '模倣',     text: 'Gを払い 到達済みの Lv2／Lv3★ の即時(!)効果を1つ', rs: 'gSlots' }, // T7 第21部：G を払う先取り枠
    { id: 'EXP',  group: 'oth',  excl: true,  name: '発現',     text: 'Gを払い 痕跡+1（先駆なし）', rs: 'gSlots' },
    { id: 'GEM',  group: 'oth',  excl: true,  name: '献上（遺伝子）', text: 'G(10−形質数・下限5) → 祝福+1' },
    { id: 'TE',   group: 'trib', excl: true,  name: '恩寵枠（エネルギー）', text: 'E → 祝福+1', rs: 'tribute' }, // 第33部：R6 から開く早取りの恩寵枠
    { id: 'TP',   group: 'trib', excl: true,  name: '恩寵枠（個体数）', text: 'P → 祝福+1', rs: 'tribute' },
    { id: 'TR',   group: 'trib', excl: true,  name: '恩寵枠（痕跡）', text: 'E+P → 痕跡+1', rs: 'tribute' },
    { id: 'TO',   group: 'trib', excl: true,  name: '器官の恩寵', text: '器官1枚を無料＋もう1枚を半額', rs: 'tribute' }, // 第35部：多彩な恩寵枠（毎ゲーム pool から pick 枚）
    { id: 'TT',   group: 'trib', excl: true,  name: '形質の恩寵', text: 'G → 形質2枚まで無料', rs: 'tribute' },
    { id: 'TA',   group: 'trib', excl: true,  name: '錬金', text: '（廃止・色の廃止により未使用）', rs: 'tribute' },
    { id: 'TB',   group: 'trib', excl: true,  name: '神の加護', text: '資源枠1つを今すぐ（使用済みでも）＋残りの手番は資源枠が倍', rs: 'tribute' },
    { id: 'TJ',   group: 'trib', excl: true,  name: '進化の恩寵', text: '進化2回・E の支払い −E', rs: 'tribute' },
    { id: 'TAL',  group: 'trib', excl: true,  name: '祭壇の恩寵', text: '祭壇の払い口 1 つを半額で', rs: 'tribute' }, // T32（O-47）
    { id: 'TLF',  group: 'trib', excl: true,  name: '命の恩寵', text: '生命核+3', rs: 'tribute' },
    { id: 'TBR',  group: 'trib', excl: true,  name: '繁殖の恩寵', text: '繁殖 1 段を半額で', rs: 'tribute' },
    { id: 'TST',  group: 'trib', excl: true,  name: '星の恩寵', text: '星海を 1 段（条件 1 種だけ払う）', rs: 'tribute' }, // T49（O-91）
    { id: 'TCU',  group: 'trib', excl: true,  name: '淘汰の恩寵', text: 'P100 → 異なる淘汰 2 種', rs: 'tribute' },
    { id: 'SCAN', group: 'cu',   excl: false, name: '探索', text: 'E5 → 他者の最高Lv×2の資源' },
    { id: 'ADP',  group: 'cu',   excl: false, name: '適応進化',  text: 'L1 → Lv1のトラックを+1（ワーカー必須）', worker: true },
    { id: 'CNV',  group: 'cu',   excl: false, name: '資源変換',  text: 'E2→G1 / G2→E1 / P8→E3 / P8→G2' },
    { id: 'RSV',  group: 'cu',   excl: false, name: '予備動員',  text: '無料で E+2 または G+1' },
    { id: 'RST',  group: 'cu',   excl: false, name: '復元',     text: '取られた強の形質を強の効果で取る（強の値段＋E9・1人1回）', rs: 'restore' }, // 2026-11-05 T10（第59部）
    { id: 'AMP',  group: 'cu',   excl: false, name: '増幅',     text: 'E15 → 器官1つ（数の効果を持つ器官）の効果を以後2倍（1人1回）', rs: 'amplify' },
    { id: 'BST',  group: 'cu',   excl: false, name: '急速形成',  text: '同じ系統の器官を 2〜3 枚、形態の順に続けて形成（各々の値段と追随の代償・ワーカー 1）', rs: 'burst' }, // 2026-11-08 T14（第71部 §7・§14）：増幅の置き換え
    { id: 'GTH',  group: 'cu',   excl: false, name: '採集',     text: 'E／G／P／協調+1 のどれか1つを少しだけ（置ける場所が無いときの逃げ道）', rs: 'gather' }, // 2026-11-05 ユーザー指示：パスの代わりに「1アクションで E・G・P・協調のどれかを少し得る」弱い共用アクション（値は数値セット gather）
    { id: 'PASS', group: 'cu',   excl: false, name: 'パス',     text: '置ける場所が無いときに（何も得ない）', rs: 'passSlot' }, // v3.65：採集に置き換え（旧セーブの再生用に ACTIONS.pass は残す）
  ];
  G.SLOT_BY_ID = {}; G.SLOTS.forEach(s => { G.SLOT_BY_ID[s.id] = s; });
  G.RES_SLOTS = ['E5', 'EG', 'G3', 'GG', 'P8', 'ALL']; // 緊急発進・Wなし実行・協調加算の対象
  // 試作：資源獲得スロットの統合4案（meta.slots='m4'）。早取り排他をグループ単位（各1人/R）にし、効果は従来スロットから選ぶ。紙のルール（design.md）は未変更
  G.RES_GROUPS = { RE: { name: 'E系', slots: ['E5', 'EG'] }, RG: { name: 'G系', slots: ['G3', 'GG'] }, RP: { name: 'P系', slots: ['P8', 'PB'] }, RA: { name: '全資源', slots: ['ALL'] } };
  G.RES_GROUP_OF = {}; Object.entries(G.RES_GROUPS).forEach(([g, v]) => v.slots.forEach(s => { G.RES_GROUP_OF[s] = g; }));
  G.SLOT_SET_NAME = { v7: '現行7スロット', m4: '統合4スロット' };
  // 試作：拡張ルール（meta.ext）。x1＝①形質購入枠を2つ（通常／割増=ラウンド数ぶんのE追加）②緊急発進（L1）の対象に形質購入を追加
  //   ③協調発進（協調トークン2個を取り除き、使用済みの資源獲得／形質購入スロットを使う）④大量消費（社会）の協調+2→+3。design.md 未変更
  G.EXT_NAME = { none: 'なし', x1: '形質2枠＋緊急/協調進出＋社会+3' };
  G.TRAIT_SLOTS = ['TRT', 'TRT2'];
  G.GROUP_NAME = { trib: '恩寵枠（R6 から・占有）', res: '資源獲得（占有）', trk: '進化（排他なし）', org: '器官形成（排他なし）', mass: '淘汰（占有）', oth: 'その他共有（占有）', cu: 'キャッチアップ・運用（排他なし）' };
})((typeof window !== "undefined" ? window : globalThis).G1 = (typeof window !== "undefined" ? window : globalThis).G1 || {});
