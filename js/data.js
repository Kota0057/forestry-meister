(function (global) {
  'use strict';

  var app = (global.ForestryApp = global.ForestryApp || {});

  var CONSTANTS = {
    LABOR_HOURLY_COST: 3400,       // 円 / 人・時（社会保険・諸経費込みの実務単価）
    DAILY_SITE_OVERHEAD: 18000,    // 円 / 日（現場共通管理費・安全施設費）
    HOURS_PER_STD_DAY: 7,          // 標準作業日換算（m³/人・日 表示用）
    TICK_HOURS: 0.5,               // シミュレーション1ティック（時間）
    MAX_SIM_HOURS: 600,            // 無限ループ防止上限
    SCORE_WEIGHTS: {
      productivity: 60,
      profitability: 30,
      safety: 10
    }
  };

  var PROCESS_KEYS = ['felling', 'yarding', 'hauling', 'processing'];

  var PROCESS_META = {
    road: {
      key: 'road',
      stepNo: 1,
      name: '作業道開設',
      shortName: '作業道',
      desc: '林内への作業道を整備し、木寄せ距離短縮と車両系機械の進入を可能にします。'
    },
    felling: {
      key: 'felling',
      stepNo: 2,
      name: '伐倒',
      shortName: '伐倒',
      desc: '立木を切り倒す工程。ハーベスタを選ぶと枝払い・玉切り（先行造材）も同時に行います。'
    },
    yarding: {
      key: 'yarding',
      stepNo: 3,
      name: '木寄せ',
      shortName: '木寄せ',
      desc: '伐倒した木を林内から作業道端や架線下まで引き寄せる工程。急傾斜では架線系が活躍します。'
    },
    hauling: {
      key: 'hauling',
      stepNo: 4,
      name: '集材・搬出',
      shortName: '集材',
      desc: '道端や集材線の丸太を土場（トラック積込場）まで運搬する工程です。'
    },
    processing: {
      key: 'processing',
      stepNo: 5,
      name: '造材・仕分け',
      shortName: '造材・仕分け',
      desc: '用途別に枝払い・玉切り・はい積み仕分けをして出荷できる状態に仕上げます。'
    }
  };

  var MACHINES = {
    road: [
      {
        id: 'road_none',
        name: '開設なし（既設道のみ）',
        shortName: '開設なし',
        category: '既設利用',
        roadLevel: 0,
        distMultiplier: 1.0,
        baseHoursPer100m: 0,
        hourlyCost: 0,
        mobilizationCost: 0,
        materialCostPer100m: 0,
        safeSlopeMax: 45,
        tag: '低コスト・準備0h',
        description: '新しい作業道を開設せず既設道のみを使います。段取り時間・資材費はゼロですが、木寄せ距離が長くなり車両系機械が制限されます。'
      },
      {
        id: 'road_spur',
        name: '簡易作業道（バックホウ 0.25m³級）',
        shortName: '簡易作業道',
        category: '路網整備',
        roadLevel: 1,
        distMultiplier: 0.62,
        baseHoursPer100m: 5.5,
        hourlyCost: 5600,
        mobilizationCost: 65000,
        materialCostPer100m: 36000,
        safeSlopeMax: 24,
        tag: '距離38%短縮・車両解放',
        description: '小型バックホウで簡易な作業道を開設。木寄せ距離を約38%短縮し、ハーベスタやフォワーダ等の車両系機械を現場に入れられます。'
      },
      {
        id: 'road_network',
        name: '高密度森林作業道（バックホウ 0.45m³級）',
        shortName: '高密度作業道',
        category: '路網整備',
        roadLevel: 2,
        distMultiplier: 0.32,
        baseHoursPer100m: 15.0,
        hourlyCost: 7800,
        mobilizationCost: 135000,
        materialCostPer100m: 92000,
        safeSlopeMax: 21,
        tag: '距離68%短縮・大現場向け',
        description: '壊れにくい高密度な作業道網を整備。木寄せ距離を約68%短縮し車両系効率を最大化しますが、開設時間・費用が大きいため小規模や急傾斜には不向きです。'
      }
    ],

    felling: [
      {
        id: 'chainsaw',
        name: 'チェーンソー伐倒',
        shortName: 'チェーンソー',
        category: '人力・手工具',
        baseRate: 2.3,
        hourlyCost: 450,
        mobilizationCost: 0,
        setupHours: 0.5,
        idealSlopeMax: 38,
        hardSlopeMax: 45,
        requiresRoadLevel: 0,
        outputForm: 'whole',
        tag: '全傾斜対応・低固定費',
        description: '熟練作業者による基本の伐倒方式。急傾斜や大径木でも柔軟に対応でき回送費も不要ですが、1人あたりの処理量は控えめです。'
      },
      {
        id: 'harvester',
        name: 'ハーベスタ（伐倒＋林内先行造材）',
        shortName: 'ハーベスタ',
        category: '車両系・高性能',
        baseRate: 7.6,
        hourlyCost: 11200,
        mobilizationCost: 145000,
        setupHours: 3.5,
        idealSlopeMax: 22,
        hardSlopeMax: 25,
        requiresRoadLevel: 1,
        outputForm: 'ctl',
        tag: 'CTL短幹・造材負荷軽減',
        description: '伐倒・枝払い・玉切りを1台で行う高性能林業機械。出力が短幹材（CTL）になりフォワーダと土場仕分けの効率が飛躍的に向上します。'
      },
      {
        id: 'feller_buncher',
        name: 'フェラーバンチャ（高速伐倒・集積）',
        shortName: 'フェラーバンチャ',
        category: '車両系・高性能',
        baseRate: 9.2,
        hourlyCost: 10800,
        mobilizationCost: 140000,
        setupHours: 3.5,
        idealSlopeMax: 20,
        hardSlopeMax: 24,
        requiresRoadLevel: 1,
        outputForm: 'bunched_whole',
        tag: '超高速・皆伐向き',
        description: '立木をつかんで切断し一定方向に集積する高速機械。次工程の木寄せ効率を25%高めますが、枝払い・玉切りは土場のプロセッサ等で行います。'
      }
    ],

    yarding: [
      {
        id: 'portable_winch',
        name: '小型携帯ウインチ・人力補助',
        shortName: '携帯ウインチ',
        category: '小規模・簡易',
        baseRate: 2.0,
        hourlyCost: 600,
        mobilizationCost: 5000,
        setupHours: 0.5,
        idealSlopeMax: 38,
        hardSlopeMax: 45,
        requiresRoadLevel: 0,
        sweetDistM: 65,
        isCable: false,
        tag: '低コスト・急傾斜可',
        description: '人力で運べる軽量ウインチ。急傾斜や小規模間伐で低コストに活躍しますが、長距離・大材積では作業時間が膨らみます。'
      },
      {
        id: 'grapple_winch',
        name: 'ウインチ付グラップル',
        shortName: 'ウインチグラップル',
        category: '車両系・定番',
        baseRate: 5.4,
        hourlyCost: 6200,
        mobilizationCost: 60000,
        setupHours: 1.5,
        idealSlopeMax: 24,
        hardSlopeMax: 27,
        requiresRoadLevel: 1,
        sweetDistM: 95,
        isCable: false,
        tag: '作業道と好相性',
        description: '作業道上からウインチで林内の木を引き寄せる日本の定番機。車両系システムで高いバランスを発揮します。'
      },
      {
        id: 'swing_yarder',
        name: 'スイングヤーダ（簡易架線）',
        shortName: 'スイングヤーダ',
        category: '架線系・中距離',
        baseRate: 6.8,
        hourlyCost: 7600,
        mobilizationCost: 85000,
        setupHours: 4.5,
        idealSlopeMax: 36,
        hardSlopeMax: 42,
        requiresRoadLevel: 0,
        sweetDistM: 195,
        isCable: true,
        tag: '簡易架線・中急傾斜',
        description: 'バックホウに集材ウインチを架装した機動力のある架線機。架設時間（約4.5h）はかかりますが中〜急傾斜の中距離搬出に強みがあります。'
      },
      {
        id: 'tower_yarder',
        name: 'タワーヤーダ（本格架線集材）',
        shortName: 'タワーヤーダ',
        category: '架線系・長距離',
        baseRate: 9.6,
        hourlyCost: 10200,
        mobilizationCost: 165000,
        setupHours: 8.0,
        idealSlopeMax: 40,
        hardSlopeMax: 45,
        requiresRoadLevel: 0,
        sweetDistM: 340,
        isCable: true,
        tag: '急傾斜×長距離の王道',
        description: '油圧支柱（タワー）で本格架線を張る高性能機。架設・撤去の段取り（約8h）と回送費は大きいものの、急峻・長距離・大材積で圧倒的な性能を発揮します。'
      }
    ],

    hauling: [
      {
        id: 'mini_carrier',
        name: '林内作業車（小型クローラ運搬）',
        shortName: '林内作業車',
        category: '小型車両',
        baseRate: 2.9,
        hourlyCost: 1600,
        mobilizationCost: 18000,
        setupHours: 0.5,
        idealSlopeMax: 25,
        hardSlopeMax: 30,
        requiresRoadLevel: 1,
        sweetDistM: 100,
        requiresCableYarding: false,
        tag: '小規模・短距離向け',
        description: '狭い作業道にも入りやすい小型運搬車。積載量は小さめですが固定費・損料が安く、小規模な間伐現場では黒字を残しやすい機械です。'
      },
      {
        id: 'forwarder',
        name: 'フォワーダ（高性能積載集材）',
        shortName: 'フォワーダ',
        category: '車両系・CTL',
        baseRate: 8.6,
        hourlyCost: 8800,
        mobilizationCost: 120000,
        setupHours: 2.5,
        idealSlopeMax: 22,
        hardSlopeMax: 25,
        requiresRoadLevel: 1,
        sweetDistM: 220,
        requiresCableYarding: false,
        tag: '短幹積載の高速搬出',
        description: '荷台に玉切り丸太を積んで運ぶ高性能運搬車。ハーベスタの短幹材（CTL）で+25%の効率アップ、未造材の全木は積みづらく-30%となります。'
      },
      {
        id: 'skidder',
        name: 'スキッダ／グラップル牽引集材',
        shortName: 'スキッダ',
        category: '車両系・全木',
        baseRate: 7.0,
        hourlyCost: 7000,
        mobilizationCost: 90000,
        setupHours: 1.5,
        idealSlopeMax: 22,
        hardSlopeMax: 25,
        requiresRoadLevel: 1,
        sweetDistM: 170,
        requiresCableYarding: false,
        tag: '全木・集積材の牽引',
        description: '丸太の端をつかんで牽引運搬する機械。フェラーバンチャやチェーンソーの全木材と好相性ですが、泥汚れや路面傷みに注意が必要です。'
      },
      {
        id: 'cable_direct',
        name: '架線直取り（架線で土場へ直結搬出）',
        shortName: '架線直取り',
        category: '架線直結',
        baseRate: 9.2,
        hourlyCost: 1400,
        mobilizationCost: 0,
        setupHours: 0,
        idealSlopeMax: 42,
        hardSlopeMax: 45,
        requiresRoadLevel: 0,
        sweetDistM: 350,
        requiresCableYarding: true,
        tag: '架線系専用・追加車両不要',
        description: '木寄せの架線から土場まで直接荷降ろしする方式。追加の運搬車両と回送費を省けますが、工程3でスイングヤーダ／タワーヤーダを選んだ時のみ使えます。'
      }
    ],

    processing: [
      {
        id: 'chainsaw_grapple',
        name: 'チェーンソー造材＋小型グラップル仕分け',
        shortName: 'CS造材＋仕分け',
        category: '人力・汎用',
        baseRate: 3.1,
        hourlyCost: 2400,
        mobilizationCost: 25000,
        setupHours: 0.5,
        idealSlopeMax: 45,
        hardSlopeMax: 45,
        requiresRoadLevel: 0,
        bestWithCTL: false,
        tag: '丁寧採材・低固定費',
        description: '手作業のチェーンソー造材と小型グラップルでの仕分け。大径木の丁寧な採材に向き、固定費も抑えられます。ハーベスタ後なら2.1倍の速度で仕分け可能です。'
      },
      {
        id: 'processor',
        name: 'プロセッサ高速造材＋グラップル仕分け',
        shortName: 'プロセッサ造材',
        category: '高性能・土場造材',
        baseRate: 9.8,
        hourlyCost: 9800,
        mobilizationCost: 120000,
        setupHours: 2.0,
        idealSlopeMax: 45,
        hardSlopeMax: 45,
        requiresRoadLevel: 0,
        bestWithCTL: false,
        tag: '全木・架線材の相棒',
        description: '土場で枝払い・測尺・玉切りを高速連続処理する機械。全木集材や架線直取りと組み合わせると圧倒的な生産性を生みます。'
      },
      {
        id: 'landing_sort',
        name: '土場グラップル仕分け・はい積み専任',
        shortName: '土場仕分け専任',
        category: 'CTL仕分け専用',
        baseRate: 11.2,
        hourlyCost: 3400,
        mobilizationCost: 35000,
        setupHours: 0.5,
        idealSlopeMax: 45,
        hardSlopeMax: 45,
        requiresRoadLevel: 0,
        bestWithCTL: true,
        tag: 'CTL短幹専用・高効率',
        description: 'ハーベスタで玉切り済みの短幹材を低コスト・高速に仕分けてはい積みする専任体制。未造材の全木が来ると手作業玉切りが発生し極端に低下します。'
      }
    ]
  };

  var BUCKING_POLICIES = [
    {
      id: 'quality',
      name: '歩留まり・高単価重視（A材長尺狙い）',
      shortName: '高単価重視',
      speedMult: 0.80,
      priceMult: 1.12,
      desc: '曲がりや傷を見極め、建築用A材の長尺を丁寧に採材。単価+12%／造材速度-20%。'
    },
    {
      id: 'standard',
      name: '標準採材（JAS規格標準）',
      shortName: '標準採材',
      speedMult: 1.0,
      priceMult: 1.0,
      desc: '速度と品質のバランスが取れた標準的な採材基準です。単価±0%／速度±0%。'
    },
    {
      id: 'speed',
      name: 'スピード回転重視（短尺・チップ混み）',
      shortName: '速度重視',
      speedMult: 1.22,
      priceMult: 0.90,
      desc: '細かな選別を省いて素早く処理します。速度+22%／単価-10%。'
    }
  ];

  var WORK_PACES = [
    {
      id: 'safe7',
      name: '標準 7時間/日（安全点検・定時）',
      shortName: '7時間/日',
      hoursPerDay: 7,
      efficiencyMult: 1.0,
      hazardRisk: 0,
      desc: '日本の林業標準の1日実働7時間。集中力と安全性が最も高く維持されます。'
    },
    {
      id: 'focus8',
      name: '集中 8時間/日（やや長め稼働）',
      shortName: '8時間/日',
      hoursPerDay: 8,
      efficiencyMult: 0.95,
      hazardRisk: 0.08,
      desc: '工期は短縮できますが、疲労により時間あたり効率-5%・わずかなヒヤリリスクが発生します。'
    },
    {
      id: 'over9',
      name: '残業強行 9時間/日（疲労・危険増）',
      shortName: '9時間/日',
      hoursPerDay: 9,
      efficiencyMult: 0.85,
      hazardRisk: 0.25,
      desc: '疲労で時間あたり効率-15%となり、事故による作業中断リスクが大きく高まります。'
    }
  ];

  var PRESETS = [
    {
      id: 'preset_ctl',
      name: '車両系CTL一貫',
      badge: '緩〜中傾斜×中〜大現場',
      desc: '作業道＋ハーベスタ＋グラップル＋フォワーダ＋仕分け専任の現代主力システム',
      selections: {
        road: 'road_spur',
        felling: 'harvester',
        yarding: 'grapple_winch',
        hauling: 'forwarder',
        processing: 'landing_sort',
        bucking: 'quality',
        pace: 'safe7'
      }
    },
    {
      id: 'preset_cable',
      name: '架線タワーヤーダ',
      badge: '急傾斜×長距離',
      desc: 'チェーンソー＋タワーヤーダ架線直取り＋プロセッサの急峻山岳システム',
      selections: {
        road: 'road_none',
        felling: 'chainsaw',
        yarding: 'tower_yarder',
        hauling: 'cable_direct',
        processing: 'processor',
        bucking: 'standard',
        pace: 'safe7'
      }
    },
    {
      id: 'preset_swing',
      name: '中傾斜スイングヤーダ',
      badge: '中〜急傾斜×中距離',
      desc: '作業道不要で機動的に架線を張る中距離バランスシステム',
      selections: {
        road: 'road_none',
        felling: 'chainsaw',
        yarding: 'swing_yarder',
        hauling: 'cable_direct',
        processing: 'processor',
        bucking: 'standard',
        pace: 'safe7'
      }
    },
    {
      id: 'preset_small',
      name: '小規模・低コスト',
      badge: '少材積・固定費節約',
      desc: '高価な重機回送費を避け、低損料の機械で確実に黒字を狙う編成',
      selections: {
        road: 'road_none',
        felling: 'chainsaw',
        yarding: 'portable_winch',
        hauling: 'mini_carrier',
        processing: 'chainsaw_grapple',
        bucking: 'quality',
        pace: 'safe7'
      }
    }
  ];

  var STAGES = [
    {
      id: 'stage1',
      order: 1,
      name: '緩傾斜のスギ間伐林（入門）',
      areaLabel: '入門・里山',
      slopeDeg: 12,
      distanceM: 80,
      volumeM3: 130,
      avgTreeM3: 0.45,
      harvestType: '間伐',
      initialRoadLevel: 1,
      totalCrew: 5,
      basePricePerM3: 10500,
      maxBenchmarkProd: 1.38,
      targetProfitMargin: 0.30,
      eventCount: 2,
      weatherRisk: false,
      description: 'すでに簡易作業道が入った緩やかなスギ林です。車両系機械の連携と、工程間の手待ちを減らす人員配分の基本を学びましょう。',
      hint: '既設道あり＆傾斜12°は「ハーベスタ＋フォワーダ＋土場仕分け」のCTL方式の絶好の舞台です。'
    },
    {
      id: 'stage2',
      order: 2,
      name: '中傾斜のヒノキ列状間伐',
      areaLabel: '中級・路網判断',
      slopeDeg: 20,
      distanceM: 155,
      volumeM3: 230,
      avgTreeM3: 0.50,
      harvestType: '間伐',
      initialRoadLevel: 0,
      totalCrew: 5,
      basePricePerM3: 12000,
      maxBenchmarkProd: 1.35,
      targetProfitMargin: 0.32,
      eventCount: 2,
      weatherRisk: false,
      description: '高単価なヒノキ林ですが、まだ作業道が入っていません。作業道開設の段取り時間・費用と、その見返りで得られる距離短縮・車両進入の効果を見極めましょう。',
      hint: '簡易作業道を開設して車両系CTLを入れるか、スイングヤーダ架線で攻めるか。単価の高いヒノキは高単価採材も有効です。'
    },
    {
      id: 'stage3',
      order: 3,
      name: '急傾斜・長距離の山岳スギ林',
      areaLabel: '中級・架線系',
      slopeDeg: 34,
      distanceM: 280,
      volumeM3: 310,
      avgTreeM3: 0.55,
      harvestType: '間伐',
      initialRoadLevel: 0,
      totalCrew: 6,
      basePricePerM3: 10800,
      maxBenchmarkProd: 1.10,
      targetProfitMargin: 0.28,
      eventCount: 2,
      weatherRisk: false,
      description: '車両系機械が登れない34°の急斜面と280mの長距離搬出。架線架設の準備時間はかかりますが、日本の急峻地形ならではの架線システムで突破しましょう。',
      hint: '「チェーンソー伐倒＋タワーヤーダ（架線直取り）＋プロセッサ造材」で土場と架線の連携を最大化しましょう。'
    },
    {
      id: 'stage4',
      order: 4,
      name: '小規模・点在間伐のシビアな現場',
      areaLabel: '上級・採算管理',
      slopeDeg: 21,
      distanceM: 95,
      volumeM3: 70,
      avgTreeM3: 0.40,
      harvestType: '間伐',
      initialRoadLevel: 1,
      totalCrew: 5,
      basePricePerM3: 11200,
      maxBenchmarkProd: 0.80,
      targetProfitMargin: 0.26,
      eventCount: 2,
      weatherRisk: false,
      description: '材積わずか70m³の小現場。高性能林業機械や高密度作業道を入れると「段取り時間」と「回送固定費」だけで大赤字・低生産性に陥ります。',
      hint: '既設道を活かし、固定費の安い機械（チェーンソー、ウインチ系、林内作業車）と高単価採材で利益と生産性を両立させましょう。'
    },
    {
      id: 'stage5',
      order: 5,
      name: '大径木・皆伐の大規模団地',
      areaLabel: '上級・高生産性',
      slopeDeg: 15,
      distanceM: 185,
      volumeM3: 500,
      avgTreeM3: 0.85,
      harvestType: '皆伐',
      initialRoadLevel: 0,
      totalCrew: 6,
      basePricePerM3: 10800,
      maxBenchmarkProd: 1.90,
      targetProfitMargin: 0.36,
      eventCount: 2,
      weatherRisk: false,
      description: '500m³の大規模皆伐・大径木現場！作業道網の投資と大型機械の回送費を十分に回収できます。最高水準の労働生産性（m³/人・日）に挑戦しましょう。',
      hint: '「高密度作業道」で距離を圧縮し、ハーベスタCTL一貫かフェラーバンチャ＋スキッダ＋プロセッサで高速回転を狙いましょう。'
    },
    {
      id: 'stage6',
      order: 6,
      name: '総合試験・急峻複合地形＆悪天候リスク林',
      areaLabel: '最終試験',
      slopeDeg: 28,
      distanceM: 225,
      volumeM3: 360,
      avgTreeM3: 0.60,
      harvestType: '皆伐',
      initialRoadLevel: 0,
      totalCrew: 6,
      basePricePerM3: 11200,
      maxBenchmarkProd: 1.22,
      targetProfitMargin: 0.28,
      eventCount: 3,
      weatherRisk: true,
      description: '車両系では危険で、架線系では距離と段取りが試される28°の複合現場。悪天候イベントも増える中、黒澤親方班を超えて林業マイスターの称号を掴みましょう。',
      hint: '28°の斜面は車両系の限界を超えています。架線系（タワーヤーダ／スイングヤーダ）＋土場プロセッサを選び、安全判断を徹底しましょう。'
    }
  ];

  var EVENTS = [
    {
      id: 'ev_hung_tree',
      title: 'かかり木（掛かり木）が発生！',
      icon: '⚠️',
      tag: '安全管理',
      condition: function () { return true; },
      situation: '伐倒中のスギが隣の立木に引っかかって倒れない「かかり木」が発生しました。頭上に不安定な木が残る、林業で最も死亡事故が多い危険状態です。',
      choices: [
        {
          id: 'safe_winch',
          label: '作業を中断し、けん引具（ウインチ）で安全に引き倒す',
          meta: '追加 +1.5人・時 / 安全 +1.0',
          extraPersonHours: 1.5,
          safetyDelta: 1.0,
          speedBuff: { felling: 1.04 },
          priceBuff: 1.0,
          resultText: '安全な位置からウインチで引き倒し、無災害で復帰。現場の安全意識も高まり、その後の伐倒テンポが安定しました。'
        },
        {
          id: 'push_rush',
          label: '隣の木を伐ってまとめて倒そうと急ぐ（危険行為）',
          meta: '追加 0人・時 / 安全 -3.5（事故中断リスク）',
          extraPersonHours: 3.0,
          safetyDelta: -3.5,
          speedBuff: { felling: 0.90 },
          priceBuff: 1.0,
          resultText: '「あびせ倒し」を試みた際に幹が予期せず跳ね返りヒヤリ・一部破損！復旧対応で結果的に3人・時以上のロスと安全減点が発生しました。'
        },
        {
          id: 'pro_lever',
          label: 'フェリングレバーとターンストラップで元口を回転させて処理',
          meta: '追加 +0.8人・時 / 安全 +0.4',
          extraPersonHours: 0.8,
          safetyDelta: 0.4,
          speedBuff: { felling: 1.0 },
          priceBuff: 1.0,
          resultText: '基本手技を徹底して元口を安全側へ回し、最小限の時間ロスで解消しました。'
        }
      ],
      learningNote: 'かかり木に対する「あびせ倒し（懸かり先木の伐倒）」は労働安全衛生規則で原則禁止されている重大違反です。けん引具や機械で離れて処理するのが鉄則です。'
    },
    {
      id: 'ev_rain',
      title: '急な降雨で路面・斜面がぬかるみ始めた',
      icon: '🌧️',
      tag: '天候・路網',
      condition: function (stage, state) {
        return state.plan.road !== 'road_none' || stage.weatherRisk || stage.slopeDeg >= 18;
      },
      situation: '予報より早く本降りの雨になりました。このまま重い車両を走らせると作業道が轍（わだち）で崩れ、土砂流出やスリップの恐れがあります。',
      choices: [
        {
          id: 'drain_rest',
          label: '一時待機して排水溝（横断溝）を切る',
          meta: '追加 +2.0人・時 / 全工程の悪化防止 / 安全 +0.8',
          extraPersonHours: 2.0,
          safetyDelta: 0.8,
          speedBuff: { hauling: 1.05, yarding: 1.02 },
          priceBuff: 1.0,
          resultText: '雨水を林内へ逃がす排水処理を先に行ったため路面が保たれ、雨上がりの集材スピードが維持されました。'
        },
        {
          id: 'force_drive',
          label: '工期優先でそのまま全速稼働を続ける',
          meta: '集材速度 -18% / 安全 -2.2',
          extraPersonHours: 0,
          safetyDelta: -2.2,
          speedBuff: { hauling: 0.82, yarding: 0.90 },
          priceBuff: 0.97,
          resultText: '作業道が深くえぐれて車両のスタックが多発し、集材速度が大きく低下。丸太に泥が付いて単価もわずかに落ちました。'
        }
      ],
      learningNote: '壊れない森林作業道づくりは「排水処理」が命です。雨天時に無理な運行を続けると、補修費と土砂災害リスクでトータルの生産性も大きく悪化します。'
    },
    {
      id: 'ev_sharpen',
      title: '刃の切れ味低下・機械の点検タイミング',
      icon: '🔧',
      tag: '設備保全',
      condition: function () { return true; },
      situation: '作業が中盤に入り、ソーチェーンや造材刃の切れ味が落ちてきました。切り口が荒れ、燃費・作業時間も悪化し始めています。',
      choices: [
        {
          id: 'quick_maintain',
          label: '全員で15分の目立て・グリスアップ点検を実施',
          meta: '追加 +1.0人・時 / 伐倒・造材速度 +12% / 安全 +0.5',
          extraPersonHours: 1.0,
          safetyDelta: 0.5,
          speedBuff: { felling: 1.12, processing: 1.12 },
          priceBuff: 1.0,
          resultText: '鋭い刃が木に吸い付くように切れ、作業スピードと疲労軽減の両方が劇的に改善しました！'
        },
        {
          id: 'skip_maintain',
          label: '切れ味が落ちたまま最後まで押し切る',
          meta: '追加 0人・時 / 伐倒・造材速度 -12% / 安全 -0.8',
          extraPersonHours: 0,
          safetyDelta: -0.8,
          speedBuff: { felling: 0.88, processing: 0.88 },
          priceBuff: 1.0,
          resultText: '無理に押し当てたことでキックバックの危険が増え、結果として処理速度も大きく落ちてしまいました。'
        }
      ],
      learningNote: '「急がば回れ」の代表例が目立て（刃研ぎ）と日常点検です。切れ味を保つだけで伐倒・造材の生産性が10%以上変わり、安全な作業姿勢も維持できます。'
    },
    {
      id: 'ev_butt_log',
      title: '根曲がりした良質大径木の採材判断',
      icon: '🪵',
      tag: '採材・売上',
      condition: function () { return true; },
      situation: '雪の重みで根元だけ少し曲がった大径木がまとまって土場に上がってきました。採材方針で1本あたりの売上が大きく変わります。',
      choices: [
        {
          id: 'cut_a_grade',
          label: '根元1mを丁寧に切り落とし、残りを高単価な直材（A材）で採材',
          meta: '造材速度 -6% / 木材単価 +8%',
          extraPersonHours: 0.5,
          safetyDelta: 0.2,
          speedBuff: { processing: 0.94 },
          priceBuff: 1.08,
          resultText: '美しい直材A材が揃い、市場での評価が大幅アップ！手間を少しかけた以上の売上増につながりました。'
        },
        {
          id: 'fast_short',
          label: '速度優先ですべて短尺B材・チップ材に一括玉切り',
          meta: '造材速度 +12% / 木材単価 -6%',
          extraPersonHours: 0,
          safetyDelta: 0,
          speedBuff: { processing: 1.12 },
          priceBuff: 0.94,
          resultText: '土場の処理はあっという間に進みましたが、本来高値で売れる直材を安く出荷してしまい利益が伸び悩みました。'
        }
      ],
      learningNote: '林業では「速く切ること」と同じくらい「価値の高い長さ・曲がりで切る（採材する）こと」が採算性を左右します。'
    },
    {
      id: 'ev_wind',
      title: '尾根沿いで突風・強風注意報が発令',
      icon: '💨',
      tag: '安全判断',
      condition: function (stage, state) {
        return stage.slopeDeg >= 22 || state.plan.yarding === 'swing_yarder' || state.plan.yarding === 'tower_yarder' || stage.weatherRisk;
      },
      situation: '尾根からの強い風で立木が大きく揺れ、架線ワイヤーの振れや枝折れの危険が高まっています。',
      choices: [
        {
          id: 'stop_and_prep',
          label: '危険箇所を回避し、土場仕分け・ワイヤー点検に人員を振替',
          meta: '追加 +1.0人・時 / 造材 +10% / 安全 +1.0',
          extraPersonHours: 1.0,
          safetyDelta: 1.0,
          speedBuff: { processing: 1.10 },
          priceBuff: 1.0,
          resultText: '無駄な待機にせず土場側を進めたため、安全を守りつつ全体ロスの最小化に成功しました。'
        },
        {
          id: 'continue_wind',
          label: 'そのまま伐倒・架線運転を継続する',
          meta: '安全 -2.8 / 木寄せ速度 -15%',
          extraPersonHours: 1.2,
          safetyDelta: -2.8,
          speedBuff: { yarding: 0.85, felling: 0.90 },
          priceBuff: 1.0,
          resultText: '突風で倒木方向がズレかけ、ワイヤーも大きく揺れて作業が一時中断しました。'
        }
      ],
      learningNote: '強風時は樹幹の傾きや飛散する枯れ枝（ウィドウメーカー）が予測不能になります。工程間で一時的に作業を土場へ切り替える判断力がプロの現場監督です。'
    },
    {
      id: 'ev_landing_full',
      title: '土場のはい積みスペースが逼迫！',
      icon: '🚜',
      tag: '工程バランス',
      condition: function () { return true; },
      situation: '集材された丸太が土場に溜まり、荷降ろしや仕分けの旋回スペースが狭くなってきました。',
      choices: [
        {
          id: 'sort_clear',
          label: '直送トラック手配とはい積み整理で土場を開放',
          meta: '追加 +1.2人・時 / 集材・造材 +10% / 安全 +0.4',
          extraPersonHours: 1.2,
          safetyDelta: 0.4,
          speedBuff: { hauling: 1.10, processing: 1.10 },
          priceBuff: 1.0,
          resultText: '土場の動線がスッキリ整い、集材機と造材機が干渉せずにフル稼働できるようになりました。'
        },
        {
          id: 'pile_higher',
          label: '整理せず既存の山に高く積み上げる',
          meta: '造材 -10% / 安全 -1.5',
          extraPersonHours: 0,
          safetyDelta: -1.5,
          speedBuff: { processing: 0.90, hauling: 0.93 },
          priceBuff: 1.0,
          resultText: 'はい崩れリスクが高まったうえ、仕分けのたびに取り出し手間が増えて効率が落ちました。'
        }
      ],
      learningNote: '土場のボトルネックは全工程の生産性を引き下げます。各工程の「処理速度を揃えること」と「在庫を滞留させない段取り」が重要です。'
    },
    {
      id: 'ev_slip',
      title: '林内の転石・軟弱部で車両スリップの兆候',
      icon: '🪨',
      tag: '機械安全',
      condition: function (stage, state) {
        return state.plan.felling !== 'chainsaw' || state.plan.hauling === 'forwarder' || state.plan.hauling === 'skidder';
      },
      situation: '作業道脇の肩が少し崩れかけ、重機が通った際にクローラがわずかに横滑りしました。',
      choices: [
        {
          id: 'reinforce_shoulder',
          label: '丸太や枝条（しじょう）を敷設して路肩を補強',
          meta: '追加 +1.5人・時 / 集材・木寄せ安定 +6% / 安全 +0.9',
          extraPersonHours: 1.5,
          safetyDelta: 0.9,
          speedBuff: { hauling: 1.06, yarding: 1.04 },
          priceBuff: 1.0,
          resultText: '枝条敷設（マット敷き）で地盤が安定し、転倒事故リスクを抑えてスムーズに通過できました。'
        },
        {
          id: 'pass_careful',
          label: '補強はせず徐行だけでやり過ごす',
          meta: '集材速度 -11% / 安全 -1.6',
          extraPersonHours: 0,
          safetyDelta: -1.6,
          speedBuff: { hauling: 0.89 },
          priceBuff: 1.0,
          resultText: '毎回ヒヤヒヤしながら極端な徐行を強いられ、運搬サイクルタイムが伸びてしまいました。'
        }
      ],
      learningNote: '伐採した枝葉（枝条）を作業道に敷くことは、路面の踏み固めと泥濘防止・環境保全を同時に叶える日本の伝統的かつ合理的な技術です。'
    },
    {
      id: 'ev_heat',
      title: '気温が上昇し熱中症の懸念が高まった',
      icon: '☀️',
      tag: '健康・安全',
      condition: function () { return true; },
      situation: '防護ズボンやヘルメットを着用する林業作業は体温がこもりやすく、午後にかけて作業員の疲労の色が濃くなってきました。',
      choices: [
        {
          id: 'hydration_break',
          label: 'こまめな給水・木陰休憩とローテーションを導入',
          meta: '追加 +0.8人・時 / 全工程の集中力 +6% / 安全 +0.8',
          extraPersonHours: 0.8,
          safetyDelta: 0.8,
          speedBuff: { felling: 1.06, yarding: 1.05, hauling: 1.04, processing: 1.06 },
          priceBuff: 1.0,
          resultText: '頭が冴えてミスが激減し、休憩時間を差し引いてもトータルの作業効率が向上しました！'
        },
        {
          id: 'push_through',
          label: '休憩を削って一気に終わらせる',
          meta: '全工程速度 -9% / 安全 -1.8',
          extraPersonHours: 0,
          safetyDelta: -1.8,
          speedBuff: { felling: 0.91, yarding: 0.92, processing: 0.91 },
          priceBuff: 1.0,
          resultText: '熱疲労で判断力が落ち、手戻りや軽微な接触ヒヤリが多発してペースが落ちてしまいました。'
        }
      ],
      learningNote: '計画的な休憩は「時間ロス」ではなく、高負荷な現場で高い労働生産性と無災害を両立させるための投資です。'
    }
  ];

  var ENCYCLOPEDIA = {
    processes: [
      {
        step: 1,
        name: '作業道開設（路網整備）',
        point: 'すべての車両系システムの土台',
        detail: '幅2.5〜3.5m程度の丈夫な簡易道路を林内に入れます。木寄せ距離を大きく短縮し車両系高性能機械の進入を可能にしますが、急傾斜や小規模現場では開設費と準備時間が重荷になるため判断が重要です。'
      },
      {
        step: 2,
        name: '伐倒（ばっとう）',
        point: 'チェーンソーかハーベスタか',
        detail: '立木を切り倒す工程。チェーンソーは急傾斜・大径木にも強い万能手段。ハーベスタは伐倒と同時に枝払い・玉切りまでこなす（CTL短幹方式）ため、後工程が劇的に楽になります。'
      },
      {
        step: 3,
        name: '木寄せ（きよせ）',
        point: '林内から作業道・架線下への移動',
        detail: '切り倒した木を重機が届く位置や架線直下まで引き寄せる工程。地形傾斜と搬出距離が効率に直結し、急斜面（おおむね28°超）では車両系ではなく架線系（スイングヤーダ／タワーヤーダ）が主力になります。'
      },
      {
        step: 4,
        name: '集材・搬出（しゅうざい・はんしゅつ）',
        point: '土場まで運ぶ主力輸送',
        detail: '道端や集材線に集まった木をトラック積込場（土場）まで運びます。短幹材を荷台に積むフォワーダ、全木を牽引するスキッダ、架線でそのまま運ぶ架線直取りなど、上流の伐倒・木寄せと揃えるのが鉄則です。'
      },
      {
        step: 5,
        name: '造材・仕分け（ぞうざい・しわけ）',
        point: '売上（単価）を決める仕上げ',
        detail: '用途・品質（A材建築用・B材集成材・C材合板・バイオマス材）に合わせて測尺・玉切りし、仕分けてはい積みします。全木搬出にはプロセッサ、ハーベスタ先行造材済みなら土場グラップル仕分け専任が最適です。'
      }
    ],
    systems: [
      {
        name: '車両系 CTL（短幹）一貫システム',
        fit: '傾斜 0〜24° / 作業道あり / 中〜大規模',
        combo: '作業道 ＋ ハーベスタ ＋ ウインチグラップル ＋ フォワーダ ＋ 土場仕分け専任',
        merit: '枝を林内に残せるため栄養循環と路面保護に優れ、フォワーダの積載効率と土場省力化で国内最高クラスの労働生産性を実現。',
        caution: '急傾斜では転倒リスクが高く、ハーベスタ・フォワーダの回送費が高いため小規模現場では赤字になりやすい。'
      },
      {
        name: '車両系 全木（フェラーバンチャ）システム',
        fit: '傾斜 0〜22° / 大規模皆伐 / 大径木',
        combo: '高密度作業道 ＋ フェラーバンチャ ＋ ウインチグラップル ＋ スキッダ ＋ プロセッサ',
        merit: '伐倒〜集積の速度が圧倒的で、大径木や皆伐のまとまった材積を一気に土場へ出してプロセッサで連続造材可能。',
        caution: '牽引時に泥が付きやすく、ハーベスタ系と同じく小規模・急傾斜では不適。'
      },
      {
        name: '架線系 タワーヤーダ／スイングヤーダ',
        fit: '傾斜 25°以上 / 長距離・山岳地形',
        combo: '作業道なし ＋ チェーンソー ＋ タワー/スイングヤーダ ＋ 架線直取り ＋ プロセッサ',
        merit: '急斜面でも車両を林内に入れず安全に搬出でき、土砂流出や林地損傷を抑えられる。長距離では圧倒的な生産性。',
        caution: '架線架設・撤去の段取り時間が長いため、材積の少ない小現場では準備時間だけで生産性が大幅に低下する。'
      },
      {
        name: '小規模・低コスト編成',
        fit: '総材積 100m³未満 / 点在間伐',
        combo: '既設道のみ ＋ チェーンソー ＋ 携帯ウインチ/グラップル ＋ 林内作業車 ＋ CS造材',
        merit: '機械回送固定費と段取り時間が最小限で済むため、小規模な現場でも確実に黒字経営を維持しやすい。',
        caution: '大規模現場で使うと延べ作業時間と人件費が膨らみ、機械化班に大きく引き離される。'
      }
    ],
    metrics: [
      {
        title: '労働生産性（m³/人・時 および m³/人・日）',
        formula: '労働生産性 = 完了材積（m³） ÷ 延べ投入人時（人・時）',
        desc: '1人が1時間（または標準7時間＝1日）あたり何立方メートルの木材を生産できたかを表す最重要指標。日本の林業統計では「m³/人・日」がよく使われ、従来型は2〜4、高性能林業機械システムでは7〜15以上が目標水準です。'
      },
      {
        title: '手待ち時間（ボトルネック損失）',
        formula: '手待ちロス = 前工程の供給不足で遊んでしまった人員 × 時間',
        desc: 'たとえば伐倒が超高速でも木寄せが1台だけだと、その下流の集材・造材は「丸太待ち」で手待ち時間が増え、人件費だけ消費して生産性が急落します。工程間の処理能力（m³/時）を揃えることが勝敗の鍵です。'
      },
      {
        title: '総合スコア（100点満点）',
        formula: '総合 = 生産性（60点） ＋ 採算性・利益率（30点） ＋ 安全性（10点）',
        desc: '速くても赤字や事故では持続可能な林業になりません。労働生産性を主軸（60%）に、木材売上から人件費・機械損料・回送費を引いた利益率（30%）、無災害安全評価（10%）を合算して優勝班を決めます。'
      }
    ]
  };

  function getMachine(procKey, id) {
    var list = MACHINES[procKey] || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return list[0] || null;
  }

  function getBuckingPolicy(id) {
    for (var i = 0; i < BUCKING_POLICIES.length; i++) {
      if (BUCKING_POLICIES[i].id === id) return BUCKING_POLICIES[i];
    }
    return BUCKING_POLICIES[1];
  }

  function getWorkPace(id) {
    for (var i = 0; i < WORK_PACES.length; i++) {
      if (WORK_PACES[i].id === id) return WORK_PACES[i];
    }
    return WORK_PACES[0];
  }

  function getStageById(id) {
    for (var i = 0; i < STAGES.length; i++) {
      if (STAGES[i].id === id) return STAGES[i];
    }
    return STAGES[0];
  }

  app.DATA = {
    CONSTANTS: CONSTANTS,
    PROCESS_KEYS: PROCESS_KEYS,
    PROCESS_META: PROCESS_META,
    MACHINES: MACHINES,
    BUCKING_POLICIES: BUCKING_POLICIES,
    WORK_PACES: WORK_PACES,
    PRESETS: PRESETS,
    STAGES: STAGES,
    EVENTS: EVENTS,
    ENCYCLOPEDIA: ENCYCLOPEDIA,
    getMachine: getMachine,
    getBuckingPolicy: getBuckingPolicy,
    getWorkPace: getWorkPace,
    getStageById: getStageById
  };
})(typeof window !== 'undefined' ? window : globalThis);
