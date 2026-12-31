(function (global) {
  'use strict';

  var app = (global.ForestryApp = global.ForestryApp || {});
  var DATA = app.DATA;
  var Engine = app.Engine;
  var AI = app.AI;
  var UI = app.UI;

  var SAVE_KEY = 'forestry_meister_save_v1';
  var memFallback = { stages: {} };

  function loadSave() {
    try {
      var raw = global.localStorage.getItem(SAVE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          parsed.stages = parsed.stages || {};
          return parsed;
        }
      }
    } catch (e) {
      // file:// strict privacy fallback
    }
    return { stages: Object.assign({}, memFallback.stages) };
  }

  function persistSave(save) {
    memFallback = save;
    try {
      global.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) {
      // ignore storage failure
    }
  }

  var state = {
    save: loadSave(),
    currentStage: null,
    isCustomStage: false,
    plan: null,
    simTimer: null,
    simSpeed: 1,
    simPaused: false,
    playerSim: null,
    aiSims: [],
    eventQueue: [],
    eventThresholds: [],
    eventLogs: [],
    modalOpen: false
  };

  function showView(viewId) {
    ['viewHome', 'viewPlan', 'viewSim', 'viewResult'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.toggle('active', id === viewId);
    });
    document.getElementById('navHome').classList.toggle('active', viewId === 'viewHome');
    global.scrollTo(0, 0);
  }

  function stopSimLoop() {
    if (state.simTimer) {
      clearInterval(state.simTimer);
      state.simTimer = null;
    }
  }

  function createDefaultPlan(stage) {
    var presetId = 'preset_ctl';
    if (stage.slopeDeg >= 27) presetId = 'preset_cable';
    else if (stage.volumeM3 < 100) presetId = 'preset_small';
    else if (stage.slopeDeg >= 22 && stage.initialRoadLevel === 0) presetId = 'preset_swing';

    var preset = DATA.PRESETS[0];
    for (var i = 0; i < DATA.PRESETS.length; i++) {
      if (DATA.PRESETS[i].id === presetId) preset = DATA.PRESETS[i];
    }
    var p = {
      road: preset.selections.road,
      felling: preset.selections.felling,
      yarding: preset.selections.yarding,
      hauling: preset.selections.hauling,
      processing: preset.selections.processing,
      bucking: preset.selections.bucking,
      pace: preset.selections.pace,
      crew: null
    };
    if (stage.initialRoadLevel >= 1 && p.road === 'road_spur') {
      p.road = 'road_none';
    }
    p.crew = Engine.makeBalancedCrew(stage, p);
    return p;
  }

  function enterPlan(stage, isCustom) {
    stopSimLoop();
    state.currentStage = stage;
    state.isCustomStage = !!isCustom;
    state.plan = createDefaultPlan(stage);
    renderPlan();
    showView('viewPlan');
  }

  function renderPlan() {
    UI.renderPlanView(state.currentStage, state.plan, {
      onApplyPreset: function (presetId) {
        var found = DATA.PRESETS.find(function (x) { return x.id === presetId; });
        if (!found) return;
        state.plan.road = found.selections.road;
        state.plan.felling = found.selections.felling;
        state.plan.yarding = found.selections.yarding;
        state.plan.hauling = found.selections.hauling;
        state.plan.processing = found.selections.processing;
        state.plan.bucking = found.selections.bucking;
        state.plan.pace = found.selections.pace;
        state.plan.crew = Engine.makeBalancedCrew(state.currentStage, state.plan);
        renderPlan();
      },
      onChangeMachine: function (procKey, machineId) {
        state.plan[procKey] = machineId;
        // 架線系から外れたら架線直取りを自動解除
        if (procKey === 'yarding') {
          var y = DATA.getMachine('yarding', machineId);
          if (!y.isCable && state.plan.hauling === 'cable_direct') {
            state.plan.hauling = 'forwarder';
          }
        }
        renderPlan();
      },
      onChangeCrew: function (procKey, delta) {
        var next = (state.plan.crew[procKey] || 0) + delta;
        var sumOther = Engine.sumCrew(state.plan.crew) - (state.plan.crew[procKey] || 0);
        if (next < 0 || sumOther + next > state.currentStage.totalCrew) return;
        state.plan.crew[procKey] = next;
        renderPlan();
      },
      onChangeBucking: function (val) {
        state.plan.bucking = val;
        renderPlan();
      },
      onChangePace: function (val) {
        state.plan.pace = val;
        renderPlan();
      }
    });
  }

  function pickStageEvents(stage, playerSim) {
    var eligible = DATA.EVENTS.filter(function (ev) {
      return !ev.condition || ev.condition(stage, playerSim);
    });
    // シャッフル（偏り防止）
    for (var i = eligible.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = eligible[i];
      eligible[i] = eligible[j];
      eligible[j] = tmp;
    }
    var count = stage.eventCount || 2;
    var chosen = eligible.slice(0, Math.min(count, eligible.length));
    if (count === 3) return { list: chosen, thresholds: [0.25, 0.55, 0.80] };
    return { list: chosen, thresholds: [0.30, 0.68] };
  }

  function startSimulation() {
    if (Engine.sumCrew(state.plan.crew) !== state.currentStage.totalCrew) return;
    stopSimLoop();
    state.modalOpen = false;
    state.simPaused = false;
    state.simSpeed = 1;
    updateSpeedButtons();

    var stage = state.currentStage;
    state.playerSim = Engine.createSimState(stage, state.plan, {
      id: 'player',
      name: 'あなた（プレイヤー班）',
      isPlayer: true,
      reallocateCompleted: false
    });

    var aiProfiles = AI.buildCrewProfiles(stage);
    state.aiSims = aiProfiles.map(function (profile) {
      return {
        profile: profile,
        state: Engine.createSimState(stage, profile.plan, {
          id: profile.id,
          name: profile.name + '（' + profile.role + '）',
          isPlayer: false,
          reallocateCompleted: profile.reallocateCompleted
        })
      };
    });

    var picked = pickStageEvents(stage, state.playerSim);
    state.eventQueue = picked.list;
    state.eventThresholds = picked.thresholds;
    state.eventLogs = ['作業を開始しました。まずは段取り・路網整備から入ります。'];

    showView('viewSim');
    renderSim();
    startSimLoop();
  }

  function startSimLoop() {
    stopSimLoop();
    state.simTimer = setInterval(function () {
      if (state.simPaused || state.modalOpen || !state.playerSim) return;
      var ticks = state.simSpeed;
      for (var i = 0; i < ticks; i++) {
        advanceOneTick();
        if (state.modalOpen || state.playerSim.finished) break;
      }
      renderSim();
      if (state.playerSim.finished) {
        finishSimulation();
      }
    }, 260);
  }

  function advanceOneTick() {
    var ps = state.playerSim;
    var prevPhase = ps.phase;
    var prevDone = {
      felling: ps.stageCompleted.felling,
      yarding: ps.stageCompleted.yarding,
      hauling: ps.stageCompleted.hauling
    };

    Engine.stepSimulation(ps, DATA.CONSTANTS.TICK_HOURS);
    state.aiSims.forEach(function (item) {
      if (!item.state.finished) {
        Engine.stepSimulation(item.state, DATA.CONSTANTS.TICK_HOURS);
      }
    });

    if (prevPhase === 'setup' && ps.phase === 'production') {
      state.eventLogs.push(ps.elapsedHours.toFixed(1) + 'h：段取り完了！伐倒〜造材の本作業に入りました。');
    }

    ['felling', 'yarding', 'hauling'].forEach(function (k) {
      if (!prevDone[k] && ps.stageCompleted[k]) {
        state.eventLogs.push(ps.elapsedHours.toFixed(1) + 'h：「' + DATA.PROCESS_META[k].shortName + '」の全材積が完了！人員応援のチャンスです。');
      }
    });

    // 現場判断イベント発火チェック
    if (state.eventThresholds.length > 0 && ps.phase === 'production' && !ps.finished) {
      var ratio = ps.buffers.completed / ps.stage.volumeM3;
      if (ratio >= state.eventThresholds[0]) {
        state.eventThresholds.shift();
        var ev = state.eventQueue.shift();
        if (ev) {
          state.modalOpen = true;
          state.eventLogs.push(ps.elapsedHours.toFixed(1) + 'h：イベント発生「' + ev.title + '」');
          UI.showEventModal(
            ev,
            function (choice) {
              Engine.applyEventChoice(ps, ev.id, choice);
              state.eventLogs.push('→ 判断：「' + choice.label + '」');
            },
            function () {
              state.modalOpen = false;
              renderSim();
            }
          );
        }
      }
    }
  }

  function renderSim() {
    if (!state.playerSim) return;
    UI.renderSimView(state.playerSim, state.aiSims, state.eventLogs, {
      onShiftCrew: function (procKey, delta) {
        var ps = state.playerSim;
        var next = ps.crew[procKey] + delta;
        var sumOther = Engine.sumCrew(ps.crew) - ps.crew[procKey];
        if (next < 0 || sumOther + next > ps.stage.totalCrew) return;
        ps.crew[procKey] = next;
        state.eventLogs.push(ps.elapsedHours.toFixed(1) + 'h：応援シフト（' + DATA.PROCESS_META[procKey].shortName + ' → ' + next + '名）');
        renderSim();
      }
    });
  }

  function finishSimulation() {
    stopSimLoop();
    var ps = state.playerSim;
    if (!ps.finished) {
      ps.buffers.completed = ps.stage.volumeM3;
      ps.finished = true;
    }
    ps.result = Engine.finalizeMetrics(ps);

    // AI班を最後まで回し切る
    var allResults = [ps.result];
    state.aiSims.forEach(function (item) {
      var guard = 0;
      while (!item.state.finished && guard < 2000) {
        Engine.stepSimulation(item.state, DATA.CONSTANTS.TICK_HOURS);
        guard += 1;
      }
      if (!item.state.finished) {
        item.state.buffers.completed = state.currentStage.volumeM3;
        item.state.finished = true;
      }
      if (item.profile.safetyAdjust) {
        item.state.safetyPoints = Engine.clamp(item.state.safetyPoints + item.profile.safetyAdjust, 0, 10);
      }
      item.state.result = Engine.finalizeMetrics(item.state);
      allResults.push(item.state.result);
    });

    allResults.sort(function (a, b) {
      if (b.scores.total !== a.scores.total) return b.scores.total - a.scores.total;
      return b.productivityHourly - a.productivityHourly;
    });

    // セーブ更新（ステージ攻略モードのみ）
    if (!state.isCustomStage && state.currentStage && state.currentStage.id) {
      var rank = allResults.findIndex(function (r) { return r.isPlayer; }) + 1;
      var prev = state.save.stages[state.currentStage.id];
      if (!prev) {
        state.save.stages[state.currentStage.id] = {
          bestRank: rank,
          bestScore: ps.result.scores.total,
          bestProd: ps.result.productivityHourly
        };
      } else {
        prev.bestRank = Math.min(prev.bestRank, rank);
        prev.bestScore = Math.max(prev.bestScore, ps.result.scores.total);
        prev.bestProd = Math.max(prev.bestProd, ps.result.productivityHourly);
      }
      persistSave(state.save);
    }

    // 「次のステージへ」ボタン制御
    var nextBtn = document.getElementById('btnNextStage');
    if (state.isCustomStage) {
      nextBtn.style.display = 'none';
    } else {
      var idx = DATA.STAGES.findIndex(function (s) { return s.id === state.currentStage.id; });
      if (idx >= 0 && idx < DATA.STAGES.length - 1) {
        nextBtn.style.display = 'inline-flex';
        nextBtn.textContent = '次のステージ（Stage ' + (idx + 2) + '）へ →';
      } else {
        nextBtn.style.display = 'none';
      }
    }

    UI.renderResultView(state.currentStage, ps.result, allResults);
    showView('viewResult');
  }

  function updateSpeedButtons() {
    document.querySelectorAll('.speed-btn').forEach(function (btn) {
      var sp = Number(btn.getAttribute('data-speed'));
      btn.classList.toggle('active', state.simPaused ? sp === 0 : sp === state.simSpeed);
    });
  }

  function renderHome() {
    UI.renderStageCards(document.getElementById('stageGrid'), state.save, function (stageId) {
      enterPlan(DATA.getStageById(stageId), false);
    });
  }

  function openEncyclopedia(tabName) {
    document.getElementById('encModal').style.display = 'flex';
    UI.renderEncyclopediaTab(tabName || 'processes');
  }

  function bindEvents() {
    document.getElementById('btnBrandHome').addEventListener('click', function () {
      stopSimLoop();
      renderHome();
      showView('viewHome');
    });
    document.getElementById('navHome').addEventListener('click', function () {
      stopSimLoop();
      renderHome();
      showView('viewHome');
    });
    document.getElementById('navFree').addEventListener('click', function () {
      stopSimLoop();
      renderHome();
      showView('viewHome');
      var anchor = document.getElementById('freePracticeAnchor');
      if (anchor) anchor.scrollIntoView({ behavior: 'smooth' });
    });
    document.getElementById('navEncyclopedia').addEventListener('click', function () {
      openEncyclopedia('processes');
    });
    document.getElementById('btnPlanOpenEnc').addEventListener('click', function () {
      openEncyclopedia('machines');
    });
    document.getElementById('btnResultEnc').addEventListener('click', function () {
      openEncyclopedia('systems');
    });
    document.getElementById('btnCloseEnc').addEventListener('click', function () {
      document.getElementById('encModal').style.display = 'none';
    });
    document.getElementById('encModal').addEventListener('click', function (e) {
      if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
    });
    document.querySelectorAll('#encTabs .enc-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        UI.renderEncyclopediaTab(tab.getAttribute('data-tab'));
      });
    });

    document.getElementById('navResetSave').addEventListener('click', function () {
      if (global.confirm('ステージのクリア記録をすべて初期化しますか？')) {
        state.save = { stages: {} };
        persistSave(state.save);
        renderHome();
      }
    });

    // Free practice sliders
    var sliders = [
      { id: 'fpSlope', out: 'fpSlopeVal', fmt: function (v) { return v + '°'; } },
      { id: 'fpDist', out: 'fpDistVal', fmt: function (v) { return v + 'm'; } },
      { id: 'fpVol', out: 'fpVolVal', fmt: function (v) { return v + 'm³'; } },
      { id: 'fpTree', out: 'fpTreeVal', fmt: function (v) { return Number(v).toFixed(2) + 'm³'; } },
      { id: 'fpCrew', out: 'fpCrewVal', fmt: function (v) { return v + '名'; } }
    ];
    sliders.forEach(function (s) {
      var input = document.getElementById(s.id);
      input.addEventListener('input', function () {
        document.getElementById(s.out).textContent = s.fmt(input.value);
      });
    });

    document.getElementById('btnStartFree').addEventListener('click', function () {
      var slopeDeg = Number(document.getElementById('fpSlope').value);
      var distanceM = Number(document.getElementById('fpDist').value);
      var volumeM3 = Number(document.getElementById('fpVol').value);
      var avgTreeM3 = Number(document.getElementById('fpTree').value);
      var totalCrew = Number(document.getElementById('fpCrew').value);
      var harvestType = document.getElementById('fpHarvest').value;
      var initialRoadLevel = Number(document.getElementById('fpRoad').value);

      var bench = 1.65;
      if (slopeDeg >= 30) bench = 1.35;
      else if (volumeM3 < 100) bench = 1.15;
      else if (volumeM3 >= 380 && slopeDeg <= 18) bench = 2.25;

      var customStage = {
        id: 'custom',
        order: 0,
        name: 'フリー演習（' + slopeDeg + '° / ' + distanceM + 'm / ' + volumeM3 + 'm³）',
        areaLabel: 'カスタム',
        slopeDeg: slopeDeg,
        distanceM: distanceM,
        volumeM3: volumeM3,
        avgTreeM3: avgTreeM3,
        harvestType: harvestType,
        initialRoadLevel: initialRoadLevel,
        totalCrew: totalCrew,
        basePricePerM3: 15800,
        maxBenchmarkProd: bench,
        targetProfitMargin: 0.28,
        eventCount: 2,
        weatherRisk: slopeDeg >= 25,
        description: 'あなたが設定したオリジナル現場です。AIライバル3班との相性や生産性の違いを試してみましょう。',
        hint: '条件を変えて「車両系 vs 架線系」「小規模の固定費負け」を何度も比較できます。'
      };
      enterPlan(customStage, true);
    });

    // Plan buttons
    document.getElementById('btnPlanBack').addEventListener('click', function () {
      renderHome();
      showView('viewHome');
    });
    document.getElementById('btnAutoBalanceCrew').addEventListener('click', function () {
      state.plan.crew = Engine.makeBalancedCrew(state.currentStage, state.plan);
      renderPlan();
    });
    document.getElementById('btnStartSim').addEventListener('click', startSimulation);

    // Sim controls
    document.querySelectorAll('.speed-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sp = Number(btn.getAttribute('data-speed'));
        if (sp === 0) {
          state.simPaused = true;
        } else {
          state.simPaused = false;
          state.simSpeed = sp;
        }
        updateSpeedButtons();
      });
    });

    document.getElementById('btnSkipSim').addEventListener('click', function () {
      if (!state.playerSim || state.modalOpen) return;
      var guard = 0;
      while (!state.playerSim.finished && !state.modalOpen && guard < 2000) {
        advanceOneTick();
        guard += 1;
      }
      renderSim();
      if (state.playerSim.finished) {
        finishSimulation();
      }
    });

    document.getElementById('btnAutoShift').addEventListener('click', function () {
      if (!state.playerSim) return;
      if (Engine.autoReallocateCrew(state.playerSim)) {
        state.eventLogs.push(state.playerSim.elapsedHours.toFixed(1) + 'h：完了工程の作業員をボトルネック工程へ自動応援シフトしました！');
        renderSim();
      }
    });

    // Result buttons
    document.getElementById('btnResultHome').addEventListener('click', function () {
      renderHome();
      showView('viewHome');
    });
    document.getElementById('btnRetryStage').addEventListener('click', function () {
      showView('viewPlan');
      renderPlan();
    });
    document.getElementById('btnNextStage').addEventListener('click', function () {
      var idx = DATA.STAGES.findIndex(function (s) { return s.id === state.currentStage.id; });
      if (idx >= 0 && idx < DATA.STAGES.length - 1) {
        enterPlan(DATA.STAGES[idx + 1], false);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindEvents();
    renderHome();
    showView('viewHome');
  });
})(typeof window !== 'undefined' ? window : globalThis);
