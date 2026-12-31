(function (global) {
  'use strict';

  var app = (global.ForestryApp = global.ForestryApp || {});
  var DATA = app.DATA;
  var C = DATA.CONSTANTS;
  var PKEYS = DATA.PROCESS_KEYS;

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  function cloneCrew(crew) {
    return {
      felling: Math.max(0, Math.floor(crew.felling || 0)),
      yarding: Math.max(0, Math.floor(crew.yarding || 0)),
      hauling: Math.max(0, Math.floor(crew.hauling || 0)),
      processing: Math.max(0, Math.floor(crew.processing || 0))
    };
  }

  function sumCrew(crew) {
    return (crew.felling || 0) + (crew.yarding || 0) + (crew.hauling || 0) + (crew.processing || 0);
  }

  function crewFactor(n) {
    if (n <= 0) return 0;
    if (n === 1) return 1.0;
    if (n === 2) return 1.75;
    return 1.75 + 0.55 * (n - 2);
  }

  function getEffectiveRoadLevel(stage, plan) {
    var roadOpt = DATA.getMachine('road', plan.road);
    return Math.max(stage.initialRoadLevel || 0, roadOpt.roadLevel);
  }

  function getEffectiveDistanceM(stage, plan) {
    var roadOpt = DATA.getMachine('road', plan.road);
    var baseDist = stage.distanceM;
    var mult = roadOpt.distMultiplier;
    if (stage.initialRoadLevel >= 1 && roadOpt.roadLevel === 0) {
      mult = 0.85;
    }
    return Math.max(25, baseDist * mult);
  }

  function slopeMultiplier(machine, slopeDeg) {
    if (slopeDeg <= machine.idealSlopeMax) return 1.0;
    if (slopeDeg <= machine.hardSlopeMax) {
      var span = Math.max(1, machine.hardSlopeMax - machine.idealSlopeMax);
      var ratio = (slopeDeg - machine.idealSlopeMax) / span;
      return 1.0 - ratio * 0.45;
    }
    var over = slopeDeg - machine.hardSlopeMax;
    return Math.max(0.18, 0.55 - over * 0.05);
  }

  function distMultiplier(machine, effectiveDistM) {
    if (!machine.sweetDistM) return 1.0;
    if (effectiveDistM <= machine.sweetDistM) {
      var bonus = 1 + (machine.sweetDistM - effectiveDistM) / (machine.sweetDistM * 5.0);
      return clamp(bonus, 1.0, 1.18);
    }
    var excess = (effectiveDistM - machine.sweetDistM) / machine.sweetDistM;
    return Math.max(0.32, 1.0 / (1.0 + excess * 0.85));
  }

  function treeMultiplier(avgTreeM3, procKey, machine) {
    var ratio = avgTreeM3 / 0.50;
    if (procKey === 'felling') {
      return clamp(0.76 + ratio * 0.32, 0.72, 1.48);
    }
    if (procKey === 'processing') {
      if (machine.id === 'landing_sort') return clamp(0.88 + ratio * 0.16, 0.85, 1.25);
      return clamp(0.78 + ratio * 0.28, 0.75, 1.40);
    }
    return clamp(0.84 + ratio * 0.20, 0.80, 1.32);
  }

  function computeHarvestTypeMult(stage, procKey, machine) {
    if (stage.harvestType === '皆伐') {
      if (procKey === 'felling' && machine.id === 'feller_buncher') return 1.18;
      if (procKey === 'felling' && machine.id === 'harvester') return 1.12;
      if (procKey === 'yarding') return 1.10;
      return 1.06;
    }
    return 1.0;
  }

  function computeSetupPlan(stage, plan) {
    var roadOpt = DATA.getMachine('road', plan.road);
    var felling = DATA.getMachine('felling', plan.felling);
    var yarding = DATA.getMachine('yarding', plan.yarding);
    var hauling = DATA.getMachine('hauling', plan.hauling);
    var processing = DATA.getMachine('processing', plan.processing);

    var roadSlopePenalty = stage.slopeDeg > roadOpt.safeSlopeMax ? 2.4 : 1.0;
    var existingDiscount = stage.initialRoadLevel >= roadOpt.roadLevel && roadOpt.roadLevel > 0 ? 0.45 : 1.0;
    var roadHours = (stage.distanceM / 100) * roadOpt.baseHoursPer100m * roadSlopePenalty * existingDiscount;
    var roadMaterialCost = (stage.distanceM / 100) * roadOpt.materialCostPer100m * existingDiscount;

    // 簡易・高密度作業道が未整備なら最低1.5h見直し
    var machineSetupHours =
      (felling.setupHours || 0) +
      (yarding.setupHours || 0) +
      (hauling.setupHours || 0) +
      (processing.setupHours || 0);

    var totalSetupHours = roadHours + machineSetupHours;
    var totalCrew = sumCrew(plan.crew);
    var roadCrew = roadHours > 0 ? Math.min(3, Math.max(2, Math.floor(totalCrew / 2))) : 0;
    var cableCrew = yarding.isCable ? Math.min(3, Math.max(2, totalCrew)) : Math.min(2, Math.max(1, totalCrew));

    var setupPersonHours =
      roadHours * roadCrew +
      (yarding.setupHours || 0) * cableCrew +
      ((felling.setupHours || 0) + (hauling.setupHours || 0) + (processing.setupHours || 0)) * 2.0;

    var mobilizationCost =
      (roadHours > 0 || roadOpt.roadLevel > stage.initialRoadLevel ? roadOpt.mobilizationCost : 0) +
      (felling.mobilizationCost || 0) +
      (yarding.mobilizationCost || 0) +
      (hauling.mobilizationCost || 0) +
      (processing.mobilizationCost || 0);

    // 既に道路レベルを満たしている場合でもroadOpt選択時の補修固定費を少し考慮
    if (roadOpt.roadLevel > 0 && stage.initialRoadLevel >= roadOpt.roadLevel) {
      mobilizationCost += roadOpt.mobilizationCost * 0.4;
    }

    var roadOperatingCost = roadHours * roadOpt.hourlyCost;

    return {
      roadHours: roadHours,
      machineSetupHours: machineSetupHours,
      totalSetupHours: totalSetupHours,
      setupPersonHours: setupPersonHours,
      mobilizationCost: Math.round(mobilizationCost),
      roadMaterialCost: Math.round(roadMaterialCost),
      roadOperatingCost: Math.round(roadOperatingCost)
    };
  }

  function computeSingleUnitCapacity(stage, plan, procKey, crewCount, speedMult) {
    if (crewCount <= 0) return 0;
    var machine = DATA.getMachine(procKey, plan[procKey]);
    var felling = DATA.getMachine('felling', plan.felling);
    var yarding = DATA.getMachine('yarding', plan.yarding);
    var bucking = DATA.getBuckingPolicy(plan.bucking);
    var pace = DATA.getWorkPace(plan.pace);
    var effRoad = getEffectiveRoadLevel(stage, plan);
    var effDist = getEffectiveDistanceM(stage, plan);

    var rate = machine.baseRate;
    var fSlope = slopeMultiplier(machine, stage.slopeDeg);
    var fDist = distMultiplier(machine, effDist);
    var fTree = treeMultiplier(stage.avgTreeM3, procKey, machine);
    var fHarvest = computeHarvestTypeMult(stage, procKey, machine);

    var fRoad = 1.0;
    if (machine.requiresRoadLevel > effRoad) {
      fRoad = 0.42;
    } else if (procKey === 'hauling' && plan.road === 'road_network' && !machine.requiresCableYarding) {
      fRoad = 1.18;
    }

    var fSynergy = 1.0;
    if (procKey === 'yarding') {
      if (felling.outputForm === 'bunched_whole') fSynergy *= 1.25;
      if (felling.outputForm === 'ctl' && !machine.isCable) fSynergy *= 1.10;
    } else if (procKey === 'hauling') {
      if (machine.id === 'cable_direct') {
        if (!yarding.isCable) return 0.1;
        fSynergy *= yarding.id === 'tower_yarder' ? 1.14 : 0.96;
      } else if (machine.id === 'forwarder') {
        fSynergy *= felling.outputForm === 'ctl' ? 1.25 : 0.72;
      } else if (machine.id === 'skidder') {
        fSynergy *= felling.outputForm === 'ctl' ? 0.90 : 1.15;
      }
    } else if (procKey === 'processing') {
      if (machine.id === 'landing_sort') {
        fSynergy *= felling.outputForm === 'ctl' ? 1.05 : 0.15; // 未造材全木は極端低下
      } else if (machine.id === 'chainsaw_grapple') {
        fSynergy *= felling.outputForm === 'ctl' ? 2.15 : 1.0;
      } else if (machine.id === 'processor') {
        fSynergy *= felling.outputForm === 'ctl' ? 1.35 : 1.05;
      }
      fSynergy *= bucking.speedMult;
    }

    var extraMult = typeof speedMult === 'number' ? speedMult : 1.0;
    var val =
      rate *
      fSlope *
      fDist *
      fTree *
      fHarvest *
      fRoad *
      fSynergy *
      crewFactor(crewCount) *
      pace.efficiencyMult *
      extraMult;

    return Number.isFinite(val) ? Math.max(0.05, val) : 0.05;
  }

  function analyzePlan(stage, plan) {
    var setup = computeSetupPlan(stage, plan);
    var roadOpt = DATA.getMachine('road', plan.road);
    var felling = DATA.getMachine('felling', plan.felling);
    var yarding = DATA.getMachine('yarding', plan.yarding);
    var hauling = DATA.getMachine('hauling', plan.hauling);
    var processing = DATA.getMachine('processing', plan.processing);
    var pace = DATA.getWorkPace(plan.pace);
    var effRoad = getEffectiveRoadLevel(stage, plan);
    var effDist = getEffectiveDistanceM(stage, plan);

    var capacities = {};
    var minCap = Infinity;
    var maxCap = 0;
    var bottleneckKey = 'felling';

    PKEYS.forEach(function (k) {
      var cap = computeSingleUnitCapacity(stage, plan, k, plan.crew[k] || 0, 1.0);
      capacities[k] = round2(cap);
      if (cap > 0 && cap < minCap) {
        minCap = cap;
        bottleneckKey = k;
      }
      if (cap > maxCap) maxCap = cap;
    });

    var warnings = [];
    var tips = [];

    // 傾斜適合チェック
    if (stage.slopeDeg > roadOpt.safeSlopeMax) {
      warnings.push('傾斜' + stage.slopeDeg + '°では「' + roadOpt.shortName + '」の開設が極めて難航し、時間とコストが大きく膨らみます。');
    }
    PKEYS.forEach(function (k) {
      var m = DATA.getMachine(k, plan[k]);
      if (stage.slopeDeg > m.hardSlopeMax) {
        warnings.push('傾斜' + stage.slopeDeg + '°は「' + m.shortName + '」の限界傾斜（' + m.hardSlopeMax + '°）を超えています！効率低下・安全リスク大。');
      } else if (stage.slopeDeg > m.idealSlopeMax) {
        tips.push('「' + m.shortName + '」の適正傾斜（' + m.idealSlopeMax + '°以下）を少し超えているため速度が低下します。');
      }
    });

    // 作業道不足チェック
    PKEYS.forEach(function (k) {
      var m = DATA.getMachine(k, plan[k]);
      if (m.requiresRoadLevel > effRoad) {
        warnings.push('「' + m.shortName + '」は作業道が必要です。工程1で作業道開設を選ぶか、架線系・人力系に変更してください。');
      }
    });

    // 工程連携チェック
    if (hauling.id === 'cable_direct' && !yarding.isCable) {
      warnings.push('「架線直取り」は工程3でスイングヤーダ／タワーヤーダを選んだ時のみ使えます。');
    }
    if (hauling.id === 'forwarder' && felling.outputForm !== 'ctl') {
      warnings.push('フォワーダは短幹材（ハーベスタCTL）向けです。全木だと積みづらく集材速度が約28%低下します。');
    }
    if (processing.id === 'landing_sort' && felling.outputForm !== 'ctl') {
      warnings.push('未造材の全木を「土場仕分け専任」に送ると、手作業玉切りが発生し造材能力が激減します！プロセッサまたはCS造材を選んでください。');
    }
    if (processing.id === 'processor' && felling.outputForm === 'ctl') {
      tips.push('ハーベスタとプロセッサは玉切り機能が重複する二重投資です。「土場仕分け専任」にするとコストを大幅に節約できます。');
    }
    if (felling.outputForm === 'bunched_whole' && hauling.id === 'skidder' && processing.id === 'processor') {
      tips.push('フェラーバンチャ＋スキッダ＋プロセッサの強力な全木高速システムが成立しています！');
    }
    if (felling.outputForm === 'ctl' && hauling.id === 'forwarder' && processing.id === 'landing_sort') {
      tips.push('理想的な車両系CTL（短幹）一貫システムが成立しています！');
    }
    if (yarding.isCable && hauling.id === 'cable_direct' && processing.id === 'processor') {
      tips.push('架線系×土場プロセッサの黄金コンビが成立しています！');
    }

    // 小規模・段取りコスト警告
    var fixedTotal = setup.mobilizationCost + setup.roadMaterialCost;
    var estRevenue = stage.volumeM3 * stage.basePricePerM3 * DATA.getBuckingPolicy(plan.bucking).priceMult;
    if (fixedTotal / estRevenue > 0.25) {
      warnings.push('回送・作業道資材費だけで想定売上の' + Math.round((fixedTotal / estRevenue) * 100) + '%を占めています！材積に対して機械投資が過大です。');
    }
    if (setup.totalSetupHours > 6 && stage.volumeM3 <= 120) {
      warnings.push('段取り・開設時間（' + round1(setup.totalSetupHours) + 'h）が現場規模に対して重すぎ、生産性を大きく押し下げます。');
    }

    // 工程能力アンバランスチェック
    var crewTotal = sumCrew(plan.crew);
    if (crewTotal < stage.totalCrew) {
      warnings.push('未配置の作業員が ' + (stage.totalCrew - crewTotal) + '名 います。全員を配置してください。');
    }
    if (minCap > 0 && maxCap / minCap > 2.2) {
      warnings.push('「' + DATA.PROCESS_META[bottleneckKey].shortName + '」の処理能力（' + round1(minCap) + ' m³/h）がボトルネックになっています。他工程で手待ちロスが発生します。');
    }

    if (pace.hazardRisk > 0.15) {
      warnings.push('残業強行ペース（9時間/日）は疲労による効率-15%と事故リスク増大を招きます。');
    }

    // 簡易予測（事前目安用）
    var estProdRate = minCap > 0 && minCap < Infinity ? minCap : 1;
    var estProdHours = stage.volumeM3 / estProdRate;
    var estTotalPH = setup.setupPersonHours + estProdHours * stage.totalCrew;
    var estProd = stage.volumeM3 / Math.max(1, estTotalPH);

    return {
      setup: setup,
      effectiveRoadLevel: effRoad,
      effectiveDistanceM: Math.round(effDist),
      capacities: capacities,
      bottleneckKey: bottleneckKey,
      warnings: warnings,
      tips: tips,
      estimatedProductivity: round2(estProd),
      estimatedDays: round1((setup.totalSetupHours + estProdHours) / pace.hoursPerDay),
      estimatedFixedCost: fixedTotal + setup.roadOperatingCost
    };
  }

  function createSimState(stage, plan, options) {
    options = options || {};
    var setup = computeSetupPlan(stage, plan);
    var pace = DATA.getWorkPace(plan.pace);
    var crew = cloneCrew(plan.crew);

    var safetyStart = 10.0;
    if (pace.id === 'over9') safetyStart -= 1.2;
    else if (pace.id === 'focus8') safetyStart -= 0.3;

    // 傾斜限界を超えた車両使用は安全減点リスク
    PKEYS.forEach(function (k) {
      var m = DATA.getMachine(k, plan[k]);
      if (stage.slopeDeg > m.hardSlopeMax) safetyStart -= 1.2;
    });
    safetyStart = clamp(safetyStart, 2.0, 10.0);

    return {
      id: options.id || 'player',
      name: options.name || 'あなた（プレイヤー班）',
      isPlayer: !!options.isPlayer,
      stage: stage,
      plan: {
        road: plan.road,
        felling: plan.felling,
        yarding: plan.yarding,
        hauling: plan.hauling,
        processing: plan.processing,
        bucking: plan.bucking || 'standard',
        pace: plan.pace || 'safe7',
        crew: crew
      },
      crew: cloneCrew(crew),
      setup: setup,
      setupRemaining: setup.totalSetupHours,
      setupPersonHoursRate: setup.totalSetupHours > 0 ? setup.setupPersonHours / setup.totalSetupHours : 0,
      phase: setup.totalSetupHours > 0.01 ? 'setup' : 'production',
      elapsedHours: 0,
      finished: false,
      buffers: {
        standing: stage.volumeM3,
        felled: 0,
        bunched: 0,
        landed: 0,
        completed: 0
      },
      stageCompleted: {
        felling: false,
        yarding: false,
        hauling: false,
        processing: false
      },
      modifiers: {
        speedMult: { felling: 1.0, yarding: 1.0, hauling: 1.0, processing: 1.0 },
        priceMult: 1.0
      },
      safetyPoints: safetyStart,
      eventsTriggered: [],
      stats: {
        setupPersonHours: 0,
        extraEventPersonHours: 0,
        activePersonHours: { felling: 0, yarding: 0, hauling: 0, processing: 0 },
        idlePersonHours: { felling: 0, yarding: 0, hauling: 0, processing: 0 },
        machineActiveHours: { felling: 0, yarding: 0, hauling: 0, processing: 0 },
        totalMoved: { felling: 0, yarding: 0, hauling: 0, processing: 0 },
        lastUtil: { felling: 1, yarding: 1, hauling: 1, processing: 1 },
        lastCap: { felling: 0, yarding: 0, hauling: 0, processing: 0 },
        lastMoved: { felling: 0, yarding: 0, hauling: 0, processing: 0 }
      },
      reallocateCompleted: !!options.reallocateCompleted,
      autoShiftLogCount: 0,
      result: null
    };
  }

  function autoReallocateCrew(state) {
    var total = state.stage.totalCrew;
    var activeKeys = PKEYS.filter(function (k) {
      return !state.stageCompleted[k];
    });
    if (activeKeys.length === 0) return false;

    var freed = 0;
    PKEYS.forEach(function (k) {
      if (state.stageCompleted[k] && state.crew[k] > 0) {
        freed += state.crew[k];
        state.crew[k] = 0;
      }
    });

    // もし既に完了工程から解放できる人がいないなら、最も上流・下流で余力過大な工程から応援を回すかそのまま
    var changed = freed > 0;
    while (freed > 0) {
      // 最も処理能力が低く、かつ入力在庫がある（or最上流）工程に配置
      var target = activeKeys[0];
      var lowestScore = Infinity;
      activeKeys.forEach(function (k) {
        var cap = computeSingleUnitCapacity(state.stage, state.plan, k, state.crew[k], state.modifiers.speedMult[k]);
        var hasWorkBoost = 1;
        if (k === 'yarding' && state.buffers.felled > 2) hasWorkBoost = 0.7;
        if (k === 'hauling' && state.buffers.bunched > 2) hasWorkBoost = 0.7;
        if (k === 'processing' && state.buffers.landed > 2) hasWorkBoost = 0.65;
        var metric = (state.crew[k] === 0 ? -100 : cap) * hasWorkBoost;
        if (metric < lowestScore) {
          lowestScore = metric;
          target = k;
        }
      });
      state.crew[target] += 1;
      freed -= 1;
    }

    // 念のため合計人数を維持
    var cur = sumCrew(state.crew);
    while (cur < total) {
      state.crew[activeKeys[0]] += 1;
      cur += 1;
      changed = true;
    }

    if (changed) state.autoShiftLogCount += 1;
    return changed;
  }

  function stepSimulation(state, dtHours) {
    if (state.finished) return;
    var dt = dtHours || C.TICK_HOURS;

    if (state.elapsedHours >= C.MAX_SIM_HOURS) {
      state.buffers.completed = state.stage.volumeM3;
      state.finished = true;
      state.result = finalizeMetrics(state);
      return;
    }

    // 段取り・作業道開設フェーズ
    if (state.setupRemaining > 0.0001) {
      state.phase = 'setup';
      var work = Math.min(state.setupRemaining, dt);
      state.setupRemaining -= work;
      state.elapsedHours += work;
      state.stats.setupPersonHours += state.setupPersonHoursRate * work;
      if (state.setupRemaining <= 0.0001) {
        state.setupRemaining = 0;
        state.phase = 'production';
      }
      return;
    }

    state.phase = 'production';

    if (state.reallocateCompleted) {
      autoReallocateCrew(state);
    }

    // 工程順に計算（同ティック内の流れも35%程度反映し自然な起動ラグとパイプラインを表現）
    var inflowMap = { felling: 0, yarding: 0, hauling: 0, processing: 0 };
    var bufferKeysIn = { felling: 'standing', yarding: 'felled', hauling: 'bunched', processing: 'landed' };
    var bufferKeysOut = { felling: 'felled', yarding: 'bunched', hauling: 'landed', processing: 'completed' };

    for (var i = 0; i < PKEYS.length; i++) {
      var k = PKEYS[i];
      var inBuf = bufferKeysIn[k];
      var outBuf = bufferKeysOut[k];
      var workers = state.crew[k];
      var capPerHour = computeSingleUnitCapacity(state.stage, state.plan, k, workers, state.modifiers.speedMult[k]);
      var maxMove = capPerHour * dt;

      var avail = state.buffers[inBuf];
      if (i > 0) {
        // 既にバッファへ流し込んだ分のうち、ティック内流動をそのまま使える前提で処理
        avail = state.buffers[inBuf];
      }

      var moved = Math.min(maxMove, avail);
      if (moved < 0) moved = 0;

      // 起動直後（まだ上流在庫が一度も到達していない）か、完了工程かを区別しつつ手待ち計測
      var util = maxMove > 0 ? moved / maxMove : 0;
      if (workers > 0) {
        state.stats.activePersonHours[k] += workers * dt * util;
        state.stats.idlePersonHours[k] += workers * dt * (1 - util);
        if (moved > 0.001) {
          state.stats.machineActiveHours[k] += dt * Math.max(0.25, util);
        }
      }

      state.buffers[inBuf] = Math.max(0, state.buffers[inBuf] - moved);
      state.buffers[outBuf] += moved;
      state.stats.totalMoved[k] += moved;
      state.stats.lastUtil[k] = util;
      state.stats.lastCap[k] = capPerHour;
      state.stats.lastMoved[k] = moved;
      inflowMap[k] = moved;
    }

    // 工程完了判定
    var eps = 0.05;
    state.stageCompleted.felling = state.buffers.standing <= eps;
    state.stageCompleted.yarding = state.stageCompleted.felling && state.buffers.felled <= eps;
    state.stageCompleted.hauling = state.stageCompleted.yarding && state.buffers.bunched <= eps;
    state.stageCompleted.processing = state.stageCompleted.hauling && state.buffers.landed <= eps;

    state.elapsedHours += dt;

    if (state.buffers.completed >= state.stage.volumeM3 - eps || state.stageCompleted.processing) {
      state.buffers.completed = state.stage.volumeM3;
      state.buffers.standing = 0;
      state.buffers.felled = 0;
      state.buffers.bunched = 0;
      state.buffers.landed = 0;
      state.stageCompleted.felling = true;
      state.stageCompleted.yarding = true;
      state.stageCompleted.hauling = true;
      state.stageCompleted.processing = true;
      state.finished = true;
      state.result = finalizeMetrics(state);
    }
  }

  function applyEventChoice(state, eventId, choice) {
    state.eventsTriggered.push(eventId);
    if (choice.extraPersonHours) {
      state.stats.extraEventPersonHours += choice.extraPersonHours;
      var activeCount = Math.max(1, sumCrew(state.crew));
      state.elapsedHours += choice.extraPersonHours / activeCount;
    }
    if (typeof choice.safetyDelta === 'number') {
      state.safetyPoints = clamp(state.safetyPoints + choice.safetyDelta, 0, 10);
    }
    if (choice.speedBuff) {
      PKEYS.forEach(function (k) {
        if (typeof choice.speedBuff[k] === 'number') {
          state.modifiers.speedMult[k] = clamp(state.modifiers.speedMult[k] * choice.speedBuff[k], 0.5, 1.6);
        }
      });
    }
    if (typeof choice.priceBuff === 'number') {
      state.modifiers.priceMult = clamp(state.modifiers.priceMult * choice.priceBuff, 0.7, 1.4);
    }
  }

  function computeLiveMetrics(state) {
    var totalActive = 0;
    var totalIdle = 0;
    PKEYS.forEach(function (k) {
      totalActive += state.stats.activePersonHours[k];
      totalIdle += state.stats.idlePersonHours[k];
    });
    var totalPH = Math.max(
      0.01,
      state.stats.setupPersonHours + state.stats.extraEventPersonHours + totalActive + totalIdle
    );
    var completed = state.buffers.completed;
    var prodH = completed / totalPH;
    var prodD = prodH * C.HOURS_PER_STD_DAY;

    var pace = DATA.getWorkPace(state.plan.pace);
    var bucking = DATA.getBuckingPolicy(state.plan.bucking);
    var days = Math.max(1, Math.ceil(state.elapsedHours / pace.hoursPerDay));
    var machineOp = state.setup.roadOperatingCost;
    PKEYS.forEach(function (k) {
      var m = DATA.getMachine(k, state.plan[k]);
      machineOp += state.stats.machineActiveHours[k] * m.hourlyCost;
    });
    var fixedCost = state.setup.mobilizationCost + state.setup.roadMaterialCost + days * C.DAILY_SITE_OVERHEAD;
    var laborCost = totalPH * C.LABOR_HOURLY_COST;
    var revenue = completed * state.stage.basePricePerM3 * bucking.priceMult * state.modifiers.priceMult;
    var estFullRevenue = state.stage.volumeM3 * state.stage.basePricePerM3 * bucking.priceMult * state.modifiers.priceMult;
    var netSoFar = revenue - (laborCost + machineOp + fixedCost);

    return {
      totalPersonHours: totalPH,
      totalActivePersonHours: totalActive,
      totalIdlePersonHours: totalIdle,
      setupPersonHours: state.stats.setupPersonHours,
      extraEventPersonHours: state.stats.extraEventPersonHours,
      productivityHourly: prodH,
      productivityDaily: prodD,
      days: Math.ceil(state.elapsedHours / pace.hoursPerDay),
      revenue: Math.round(revenue),
      estFullRevenue: Math.round(estFullRevenue),
      laborCost: Math.round(laborCost),
      machineOperatingCost: Math.round(machineOp),
      fixedCost: Math.round(fixedCost),
      totalCost: Math.round(laborCost + machineOp + fixedCost),
      netProfit: Math.round(netSoFar),
      safetyPoints: round1(state.safetyPoints)
    };
  }

  function finalizeMetrics(state) {
    var live = computeLiveMetrics(state);
    var profitMargin = live.revenue > 0 ? live.netProfit / live.revenue : -1;

    var prodScore = clamp(
      C.SCORE_WEIGHTS.productivity * (live.productivityHourly / state.stage.maxBenchmarkProd),
      0,
      C.SCORE_WEIGHTS.productivity
    );
    var profitScore;
    if (live.netProfit >= 0) {
      profitScore = clamp(
        C.SCORE_WEIGHTS.profitability * (profitMargin / state.stage.targetProfitMargin),
        0,
        C.SCORE_WEIGHTS.profitability
      );
    } else {
      profitScore = clamp(25 * profitMargin, -15, 0);
    }
    var safetyScore = clamp(state.safetyPoints, 0, C.SCORE_WEIGHTS.safety);
    var totalScore = clamp(round1(prodScore + profitScore + safetyScore), 0, 100);

    var grade = 'C';
    if (totalScore >= 90) grade = 'S';
    else if (totalScore >= 80) grade = 'A';
    else if (totalScore >= 68) grade = 'B';

    // ボトルネック工程（最も手待ちが起きた原因＝上流、または自身の実稼働比率）
    var worstIdleKey = 'felling';
    var maxIdle = -1;
    PKEYS.forEach(function (k) {
      if (state.stats.idlePersonHours[k] > maxIdle) {
        maxIdle = state.stats.idlePersonHours[k];
        worstIdleKey = k;
      }
    });

    var idleCauseKey = worstIdleKey;
    if (worstIdleKey === 'yarding') idleCauseKey = 'felling';
    else if (worstIdleKey === 'hauling') idleCauseKey = 'yarding';
    else if (worstIdleKey === 'processing') idleCauseKey = 'hauling';

    var summaryParts = [
      DATA.getMachine('road', state.plan.road).shortName,
      DATA.getMachine('felling', state.plan.felling).shortName,
      DATA.getMachine('yarding', state.plan.yarding).shortName,
      DATA.getMachine('hauling', state.plan.hauling).shortName,
      DATA.getMachine('processing', state.plan.processing).shortName
    ];

    return {
      id: state.id,
      name: state.name,
      isPlayer: state.isPlayer,
      systemSummary: summaryParts.join(' → '),
      elapsedHours: round1(state.elapsedHours),
      days: Math.max(1, Math.ceil(state.elapsedHours / DATA.getWorkPace(state.plan.pace).hoursPerDay)),
      totalPersonHours: round1(live.totalPersonHours),
      totalActivePersonHours: round1(live.totalActivePersonHours),
      totalIdlePersonHours: round1(live.totalIdlePersonHours),
      setupPersonHours: round1(live.setupPersonHours),
      extraEventPersonHours: round1(live.extraEventPersonHours),
      productivityHourly: round2(live.productivityHourly),
      productivityDaily: round1(live.productivityDaily),
      revenue: live.revenue,
      laborCost: live.laborCost,
      machineOperatingCost: live.machineOperatingCost,
      fixedCost: live.fixedCost,
      totalCost: live.totalCost,
      netProfit: live.netProfit,
      profitMargin: round1(profitMargin * 100),
      safetyPoints: round1(state.safetyPoints),
      scores: {
        productivity: round1(prodScore),
        profitability: round1(profitScore),
        safety: round1(safetyScore),
        total: totalScore
      },
      grade: grade,
      worstIdleKey: worstIdleKey,
      idleCauseKey: idleCauseKey,
      activeByProcess: {
        felling: round1(state.stats.activePersonHours.felling),
        yarding: round1(state.stats.activePersonHours.yarding),
        hauling: round1(state.stats.activePersonHours.hauling),
        processing: round1(state.stats.activePersonHours.processing)
      },
      idleByProcess: {
        felling: round1(state.stats.idlePersonHours.felling),
        yarding: round1(state.stats.idlePersonHours.yarding),
        hauling: round1(state.stats.idlePersonHours.hauling),
        processing: round1(state.stats.idlePersonHours.processing)
      },
      plan: state.plan
    };
  }

  function runHeadless(stage, plan, options) {
    var state = createSimState(stage, plan, options);
    var guard = 0;
    while (!state.finished && guard < 2000) {
      stepSimulation(state, C.TICK_HOURS);
      guard += 1;
    }
    if (!state.finished) {
      state.buffers.completed = stage.volumeM3;
      state.finished = true;
      state.result = finalizeMetrics(state);
    }
    return state;
  }

  function generateAdvice(stage, playerResult, rankedResults) {
    var items = [];
    var rank = rankedResults.findIndex(function (r) { return r.isPlayer; }) + 1;
    var plan = playerResult.plan;
    var analysis = analyzePlan(stage, plan);

    if (rank === 1) {
      items.push({
        type: 'good',
        title: '素晴らしい現場指揮！優勝おめでとうございます',
        body: '労働生産性 ' + playerResult.productivityHourly.toFixed(2) + ' m³/人・時（約 ' + playerResult.productivityDaily.toFixed(1) + ' m³/人・日）、純利益 ' + playerResult.netProfit.toLocaleString('ja-JP') + ' 円で堂々の1位を達成しました。'
      });
    } else {
      var winner = rankedResults[0];
      items.push({
        type: 'warn',
        title: '1位「' + winner.name + '」との差を分析しよう',
        body: 'あなたの総合スコアは ' + playerResult.scores.total.toFixed(1) + '点（' + rank + '位）。トップの ' + winner.name + '（' + winner.productivityHourly.toFixed(2) + ' m³/人・時 / スコア ' + winner.scores.total.toFixed(1) + '点）とは ' + round1(winner.scores.total - playerResult.scores.total).toFixed(1) + '点差でした。採用システム：' + winner.systemSummary
      });
    }

    // 手待ちボトルネック分析
    var idleRatio = playerResult.totalIdlePersonHours / Math.max(1, playerResult.totalPersonHours);
    if (idleRatio > 0.16) {
      items.push({
        type: 'warn',
        title: 'ボトルネックによる手待ち時間が多い（全体の ' + Math.round(idleRatio * 100) + '%）',
        body: '「' + DATA.PROCESS_META[playerResult.worstIdleKey].shortName + '」で手待ちが最大でした。上流の「' + DATA.PROCESS_META[playerResult.idleCauseKey].shortName + '」が詰まっていたか、工程完了後の応援シフトが遅れた可能性があります。人員配分を厚くするか、機械能力を揃えてみましょう。'
      });
    } else {
      items.push({
        type: 'good',
        title: '工程バランス良好！手待ちロスを低く抑えられました',
        body: '手待ち時間の比率は ' + Math.round(idleRatio * 100) + '% に収まっています。丸太の流れが止まらず効率的に作業できています。'
      });
    }

    // 計画相性警告の反映
    analysis.warnings.slice(0, 2).forEach(function (w) {
      items.push({
        type: 'warn',
        title: '機械選定・地形相性の見直しポイント',
        body: w
      });
    });

    // 採算性アドバイス
    if (playerResult.netProfit < 0) {
      items.push({
        type: 'warn',
        title: '収支が赤字になりました',
        body: '固定費（回送費＋作業道資材費）が ' + playerResult.fixedCost.toLocaleString('ja-JP') + ' 円かかっています。材積に対して過大な重機編成になっていないか確認し、高単価採材（A材長尺狙い）も検討しましょう。'
      });
    } else if (playerResult.profitMargin < stage.targetProfitMargin * 0.7) {
      items.push({
        type: 'info',
        title: 'さらに利益率を高めるヒント',
        body: '黒字は確保できていますが、採材方針を「高単価重視」に切り替えるか、段取り時間・二重投資（ハーベスタ×プロセッサなど）を見直すと採算スコア（30点満点）が伸びます。'
      });
    }

    // 安全性アドバイス
    if (playerResult.safetyPoints < 8.5) {
      items.push({
        type: 'warn',
        title: '安全対策の徹底でスコアアップ可能',
        body: '安全スコアが ' + playerResult.safetyPoints.toFixed(1) + ' / 10 点でした。残業強行（9h/日）を避け、現場イベントで安全手順（ウインチ処理・排水・目立て）を選ぶと、結果的に手戻りも防げて総合スコアが伸びます。'
      });
    }

    return items;
  }

  function makeBalancedCrew(stage, planNoCrew) {
    var total = stage.totalCrew;
    var basePlan = {
      road: planNoCrew.road,
      felling: planNoCrew.felling,
      yarding: planNoCrew.yarding,
      hauling: planNoCrew.hauling,
      processing: planNoCrew.processing,
      bucking: planNoCrew.bucking || 'standard',
      pace: planNoCrew.pace || 'safe7',
      crew: { felling: 1, yarding: 1, hauling: 1, processing: 1 }
    };
    var remaining = total - 4;
    while (remaining > 0) {
      var minKey = 'felling';
      var minCap = Infinity;
      PKEYS.forEach(function (k) {
        var cap = computeSingleUnitCapacity(stage, basePlan, k, basePlan.crew[k], 1.0);
        if (cap < minCap) {
          minCap = cap;
          minKey = k;
        }
      });
      basePlan.crew[minKey] += 1;
      remaining -= 1;
    }
    return basePlan.crew;
  }

  app.Engine = {
    clamp: clamp,
    round1: round1,
    round2: round2,
    sumCrew: sumCrew,
    cloneCrew: cloneCrew,
    getEffectiveRoadLevel: getEffectiveRoadLevel,
    getEffectiveDistanceM: getEffectiveDistanceM,
    computeSetupPlan: computeSetupPlan,
    computeSingleUnitCapacity: computeSingleUnitCapacity,
    analyzePlan: analyzePlan,
    createSimState: createSimState,
    autoReallocateCrew: autoReallocateCrew,
    stepSimulation: stepSimulation,
    applyEventChoice: applyEventChoice,
    computeLiveMetrics: computeLiveMetrics,
    finalizeMetrics: finalizeMetrics,
    runHeadless: runHeadless,
    generateAdvice: generateAdvice,
    makeBalancedCrew: makeBalancedCrew
  };
})(typeof window !== 'undefined' ? window : globalThis);
