(function (global) {
  'use strict';

  var app = (global.ForestryApp = global.ForestryApp || {});
  var Engine = app.Engine;

  function buildCrewProfiles(stage) {
    var total = stage.totalCrew;

    // 1. 源さん班（伝統チェーンソー職人班）
    var genPlan = {
      road: 'road_none',
      felling: 'chainsaw',
      yarding: stage.slopeDeg >= 29 && stage.distanceM >= 200 ? 'swing_yarder' : 'portable_winch',
      hauling: stage.slopeDeg >= 29 && stage.distanceM >= 200 ? 'cable_direct' : (stage.initialRoadLevel >= 1 ? 'mini_carrier' : 'mini_carrier'),
      processing: 'chainsaw_grapple',
      bucking: 'quality',
      pace: 'safe7',
      crew: null
    };
    genPlan.crew = Engine.makeBalancedCrew(stage, genPlan);

    // 2. スマート重機班（常に最新フル機械化・高密度道・やや長め稼働）
    var smartPlan = {
      road: 'road_network',
      felling: 'harvester',
      yarding: 'grapple_winch',
      hauling: 'forwarder',
      processing: 'landing_sort',
      bucking: 'speed',
      pace: 'focus8',
      crew: null
    };
    smartPlan.crew = Engine.makeBalancedCrew(stage, smartPlan);

    // 3. 黒澤親方班（熟練バランス班 — 地形・材積を読み的確に選択）
    var kuroPlan;
    if (stage.slopeDeg >= 30) {
      kuroPlan = {
        road: 'road_none',
        felling: 'chainsaw',
        yarding: stage.volumeM3 >= 180 ? 'tower_yarder' : 'swing_yarder',
        hauling: 'cable_direct',
        processing: 'processor',
        bucking: 'standard',
        pace: 'safe7',
        crew: null
      };
    } else if (stage.slopeDeg >= 25) {
      kuroPlan = {
        road: 'road_none',
        felling: 'chainsaw',
        yarding: stage.distanceM >= 220 && stage.volumeM3 >= 260 ? 'tower_yarder' : 'swing_yarder',
        hauling: 'cable_direct',
        processing: 'processor',
        bucking: 'standard',
        pace: 'safe7',
        crew: null
      };
    } else if (stage.volumeM3 < 105) {
      kuroPlan = {
        road: stage.initialRoadLevel >= 1 ? 'road_none' : 'road_spur',
        felling: 'chainsaw',
        yarding: 'grapple_winch',
        hauling: 'mini_carrier',
        processing: 'chainsaw_grapple',
        bucking: 'standard',
        pace: 'safe7',
        crew: null
      };
    } else if (stage.volumeM3 >= 420 && stage.slopeDeg <= 19) {
      kuroPlan = {
        road: 'road_spur',
        felling: 'harvester',
        yarding: 'grapple_winch',
        hauling: 'forwarder',
        processing: 'landing_sort',
        bucking: 'standard',
        pace: 'safe7',
        crew: null
      };
    } else {
      kuroPlan = {
        road: stage.initialRoadLevel >= 1 ? 'road_none' : 'road_spur',
        felling: 'harvester',
        yarding: 'grapple_winch',
        hauling: 'forwarder',
        processing: 'landing_sort',
        bucking: 'standard',
        pace: 'safe7',
        crew: null
      };
    }
    kuroPlan.crew = Engine.makeBalancedCrew(stage, kuroPlan);

    // 念のため人数整合
    [genPlan, smartPlan, kuroPlan].forEach(function (p) {
      var diff = total - Engine.sumCrew(p.crew);
      if (diff > 0) p.crew.felling += diff;
    });

    return [
      {
        id: 'ai_gen',
        name: '源さん班',
        role: '伝統チェーンソー職人班',
        badge: '低コスト堅実型',
        color: '#8c6239',
        plan: genPlan,
        reallocateCompleted: false,
        safetyAdjust: 0.0,
        note: '固定費ゼロの強み。小規模現場ではしぶとく黒字を残すが、大現場では作業時間が大きく膨らむ。'
      },
      {
        id: 'ai_smart',
        name: 'スマート重機班',
        role: '最新フル機械化班',
        badge: '高投資スピード型',
        color: '#2563eb',
        plan: smartPlan,
        reallocateCompleted: true,
        safetyAdjust: -0.6,
        note: '常に高密度道＋ハーベスタ＋フォワーダを投入。大規模緩傾斜では最強クラスだが、急傾斜や小現場ではコスト負けする。'
      },
      {
        id: 'ai_kuro',
        name: '黒澤親方班',
        role: '熟練バランス班',
        badge: '好敵手ベンチマーク',
        color: '#1b4332',
        plan: kuroPlan,
        reallocateCompleted: true,
        safetyAdjust: -0.8,
        note: '現場条件を読んで車両系・架線系・低コスト系を使い分ける最大のライバル。採材方針や現場判断で上回れる！'
      }
    ];
  }

  function simulateAICrews(stage) {
    var profiles = buildCrewProfiles(stage);
    return profiles.map(function (profile) {
      var state = Engine.runHeadless(stage, profile.plan, {
        id: profile.id,
        name: profile.name + '（' + profile.role + '）',
        isPlayer: false,
        reallocateCompleted: profile.reallocateCompleted
      });
      if (profile.safetyAdjust) {
        state.safetyPoints = Engine.clamp(state.safetyPoints + profile.safetyAdjust, 0, 10);
        state.result = Engine.finalizeMetrics(state);
      }
      return {
        profile: profile,
        state: state,
        result: state.result
      };
    });
  }

  app.AI = {
    buildCrewProfiles: buildCrewProfiles,
    simulateAICrews: simulateAICrews
  };
})(typeof window !== 'undefined' ? window : globalThis);
