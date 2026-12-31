(function (global) {
  'use strict';

  var app = (global.ForestryApp = global.ForestryApp || {});
  var DATA = app.DATA;
  var Engine = app.Engine;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function yen(num) {
    return Math.round(num).toLocaleString('ja-JP') + '円';
  }

  function renderTerrainSvg(stage, plan) {
    var slopeDeg = stage.slopeDeg;
    var yTop = Math.max(26, 130 - slopeDeg * 2.55);
    var yBase = 148;
    var xTop = 36;
    var xMid = 265;
    var xEnd = 360;
    var yarding = DATA.getMachine('yarding', plan.yarding);
    var road = DATA.getMachine('road', plan.road);
    var hasRoad = road.roadLevel > 0 || (stage.initialRoadLevel || 0) > 0;
    var isCable = yarding.isCable;

    var treePositions = [
      { x: 64, y: yTop + (yBase - yTop) * ((64 - xTop) / (xMid - xTop)) },
      { x: 104, y: yTop + (yBase - yTop) * ((104 - xTop) / (xMid - xTop)) },
      { x: 146, y: yTop + (yBase - yTop) * ((146 - xTop) / (xMid - xTop)) },
      { x: 188, y: yTop + (yBase - yTop) * ((188 - xTop) / (xMid - xTop)) }
    ];

    var treesSvg = treePositions.map(function (t) {
      return (
        '<rect x="' + (t.x - 2) + '" y="' + (t.y - 18) + '" width="4" height="18" fill="#6b4423"/>' +
        '<polygon points="' + t.x + ',' + (t.y - 42) + ' ' + (t.x - 11) + ',' + (t.y - 16) + ' ' + (t.x + 11) + ',' + (t.y - 16) + '" fill="#2d6a4f"/>'
      );
    }).join('');

    var roadSvg = '';
    if (hasRoad) {
      var roadY = yTop + (yBase - yTop) * 0.56;
      var roadX = xTop + (xMid - xTop) * 0.56;
      var roadColor = plan.road === 'road_network' ? '#8c7853' : '#b0986d';
      roadSvg =
        '<path d="M ' + (roadX - 18) + ' ' + roadY + ' L ' + (roadX + 24) + ' ' + roadY + ' L ' + xMid + ' ' + yBase + ' L ' + (xMid - 12) + ' ' + yBase + '" fill="none" stroke="' + roadColor + '" stroke-width="' + (plan.road === 'road_network' ? 7 : 5) + '" stroke-linecap="round"/>' +
        '<text x="' + (roadX + 2) + '" y="' + (roadY - 7) + '" font-size="9" font-weight="bold" fill="#5c4624" text-anchor="middle">' + esc(plan.road === 'road_network' ? '高密度道' : '作業道') + '</text>';
    }

    var systemSvg = '';
    if (isCable) {
      var mastX = xMid + 22;
      var mastH = yarding.id === 'tower_yarder' ? 58 : 38;
      systemSvg =
        '<line x1="' + (xTop + 26) + '" y1="' + (yTop - 30) + '" x2="' + mastX + '" y2="' + (yBase - mastH) + '" stroke="#1e293b" stroke-width="2" stroke-dasharray="4 2"/>' +
        '<line x1="' + mastX + '" y1="' + yBase + '" x2="' + mastX + '" y2="' + (yBase - mastH) + '" stroke="#d97706" stroke-width="4"/>' +
        '<rect x="' + (mastX - 10) + '" y="' + (yBase - 13) + '" width="22" height="13" rx="2" fill="#d97706"/>' +
        '<rect x="' + ((xTop + 26 + mastX) / 2 - 8) + '" y="' + ((yTop - 30 + yBase - mastH) / 2 + 5) + '" width="14" height="6" rx="1" fill="#7c4a1d"/>' +
        '<text x="155" y="24" font-size="10" font-weight="bold" fill="#92400e" text-anchor="middle">' + esc(yarding.shortName) + '架線</text>';
    } else {
      var vehX = 195;
      var vehY = yTop + (yBase - yTop) * ((vehX - xTop) / (xMid - xTop));
      systemSvg =
        '<g transform="translate(' + vehX + ',' + (vehY - 12) + ') rotate(' + Math.round(slopeDeg * 0.45) + ')">' +
        '<rect x="-12" y="-6" width="24" height="10" rx="2" fill="#d97706"/>' +
        '<rect x="-8" y="-12" width="11" height="7" rx="1" fill="#f59e0b"/>' +
        '<circle cx="-7" cy="6" r="4" fill="#1e293b"/>' +
        '<circle cx="7" cy="6" r="4" fill="#1e293b"/>' +
        '</g>' +
        '<text x="155" y="24" font-size="10" font-weight="bold" fill="#1b4332" text-anchor="middle">車両系システム</text>';
    }

    // 土場（丸太の山）
    var landingSvg =
      '<circle cx="318" cy="' + (yBase - 4) + '" r="4.5" fill="#8b5a2b"/>' +
      '<circle cx="326" cy="' + (yBase - 4) + '" r="4.5" fill="#a47148"/>' +
      '<circle cx="334" cy="' + (yBase - 4) + '" r="4.5" fill="#8b5a2b"/>' +
      '<circle cx="322" cy="' + (yBase - 11) + '" r="4.5" fill="#a47148"/>' +
      '<circle cx="330" cy="' + (yBase - 11) + '" r="4.5" fill="#8b5a2b"/>' +
      '<text x="326" y="' + (yBase + 16) + '" font-size="10" font-weight="bold" fill="#1b4332" text-anchor="middle">土場</text>';

    return (
      '<svg viewBox="0 0 380 175" aria-label="現場断面図">' +
      '<path d="M 0 ' + yTop + ' L ' + xTop + ' ' + yTop + ' L ' + xMid + ' ' + yBase + ' L 380 ' + yBase + ' L 380 175 L 0 175 Z" fill="#c7dcc2"/>' +
      '<path d="M 0 ' + yTop + ' L ' + xTop + ' ' + yTop + ' L ' + xMid + ' ' + yBase + ' L 380 ' + yBase + '" fill="none" stroke="#3a5a40" stroke-width="2.5"/>' +
      treesSvg +
      roadSvg +
      systemSvg +
      landingSvg +
      '<text x="20" y="164" font-size="10" font-weight="bold" fill="#1b4332">傾斜 ' + stage.slopeDeg + '°</text>' +
      '<text x="155" y="164" font-size="10" font-weight="bold" fill="#1b4332" text-anchor="middle">集材距離 ' + stage.distanceM + 'm</text>' +
      '<text x="xEnd" y="0"></text>' +
      '<text x="366" y="18" font-size="10" font-weight="bold" fill="#475569" text-anchor="end">' + stage.volumeM3 + 'm³ / ' + esc(stage.harvestType) + '</text>' +
      '</svg>'
    ).replace('<text x="xEnd" y="0"></text>', '');
  }

  function renderStageCards(container, saveData, onSelectStage) {
    var clearedCount = 0;
    container.innerHTML = DATA.STAGES.map(function (st) {
      var rec = saveData.stages && saveData.stages[st.id];
      if (rec && rec.bestRank === 1) clearedCount += 1;
      var badgeHtml = '';
      if (rec) {
        badgeHtml = '<span class="stage-rank-badge">' + (rec.bestRank === 1 ? '1位 🏆' : '最高 ' + rec.bestRank + '位') + '</span>';
      }
      return (
        '<article class="stage-card">' +
          '<div class="stage-card-top">' +
            '<span class="stage-tag">Stage ' + st.order + '｜' + esc(st.areaLabel) + '</span>' +
            badgeHtml +
          '</div>' +
          '<h4>' + esc(st.name) + '</h4>' +
          '<div class="stage-specs">' +
            '<span>傾斜: <strong>' + st.slopeDeg + '°</strong></span>' +
            '<span>距離: <strong>' + st.distanceM + 'm</strong></span>' +
            '<span>材積: <strong>' + st.volumeM3 + 'm³</strong></span>' +
            '<span>単木: <strong>' + st.avgTreeM3.toFixed(2) + 'm³</strong></span>' +
            '<span>種別: <strong>' + esc(st.harvestType) + '</strong></span>' +
            '<span>人数: <strong>' + st.totalCrew + '名</strong></span>' +
          '</div>' +
          '<p>' + esc(st.description) + '</p>' +
          (rec ? '<div class="stage-best-row">ベスト: ' + rec.bestScore.toFixed(1) + '点 / ' + rec.bestProd.toFixed(2) + ' m³/人・時</div>' : '') +
          '<button type="button" class="btn btn-primary" data-stage-id="' + st.id + '">この現場に挑む</button>' +
        '</article>'
      );
    }).join('');

    var labelEl = document.getElementById('clearProgressLabel');
    if (labelEl) labelEl.textContent = '優勝クリア: ' + clearedCount + ' / ' + DATA.STAGES.length;

    container.querySelectorAll('[data-stage-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        onSelectStage(btn.getAttribute('data-stage-id'));
      });
    });
  }

  function renderPlanView(stage, plan, handlers) {
    var analysis = Engine.analyzePlan(stage, plan);
    var briefEl = document.getElementById('planStageBrief');
    briefEl.innerHTML =
      '<h2>' + esc(stage.name) + '</h2>' +
      '<p class="muted" style="margin-top:4px;">' + esc(stage.description) + '</p>' +
      '<div class="brief-specs">' +
        '<div class="brief-stat"><small>傾斜角</small><strong>' + stage.slopeDeg + '°</strong></div>' +
        '<div class="brief-stat"><small>搬出距離</small><strong>' + stage.distanceM + 'm</strong></div>' +
        '<div class="brief-stat"><small>対象材積</small><strong>' + stage.volumeM3 + 'm³</strong></div>' +
        '<div class="brief-stat"><small>単木材積</small><strong>' + stage.avgTreeM3.toFixed(2) + 'm³</strong></div>' +
        '<div class="brief-stat"><small>基準木単価</small><strong>' + stage.basePricePerM3.toLocaleString('ja-JP') + '円/m³</strong></div>' +
        '<div class="brief-stat"><small>既設作業道</small><strong>' + (stage.initialRoadLevel >= 1 ? '簡易道あり' : 'なし') + '</strong></div>' +
      '</div>' +
      '<div class="hint-box">💡 <strong>親方のヒント：</strong>' + esc(stage.hint || '地形・距離・材積と機械の相性を見て、工程間の処理速度を揃えましょう。') + '</div>';

    document.getElementById('planTerrainSvg').innerHTML = renderTerrainSvg(stage, plan);

    // Presets
    var presetWrap = document.getElementById('presetButtons');
    presetWrap.innerHTML = DATA.PRESETS.map(function (p) {
      return '<button type="button" class="preset-btn" data-preset="' + p.id + '" title="' + esc(p.desc) + '">' + esc(p.name) + ' <small>(' + esc(p.badge) + ')</small></button>';
    }).join('');
    presetWrap.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onApplyPreset(btn.getAttribute('data-preset'));
      });
    });

    // Crew status badge
    var assigned = Engine.sumCrew(plan.crew);
    var crewBadge = document.getElementById('crewRemainingBadge');
    crewBadge.textContent = '配置済: ' + assigned + ' / ' + stage.totalCrew + '名';
    crewBadge.className = 'crew-badge' + (assigned !== stage.totalCrew ? ' incomplete' : '');

    // Max capacity for bar normalization
    var maxCap = Math.max(
      1,
      analysis.capacities.felling,
      analysis.capacities.yarding,
      analysis.capacities.hauling,
      analysis.capacities.processing
    );

    // 5-process config cards
    var ordered = ['road', 'felling', 'yarding', 'hauling', 'processing'];
    var yardingOpt = DATA.getMachine('yarding', plan.yarding);
    var listEl = document.getElementById('processConfigList');
    listEl.innerHTML = ordered.map(function (key) {
      var meta = DATA.PROCESS_META[key];
      var machine = DATA.getMachine(key, plan[key]);
      var options = DATA.MACHINES[key];
      var isBottleneck = key !== 'road' && analysis.bottleneckKey === key;

      var optionsHtml = options.map(function (opt) {
        var disabled = key === 'hauling' && opt.requiresCableYarding && !yardingOpt.isCable;
        var label = opt.shortName + (disabled ? '（架線選択時のみ）' : '');
        return '<option value="' + opt.id + '"' + (opt.id === plan[key] ? ' selected' : '') + (disabled ? ' disabled' : '') + '>' + esc(label) + '</option>';
      }).join('');

      var extraHtml = '';
      if (key === 'road') {
        extraHtml =
          '<div class="proc-meta-row"><span>開設時間</span><strong>' + analysis.setup.roadHours.toFixed(1) + 'h</strong></div>' +
          '<div class="proc-meta-row"><span>有効距離</span><strong>' + analysis.effectiveDistanceM + 'm</strong></div>' +
          '<div class="proc-meta-row"><span>資材・回送</span><strong>' + Math.round((analysis.setup.roadMaterialCost + (machine.mobilizationCost || 0)) / 1000) + '千円</strong></div>';
      } else {
        var cap = analysis.capacities[key];
        var pct = Math.min(100, Math.round((cap / maxCap) * 100));
        extraHtml =
          '<div class="proc-meta-row"><span>損料/時</span><strong>' + machine.hourlyCost.toLocaleString('ja-JP') + '円</strong></div>' +
          '<div class="proc-meta-row"><span>回送固定費</span><strong>' + Math.round((machine.mobilizationCost || 0) / 1000) + '千円</strong></div>' +
          '<div class="cap-preview">' +
            '<div class="cap-preview-top"><span>予測能力</span><span>' + cap.toFixed(1) + ' m³/h</span></div>' +
            '<div class="progress-track"><div class="progress-fill ' + (isBottleneck ? 'fill-red' : '') + '" style="width:' + pct + '%"></div></div>' +
          '</div>' +
          '<div class="crew-stepper">' +
            '<span>人員</span>' +
            '<div class="stepper-btns">' +
              '<button type="button" class="stepper-btn" data-crew-dec="' + key + '"' + (plan.crew[key] <= 0 ? ' disabled' : '') + '>−</button>' +
              '<span>' + plan.crew[key] + '名</span>' +
              '<button type="button" class="stepper-btn" data-crew-inc="' + key + '"' + (assigned >= stage.totalCrew ? ' disabled' : '') + '>＋</button>' +
            '</div>' +
          '</div>';
      }

      return (
        '<div class="proc-card' + (isBottleneck ? ' is-bottleneck' : '') + '">' +
          '<div class="proc-card-head">' +
            '<span class="step-num">工程' + meta.stepNo + '</span>' +
            '<span class="proc-tag' + (isBottleneck ? ' tag-warn' : '') + '">' + esc(isBottleneck ? 'ボトルネック' : machine.tag) + '</span>' +
          '</div>' +
          '<div class="proc-title">' + esc(meta.name) + '</div>' +
          '<select class="proc-select" data-proc-key="' + key + '">' + optionsHtml + '</select>' +
          '<p class="proc-desc">' + esc(machine.description) + '</p>' +
          extraHtml +
        '</div>'
      );
    }).join('');

    listEl.querySelectorAll('[data-proc-key]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        handlers.onChangeMachine(sel.getAttribute('data-proc-key'), sel.value);
      });
    });
    listEl.querySelectorAll('[data-crew-inc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onChangeCrew(btn.getAttribute('data-crew-inc'), 1);
      });
    });
    listEl.querySelectorAll('[data-crew-dec]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onChangeCrew(btn.getAttribute('data-crew-dec'), -1);
      });
    });

    // Bucking policy
    var buckEl = document.getElementById('buckingOptions');
    buckEl.innerHTML = DATA.BUCKING_POLICIES.map(function (b) {
      var checked = b.id === plan.bucking;
      return (
        '<label class="radio-card' + (checked ? ' selected' : '') + '">' +
          '<input type="radio" name="buckingPolicy" value="' + b.id + '"' + (checked ? ' checked' : '') + '>' +
          '<div><strong>' + esc(b.name) + '</strong><small>' + esc(b.desc) + '</small></div>' +
        '</label>'
      );
    }).join('');
    buckEl.querySelectorAll('input[name="buckingPolicy"]').forEach(function (r) {
      r.addEventListener('change', function () { handlers.onChangeBucking(r.value); });
    });

    // Work pace
    var paceEl = document.getElementById('paceOptions');
    paceEl.innerHTML = DATA.WORK_PACES.map(function (p) {
      var checked = p.id === plan.pace;
      return (
        '<label class="radio-card' + (checked ? ' selected' : '') + '">' +
          '<input type="radio" name="workPace" value="' + p.id + '"' + (checked ? ' checked' : '') + '>' +
          '<div><strong>' + esc(p.name) + '</strong><small>' + esc(p.desc) + '</small></div>' +
        '</label>'
      );
    }).join('');
    paceEl.querySelectorAll('input[name="workPace"]').forEach(function (r) {
      r.addEventListener('change', function () { handlers.onChangePace(r.value); });
    });

    // Advisor box
    var advisorEl = document.getElementById('planAdvisorBox');
    var bullets = '';
    analysis.warnings.forEach(function (w) {
      bullets += '<li class="adv-warn">⚠ ' + esc(w) + '</li>';
    });
    analysis.tips.forEach(function (t) {
      bullets += '<li class="adv-tip">✔ ' + esc(t) + '</li>';
    });
    if (!bullets) {
      bullets = '<li class="adv-tip">✔ 大きな問題はありません。作業開始後、工程完了時の応援シフトにも注目しましょう！</li>';
    }

    advisorEl.innerHTML =
      '<div class="advisor-summary">' +
        '<span>予測段取り時間: <strong>' + analysis.setup.totalSetupHours.toFixed(1) + 'h</strong></span>' +
        '<span>想定工期: <strong>約 ' + analysis.estimatedDays.toFixed(1) + '日</strong></span>' +
        '<span>初期固定費（回送+資材）: <strong>' + yen(analysis.estimatedFixedCost) + '</strong></span>' +
        '<span>目安生産性: <strong>' + analysis.estimatedProductivity.toFixed(2) + ' m³/人・時</strong></span>' +
      '</div>' +
      '<ul class="advisor-list">' + bullets + '</ul>';

    document.getElementById('btnStartSim').disabled = assigned !== stage.totalCrew;
  }

  function renderSimView(playerState, aiLiveList, eventLogs, handlers) {
    var stage = playerState.stage;
    var pace = DATA.getWorkPace(playerState.plan.pace);
    var live = Engine.computeLiveMetrics(playerState);

    document.getElementById('simStageTitle').textContent = stage.name;
    var phaseBadge = document.getElementById('simPhaseBadge');
    if (playerState.phase === 'setup') {
      phaseBadge.textContent = '段取り・作業道開設中';
      phaseBadge.className = 'phase-badge';
    } else {
      phaseBadge.textContent = '本作業（伐倒〜造材）稼働中';
      phaseBadge.className = 'phase-badge prod';
    }

    var dayNum = Math.max(1, Math.floor(playerState.elapsedHours / pace.hoursPerDay) + 1);
    document.getElementById('simClockDay').textContent = dayNum + '日目';
    document.getElementById('simClockHour').textContent = '実働 ' + playerState.elapsedHours.toFixed(1) + 'h（1日' + pace.hoursPerDay + 'h）';

    // KPI grid
    document.getElementById('simKpiGrid').innerHTML =
      '<div class="kpi-tile"><small>出荷完了材積</small><strong>' + playerState.buffers.completed.toFixed(1) + ' / ' + stage.volumeM3 + ' m³</strong><div class="kpi-sub">' + Math.round((playerState.buffers.completed / stage.volumeM3) * 100) + '% 完了</div></div>' +
      '<div class="kpi-tile"><small>労働生産性（現在）</small><strong>' + live.productivityHourly.toFixed(2) + ' m³/人・時</strong><div class="kpi-sub">約 ' + live.productivityDaily.toFixed(1) + ' m³/人・日</div></div>' +
      '<div class="kpi-tile"><small>延べ作業時間</small><strong>' + live.totalPersonHours.toFixed(1) + ' 人・時</strong><div class="kpi-sub">手待ち ' + live.totalIdlePersonHours.toFixed(1) + ' 人・時</div></div>' +
      '<div class="kpi-tile"><small>現在収支（完了分売上基準）</small><strong class="' + (live.netProfit >= 0 ? 'profit-pos' : 'profit-neg') + '">' + yen(live.netProfit) + '</strong><div class="kpi-sub">総売上見込 ' + Math.round(live.estFullRevenue / 10000) + '万円</div></div>' +
      '<div class="kpi-tile"><small>安全スコア</small><strong>' + live.safetyPoints.toFixed(1) + ' / 10.0</strong><div class="kpi-sub">無災害ほど高得点</div></div>';

    // Setup progress box
    var setupBox = document.getElementById('simSetupBox');
    if (playerState.phase === 'setup' && playerState.setup.totalSetupHours > 0) {
      setupBox.style.display = 'block';
      var donePct = Math.round(((playerState.setup.totalSetupHours - playerState.setupRemaining) / playerState.setup.totalSetupHours) * 100);
      document.getElementById('simSetupText').textContent = '残り ' + playerState.setupRemaining.toFixed(1) + 'h / ' + playerState.setup.totalSetupHours.toFixed(1) + 'h';
      document.getElementById('simSetupFill').style.width = donePct + '%';
    } else {
      setupBox.style.display = 'none';
    }

    // Completed stage idle banner
    var idleWorkersInDone = 0;
    var doneNames = [];
    DATA.PROCESS_KEYS.forEach(function (k) {
      if (playerState.stageCompleted[k] && playerState.crew[k] > 0) {
        idleWorkersInDone += playerState.crew[k];
        doneNames.push(DATA.PROCESS_META[k].shortName);
      }
    });
    var banner = document.getElementById('simShiftBanner');
    if (idleWorkersInDone > 0 && !playerState.finished) {
      banner.style.display = 'flex';
      document.getElementById('simShiftBannerText').textContent =
        '「' + doneNames.join('・') + '」が完了しました！' + idleWorkersInDone + '名が待機中です。';
    } else {
      banner.style.display = 'none';
    }

    // Pipeline nodes
    var inBufNames = { felling: '立木残', yarding: '林内伐倒', hauling: '道端/線下', processing: '土場未造材' };
    var inBufKeys = { felling: 'standing', yarding: 'felled', hauling: 'bunched', processing: 'landed' };
    var totalCrew = stage.totalCrew;
    var assigned = Engine.sumCrew(playerState.crew);

    var pipeEl = document.getElementById('simPipelineFlow');
    pipeEl.innerHTML = DATA.PROCESS_KEYS.map(function (k) {
      var meta = DATA.PROCESS_META[k];
      var m = DATA.getMachine(k, playerState.plan[k]);
      var workers = playerState.crew[k];
      var isDone = playerState.stageCompleted[k];
      var utilPct = Math.round((playerState.stats.lastUtil[k] || 0) * 100);
      var isIdle = !isDone && playerState.phase === 'production' && workers > 0 && utilPct < 70;
      var statusText = isDone ? '完了' : playerState.phase === 'setup' ? '準備中' : isIdle ? '手待ち発生!' : '稼働 ' + utilPct + '%';
      var statusClass = isDone ? 'status-done' : isIdle ? 'status-idle' : '';
      var inVol = playerState.buffers[inBufKeys[k]];
      var doneVol = playerState.stats.totalMoved[k];
      var donePct = Math.min(100, Math.round((doneVol / stage.volumeM3) * 100));

      return (
        '<div class="pipe-node' + (isIdle || (isDone && workers > 0) ? ' is-idle' : isDone ? ' is-done' : '') + '">' +
          '<div class="pipe-node-top">' +
            '<strong>' + meta.stepNo + '. ' + esc(meta.shortName) + '</strong>' +
            '<span class="pipe-status ' + statusClass + '">' + statusText + '</span>' +
          '</div>' +
          '<div class="pipe-machine">' + esc(m.shortName) + '</div>' +
          '<div class="pipe-buffers">' +
            '<span>' + inBufNames[k] + ': <strong>' + inVol.toFixed(1) + '</strong>m³</span>' +
            '<span>累計 <strong>' + doneVol.toFixed(0) + '</strong>m³</span>' +
          '</div>' +
          '<div class="progress-track"><div class="progress-fill ' + (isIdle ? 'fill-red' : '') + '" style="width:' + donePct + '%"></div></div>' +
          '<div class="muted" style="font-size:0.74rem;">手待ち計: ' + playerState.stats.idlePersonHours[k].toFixed(1) + ' 人・時</div>' +
          '<div class="crew-stepper">' +
            '<span>人員</span>' +
            '<div class="stepper-btns">' +
              '<button type="button" class="stepper-btn" data-sim-dec="' + k + '"' + (workers <= 0 ? ' disabled' : '') + '>−</button>' +
              '<span>' + workers + '名</span>' +
              '<button type="button" class="stepper-btn" data-sim-inc="' + k + '"' + (assigned >= totalCrew ? ' disabled' : '') + '>＋</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    pipeEl.querySelectorAll('[data-sim-inc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onShiftCrew(btn.getAttribute('data-sim-inc'), 1);
      });
    });
    pipeEl.querySelectorAll('[data-sim-dec]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onShiftCrew(btn.getAttribute('data-sim-dec'), -1);
      });
    });

    // Live 4-crew race
    var raceRows = [
      {
        name: 'あなた（プレイヤー班）',
        pct: Math.min(100, Math.round((playerState.buffers.completed / stage.volumeM3) * 100)),
        fillClass: 'fill-amber',
        prod: live.productivityHourly.toFixed(2),
        label: playerState.phase === 'setup' ? '段取り中' : Math.round((playerState.buffers.completed / stage.volumeM3) * 100) + '%'
      }
    ];
    aiLiveList.forEach(function (item) {
      var st = item.state;
      var aiLive = Engine.computeLiveMetrics(st);
      var pct = Math.min(100, Math.round((st.buffers.completed / stage.volumeM3) * 100));
      var cls = item.profile.id === 'ai_smart' ? 'fill-blue' : item.profile.id === 'ai_gen' ? 'fill-gen' : 'fill-kuro';
      raceRows.push({
        name: item.profile.name,
        pct: pct,
        fillClass: cls,
        prod: aiLive.productivityHourly.toFixed(2),
        label: st.finished ? '完了!' : st.phase === 'setup' ? '段取り中' : pct + '%'
      });
    });

    document.getElementById('simRaceBars').innerHTML = raceRows.map(function (r) {
      return (
        '<div class="race-row">' +
          '<div class="race-row-top"><strong>' + esc(r.name) + '</strong><span>' + r.label + '（' + r.prod + ' m³/人・時）</span></div>' +
          '<div class="progress-track"><div class="progress-fill ' + r.fillClass + '" style="width:' + r.pct + '%"></div></div>' +
        '</div>'
      );
    }).join('');

    // Logs
    document.getElementById('simEventLog').innerHTML = eventLogs.slice(-8).reverse().map(function (line) {
      return '<li>' + esc(line) + '</li>';
    }).join('');
  }

  function showEventModal(ev, onChoose, onContinue) {
    var backdrop = document.getElementById('eventModal');
    document.getElementById('eventModalTag').textContent = ev.tag;
    document.getElementById('eventModalTitle').textContent = ev.title;
    document.getElementById('eventModalIcon').textContent = ev.icon;

    var body = document.getElementById('eventModalBody');
    body.innerHTML =
      '<p style="font-size:0.95rem;">' + esc(ev.situation) + '</p>' +
      '<div class="event-choice-list">' +
        ev.choices.map(function (c, idx) {
          return (
            '<button type="button" class="event-choice-btn" data-choice-idx="' + idx + '">' +
              '<strong>' + esc(c.label) + '</strong>' +
              '<span>' + esc(c.meta) + '</span>' +
            '</button>'
          );
        }).join('') +
      '</div>';

    backdrop.style.display = 'flex';

    body.querySelectorAll('[data-choice-idx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var choice = ev.choices[Number(btn.getAttribute('data-choice-idx'))];
        onChoose(choice);
        body.innerHTML =
          '<p style="font-size:0.95rem;font-weight:700;margin-bottom:8px;">選択：' + esc(choice.label) + '</p>' +
          '<p style="font-size:0.92rem;">' + esc(choice.resultText) + '</p>' +
          '<div class="learning-column"><strong>📖 林業の学びコラム：</strong>' + esc(ev.learningNote) + '</div>' +
          '<div style="display:flex;justify-content:flex-end;margin-top:16px;">' +
            '<button type="button" class="btn btn-primary" id="btnEventResume">作業を再開する →</button>' +
          '</div>';
        document.getElementById('btnEventResume').addEventListener('click', function () {
          backdrop.style.display = 'none';
          onContinue();
        });
      });
    });
  }

  function renderResultView(stage, playerResult, rankedResults) {
    var playerRank = rankedResults.findIndex(function (r) { return r.isPlayer; }) + 1;
    var banner = document.getElementById('resultBanner');
    banner.className = 'result-banner' + (playerRank === 1 ? ' rank-1' : '');
    var headline =
      playerRank === 1
        ? '🏆 第1位 優勝！林業マイスターの采配です！'
        : '第' + playerRank + '位 フィニッシュ！改善して優勝を狙おう';

    banner.innerHTML =
      '<div>' +
        '<h2>' + headline + '</h2>' +
        '<p>' + esc(stage.name) + ' ｜ 労働生産性 <strong>' + playerResult.productivityHourly.toFixed(2) + ' m³/人・時</strong>（' + playerResult.productivityDaily.toFixed(1) + ' m³/人・日） ｜ 総合スコア <strong>' + playerResult.scores.total.toFixed(1) + '点</strong></p>' +
      '</div>' +
      '<div class="grade-circle">' + playerResult.grade + '</div>';

    // Leaderboard table
    var tableHtml =
      '<thead><tr>' +
        '<th>順位</th>' +
        '<th>班名／作業システム</th>' +
        '<th>労働生産性</th>' +
        '<th>延べ人時 / 日数</th>' +
        '<th>純利益（利益率）</th>' +
        '<th>安全</th>' +
        '<th>スコア内訳<br><small>生産60/採算30/安全10</small></th>' +
        '<th>総合</th>' +
      '</tr></thead><tbody>';

    rankedResults.forEach(function (r, idx) {
      var rank = idx + 1;
      tableHtml +=
        '<tr class="' + (r.isPlayer ? 'row-player' : '') + '">' +
          '<td><strong>' + (rank === 1 ? '1位 🥇' : rank === 2 ? '2位 🥈' : rank === 3 ? '3位 🥉' : rank + '位') + '</strong></td>' +
          '<td><strong>' + esc(r.name) + '</strong><span class="sys-sub">' + esc(r.systemSummary) + '</span></td>' +
          '<td><strong>' + r.productivityHourly.toFixed(2) + '</strong> m³/人・時<span class="sys-sub">' + r.productivityDaily.toFixed(1) + ' m³/人・日</span></td>' +
          '<td>' + r.totalPersonHours.toFixed(1) + ' 人・時<span class="sys-sub">' + r.days + '日（' + r.elapsedHours.toFixed(1) + 'h）</span></td>' +
          '<td class="' + (r.netProfit >= 0 ? 'profit-pos' : 'profit-neg') + '"><strong>' + yen(r.netProfit) + '</strong><span class="sys-sub">' + r.profitMargin.toFixed(1) + '%</span></td>' +
          '<td>' + r.safetyPoints.toFixed(1) + ' / 10</td>' +
          '<td>' + r.scores.productivity.toFixed(1) + ' / ' + r.scores.profitability.toFixed(1) + ' / ' + r.scores.safety.toFixed(1) + '</td>' +
          '<td><span class="score-num">' + r.scores.total.toFixed(1) + '</span></td>' +
        '</tr>';
    });
    tableHtml += '</tbody>';
    document.getElementById('resultTable').innerHTML = tableHtml;

    // Stacked time chart
    var rows = [
      { label: '段取り・イベント', active: 0, idle: 0, setup: playerResult.setupPersonHours + playerResult.extraEventPersonHours }
    ];
    DATA.PROCESS_KEYS.forEach(function (k) {
      rows.push({
        label: DATA.PROCESS_META[k].shortName,
        active: playerResult.activeByProcess[k],
        idle: playerResult.idleByProcess[k],
        setup: 0
      });
    });
    var maxPH = Math.max.apply(null, rows.map(function (x) { return x.active + x.idle + x.setup; }).concat([1]));

    document.getElementById('resultTimeChart').innerHTML = rows.map(function (x) {
      var sum = x.active + x.idle + x.setup;
      return (
        '<div class="time-row">' +
          '<strong>' + esc(x.label) + '</strong>' +
          '<div class="stacked-bar">' +
            '<div class="seg-active" style="width:' + (x.active / maxPH * 100).toFixed(1) + '%"></div>' +
            '<div class="seg-idle" style="width:' + (x.idle / maxPH * 100).toFixed(1) + '%"></div>' +
            '<div class="seg-setup" style="width:' + (x.setup / maxPH * 100).toFixed(1) + '%"></div>' +
          '</div>' +
          '<span>' + sum.toFixed(1) + ' 人・時</span>' +
        '</div>'
      );
    }).join('');

    // Cost breakdown
    document.getElementById('resultCostBreakdown').innerHTML =
      '<div class="cost-row"><span>木材売上（' + stage.volumeM3 + 'm³ × 採材補正）</span><strong class="profit-pos">' + yen(playerResult.revenue) + '</strong></div>' +
      '<div class="cost-row"><span>人件費（' + playerResult.totalPersonHours.toFixed(1) + '人・時 × ' + DATA.CONSTANTS.LABOR_HOURLY_COST.toLocaleString('ja-JP') + '円）</span><span>−' + yen(playerResult.laborCost) + '</span></div>' +
      '<div class="cost-row"><span>機械稼働損料（作業道開設含む）</span><span>−' + yen(playerResult.machineOperatingCost) + '</span></div>' +
      '<div class="cost-row"><span>固定費（回送費・作業道資材・管理費）</span><span>−' + yen(playerResult.fixedCost) + '</span></div>' +
      '<div class="cost-row cost-total"><span>最終純利益（利益率 ' + playerResult.profitMargin.toFixed(1) + '%）</span><span class="' + (playerResult.netProfit >= 0 ? 'profit-pos' : 'profit-neg') + '">' + yen(playerResult.netProfit) + '</span></div>';

    // Advice
    var adviceItems = Engine.generateAdvice(stage, playerResult, rankedResults);
    document.getElementById('resultAdviceList').innerHTML = adviceItems.map(function (a) {
      return (
        '<div class="advice-item type-' + a.type + '">' +
          '<strong>' + esc(a.title) + '</strong>' +
          '<span>' + esc(a.body) + '</span>' +
        '</div>'
      );
    }).join('');
  }

  function renderEncyclopediaTab(tabName) {
    var body = document.getElementById('encModalBody');
    document.querySelectorAll('#encTabs .enc-tab').forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-tab') === tabName);
    });

    if (tabName === 'processes') {
      body.innerHTML = DATA.ENCYCLOPEDIA.processes.map(function (p) {
        return (
          '<div class="enc-card">' +
            '<h4>工程' + p.step + '：' + esc(p.name) + ' <small style="color:#b45309;">（' + esc(p.point) + '）</small></h4>' +
            '<p style="font-size:0.88rem;">' + esc(p.detail) + '</p>' +
          '</div>'
        );
      }).join('');
    } else if (tabName === 'systems') {
      body.innerHTML = DATA.ENCYCLOPEDIA.systems.map(function (s) {
        return (
          '<div class="enc-card">' +
            '<h4>' + esc(s.name) + '</h4>' +
            '<p style="font-size:0.82rem;color:#2d6a4f;font-weight:700;margin-bottom:4px;">適地条件：' + esc(s.fit) + '</p>' +
            '<p style="font-size:0.84rem;margin-bottom:4px;"><strong>編成例：</strong>' + esc(s.combo) + '</p>' +
            '<p style="font-size:0.84rem;margin-bottom:3px;"><strong>長所：</strong>' + esc(s.merit) + '</p>' +
            '<p style="font-size:0.84rem;color:#991b1b;"><strong>注意点：</strong>' + esc(s.caution) + '</p>' +
          '</div>'
        );
      }).join('');
    } else if (tabName === 'machines') {
      var order = ['road', 'felling', 'yarding', 'hauling', 'processing'];
      body.innerHTML = order.map(function (k) {
        var meta = DATA.PROCESS_META[k];
        var rows = DATA.MACHINES[k].map(function (m) {
          var slopeStr = m.safeSlopeMax ? '〜' + m.safeSlopeMax + '°' : '〜' + m.idealSlopeMax + '°（限界' + m.hardSlopeMax + '°）';
          var rateStr = m.baseRate ? m.baseRate + ' m³/h' : '距離' + Math.round((1 - m.distMultiplier) * 100) + '%短縮';
          return (
            '<tr>' +
              '<td><strong>' + esc(m.name) + '</strong><span class="sys-sub">' + esc(m.description) + '</span></td>' +
              '<td>' + rateStr + '</td>' +
              '<td>' + yen(m.hourlyCost) + '</td>' +
              '<td>' + yen(m.mobilizationCost || 0) + '</td>' +
              '<td>' + slopeStr + '</td>' +
            '</tr>'
          );
        }).join('');
        return (
          '<h4 style="margin:10px 0 6px;color:#1b4332;">工程' + meta.stepNo + '：' + esc(meta.name) + '</h4>' +
          '<div class="table-wrap"><table class="result-table"><thead><tr><th>機械・方式</th><th>基準能力</th><th>損料/時</th><th>回送費</th><th>適正傾斜</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        );
      }).join('');
    } else {
      body.innerHTML = DATA.ENCYCLOPEDIA.metrics.map(function (m) {
        return (
          '<div class="enc-card">' +
            '<h4>' + esc(m.title) + '</h4>' +
            '<div class="enc-formula">' + esc(m.formula) + '</div>' +
            '<p style="font-size:0.86rem;">' + esc(m.desc) + '</p>' +
          '</div>'
        );
      }).join('');
    }
  }

  app.UI = {
    renderTerrainSvg: renderTerrainSvg,
    renderStageCards: renderStageCards,
    renderPlanView: renderPlanView,
    renderSimView: renderSimView,
    showEventModal: showEventModal,
    renderResultView: renderResultView,
    renderEncyclopediaTab: renderEncyclopediaTab
  };
})(typeof window !== 'undefined' ? window : globalThis);
