/**
 * 카구야의 빼빼로 — 화면 전환, 드래그, 타이머.
 *
 * 판정·점수·엔딩·저장값 규칙은 kaguyasPeperoRules.js(window.KaguyasPeperoRules)에 있다.
 * 흐름: 메인 메뉴 → (본 엔딩이 없으면 스토리) → 게임 → 결과창 → (못 본 엔딩이면 엔딩) → 메인 메뉴
 * 게임 중 새로고침하면 그 판은 사라지고 메인 메뉴부터 다시 시작한다(판 상태는 저장하지 않는다).
 */
(function () {
  'use strict';

  var R = window.KaguyasPeperoRules;
  if (!R) return;

  // ───────────── 이미지 교체 표 ─────────────
  // 경로를 넣으면 그 이미지를(image-rendering: pixelated), null 이거나 불러오지 못하면
  // X 표시 레터박스를 보여 준다. 경로는 HTML 문서 기준 상대 경로
  // (예: '../assets/image/kaguyasPepero/oven.png').
  var ASSETS = {
    '배경': null,
    '로고': null,
    '반죽 기계': null,
    '오븐': null,
    '오븐 칸': null,
    '초콜릿 통': null,
    '쟁반': null,
    '작업대': null,
    '카구야': null,
    '반죽': null,
    '막대': null,
    '스토리 장면': null,
    '엔딩 장면 (히든 2)': null,
    '엔딩 장면 (히든 1)': null,
    '엔딩 장면 (완벽)': null,
    '엔딩 장면 (성공)': null,
    '엔딩 장면 (실패)': null
  };

  // ───────────── 스토리·엔딩 대본 ─────────────
  // lines 의 각 줄은 문자열, 또는 { scene: 'ASSETS 이름', text: '대사' } (그 줄만 장면 교체).
  var SCRIPT = {
    story: {
      title: '[임시] 스토리',
      scene: '스토리 장면',
      lines: ['[임시] 스토리 대사 1', '[임시] 스토리 대사 2', '[임시] 스토리 대사 3']
    },
    hidden2: { title: '[임시] 엔딩 - 히든 2', scene: '엔딩 장면 (히든 2)', lines: ['[임시] 히든 엔딩 2 대사'] },
    hidden1: { title: '[임시] 엔딩 - 히든 1', scene: '엔딩 장면 (히든 1)', lines: ['[임시] 히든 엔딩 1 대사'] },
    perfect: { title: '[임시] 엔딩 - 완벽', scene: '엔딩 장면 (완벽)', lines: ['[임시] 완벽 엔딩 대사'] },
    success: { title: '[임시] 엔딩 - 성공', scene: '엔딩 장면 (성공)', lines: ['[임시] 성공 엔딩 대사'] },
    fail: { title: '[임시] 엔딩 - 실패', scene: '엔딩 장면 (실패)', lines: ['[임시] 실패 엔딩 대사'] }
  };

  // ───────────── 화면 배치(기준 672x378) ─────────────
  var STAGE_W = 672;
  var STAGE_H = 378;
  var STICK_W = 28;            // 막대 요소(누르는 영역) 너비. 보이는 몸통은 10px
  var STICK_H = 84;            // 막대 길이 = 초콜릿 깊이 계산의 기준
  var MAX_FRAME_MS = 100;      // 프레임 간격 상한(탭을 벗어난 동안 시간이 흐르지 않게)
  var POP_MS = 900;            // 판정 문구 표시 시간

  var OVEN_SLOT_X = [158, 222, 286];
  var OVEN_SLOT = { y: 96, w: 56, h: 96 };
  var BENCH = { x: 12, y: 256, w: 648, h: 108, stickTop: 268 };
  var AREA = {
    oven: { x: 146, y: 64, w: 208, h: 178 },
    choco: { x: 376, y: 62, w: 120, h: 180 },      // 통(376,124,120,118) + 위쪽 깊이 조절 구간
    tray: { x: 518, y: 64, w: 142, h: 178 },
    kaguya: { x: 600, y: 0, w: 72, h: 70 }          // 얼굴(622,3,44,44)보다 넉넉하게
  };
  var CHOCO_SURFACE_Y = 124;   // 통 윗면 = 초콜릿 수면

  var COLORS = { dough: [239, 220, 180], gold: [217, 162, 90], burnt: [74, 44, 28] };

  // ───────────── DOM ─────────────
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('kp-stage');
  var screens = { menu: $('scr-menu'), scene: $('scr-scene'), play: $('scr-play'), result: $('scr-result') };
  var stickLayer = $('stick-layer');
  var fxLayer = $('fx-layer');
  var ovenGauges = Array.prototype.slice.call(document.querySelectorAll('#scr-play .gauge-h'));
  var chocoFill = $('choco-fill');
  var kaguyaEl = $('kaguya');
  var portraitMq = window.matchMedia ? window.matchMedia('(orientation: portrait) and (pointer: coarse)') : null;

  var scale = 1;

  // ───────────── 배율 ─────────────
  function fitStage() {
    var w = window.innerWidth || STAGE_W;
    var h = window.innerHeight || STAGE_H;
    scale = Math.max(0.1, Math.min(w / STAGE_W, h / STAGE_H));
    stage.style.setProperty('--kp-scale', String(scale));
  }

  // 화면(client) 좌표 → 기준 좌표
  function toStage(clientX, clientY) {
    var rect = stage.getBoundingClientRect();
    return { x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale };
  }

  // ───────────── 레터박스 / 이미지 ─────────────
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function letterbox(label) {
    var box = document.createElement('div');
    box.className = 'lb';
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    [[0, 0, 100, 100], [100, 0, 0, 100]].forEach(function (p) {
      var line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', p[0]); line.setAttribute('y1', p[1]);
      line.setAttribute('x2', p[2]); line.setAttribute('y2', p[3]);
      svg.appendChild(line);
    });
    box.appendChild(svg);
    var tag = document.createElement('span');
    tag.className = 'lb-tag';
    tag.textContent = label;
    box.appendChild(tag);
    return box;
  }

  // el 안을 ASSETS[name] 이미지로 채운다. 없거나 실패하면 레터박스.
  function mountAsset(el, name, label) {
    el.textContent = '';
    var src = ASSETS[name];
    if (!src) {
      el.appendChild(letterbox(label || name));
      return;
    }
    var img = document.createElement('img');
    img.className = 'asset-img';
    img.alt = '';
    img.draggable = false;
    img.onerror = function () {
      if (img.parentNode === el) {
        el.textContent = '';
        el.appendChild(letterbox(label || name));
      }
    };
    img.src = src;
    el.appendChild(img);
  }

  function mountStaticAssets() {
    var slots = document.querySelectorAll('[data-asset]');
    for (var i = 0; i < slots.length; i++) {
      mountAsset(slots[i], slots[i].getAttribute('data-asset'), slots[i].getAttribute('data-label'));
    }
  }

  // ───────────── 본 엔딩 저장 ─────────────
  function storage() {
    try { return window.localStorage; } catch (e) { return null; }
  }
  // 저장이 막혀도 이번 방문 동안은 메모리에 기억한다.
  var seen = R.loadSeen(storage());

  function markSeen(id) {
    if (seen.indexOf(id) < 0) seen.push(id);
    R.saveSeen(storage(), seen);
  }

  // ───────────── 화면 전환 ─────────────
  function show(name) {
    for (var key in screens) screens[key].hidden = key !== name;
  }

  function showMenu() {
    var storyBtn = $('btn-story');
    storyBtn.hidden = seen.length === 0;
    $('menu-btns').classList.toggle('two', storyBtn.hidden);
    show('menu');
  }

  // ───────────── 스토리·엔딩 ─────────────
  var scene = null; // { script, index, done }

  function playScript(id, done) {
    scene = { script: SCRIPT[id], index: 0, done: done };
    $('scene-title').textContent = scene.script.title || '';
    show('scene');
    renderSceneLine();
  }

  function renderSceneLine() {
    var line = scene.script.lines[scene.index];
    var text = typeof line === 'string' ? line : line.text;
    var sceneName = (typeof line === 'object' && line.scene) || scene.script.scene;
    var slot = $('scene-slot');
    if (slot.getAttribute('data-asset') !== sceneName) {
      slot.setAttribute('data-asset', sceneName);
      mountAsset(slot, sceneName, sceneName);
    }
    $('scene-text').textContent = text;
  }

  function nextLine() {
    if (!scene) return;
    scene.index++;
    if (scene.index >= scene.script.lines.length) finishScene();
    else renderSceneLine();
  }

  function finishScene() {
    if (!scene) return;
    var done = scene.done;
    scene = null;
    done();
  }

  // ───────────── 게임 상태 ─────────────
  // stick.stage: 'dough' | 'baking' | 'baked' | 'dipped'
  // stick.place: { kind: 'bench' | 'oven', index }
  var game = null;
  var drag = null;
  var nextStickId = 1;

  function newGame() {
    stickLayer.textContent = '';
    fxLayer.textContent = '';
    $('tray-items').textContent = '';
    game = {
      elapsed: 0,
      bench: new Array(R.WORKBENCH_SLOTS).fill(null),
      oven: new Array(R.OVEN_SLOTS).fill(null),
      tray: [],       // R.scoreStick 결과
      eaten: 0,
      running: false,
      last: 0,
      raf: 0
    };
  }

  function startPlay() {
    newGame();
    layoutGauges();
    resetChocoGauge();
    show('play');
    updateHud();
    updateOvenGauges();
    game.running = true;
    game.last = performance.now();
    game.raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    if (!game || !game.running) return;
    var dt = Math.max(0, Math.min(MAX_FRAME_MS, now - game.last));
    game.last = now;
    // 세로 화면 안내가 떠 있는 동안은 멈춘다.
    if (portraitMq && portraitMq.matches) dt = 0;
    var sec = dt / 1000;
    game.elapsed += sec;
    for (var i = 0; i < game.oven.length; i++) {
      var s = game.oven[i];
      if (s && s.stage === 'baking' && s !== (drag && drag.stick)) {
        s.bake = Math.min(R.BAKE.max, s.bake + sec);
        paintStick(s);
      }
    }
    updateOvenGauges();
    if (game.elapsed >= R.GAME_SECONDS) {
      game.elapsed = R.GAME_SECONDS;
      updateHud();
      endGame();
      return;
    }
    updateHud();
    game.raf = requestAnimationFrame(tick);
  }

  function endGame() {
    game.running = false;
    cancelAnimationFrame(game.raf);
    // 들고 있던 막대는 세지 않는다.
    if (drag) {
      var d = drag;
      drag = null;
      try { d.stick.el.releasePointerCapture(d.pointerId); } catch (e) { /* 이미 풀림 */ }
      removeStickEl(d.stick);
    }
    kaguyaEl.classList.remove('hover');
    var result = R.summarize(game.tray, game.eaten);
    $('res-score').textContent = formatNumber(result.totalScore);
    $('res-tray').textContent = result.trayCount + '개';
    $('res-perfect').textContent = result.perfectCount + '개';
    $('res-eaten').textContent = result.eatenCount + '개';
    game.result = result;
    show('result');
  }

  function afterResult() {
    var result = game && game.result;
    game = null;
    var ending = result ? R.selectEnding(result, seen) : null;
    if (!ending) {
      showMenu();
      return;
    }
    // 시작하는 순간 본 것으로 저장한다(건너뛰어도 본 것).
    markSeen(ending);
    playScript(ending, showMenu);
  }

  // ───────────── HUD / 게이지 ─────────────
  function formatNumber(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function currentScore() {
    return R.totalScore(game.tray.map(function (t) { return t.total; }));
  }

  function updateHud() {
    var remain = Math.max(0, R.GAME_SECONDS - game.elapsed);
    var whole = Math.ceil(remain);
    $('hud-time').textContent = Math.floor(whole / 60) + ':' + ('0' + (whole % 60)).slice(-2);
    var fill = $('hud-time-fill');
    fill.style.width = (remain / R.GAME_SECONDS) * 100 + '%';
    fill.classList.toggle('low', remain <= 20);
    $('hud-score').textContent = formatNumber(currentScore());
    $('hud-done').textContent = game.tray.length + '개';
  }

  // 게이지 색 구간을 규칙 상수로 그린다.
  function layoutGauges() {
    var b = R.BAKE;
    var c = R.CHOCO;
    ovenGauges.forEach(function (g) {
      var ok = g.querySelector('.gz-ok');
      var bad = g.querySelector('.gz-bad');
      ok.style.left = (b.perfectStart / b.max) * 100 + '%';
      ok.style.width = ((b.perfectEnd - b.perfectStart) / b.max) * 100 + '%';
      bad.style.left = (b.perfectEnd / b.max) * 100 + '%';
      bad.style.width = ((b.max - b.perfectEnd) / b.max) * 100 + '%';
    });
    var v = document.querySelector('#scr-play .gauge-v');
    var vok = v.querySelector('.gz-ok');
    var vbad = v.querySelector('.gz-bad');
    vok.style.bottom = (c.perfectStart / c.max) * 100 + '%';
    vok.style.height = ((c.perfectEnd - c.perfectStart) / c.max) * 100 + '%';
    vbad.style.bottom = (c.perfectEnd / c.max) * 100 + '%';
    vbad.style.height = ((c.max - c.perfectEnd) / c.max) * 100 + '%';
  }

  function updateOvenGauges() {
    for (var i = 0; i < ovenGauges.length; i++) {
      var mark = ovenGauges[i].querySelector('.gauge-mark');
      var s = game.oven[i];
      if (!s || s.stage === 'dipped') {
        mark.hidden = true;
        continue;
      }
      mark.hidden = false;
      mark.style.left = (s.bake / R.BAKE.max) * 100 + '%';
    }
  }

  function setChocoGauge(depth) {
    chocoFill.style.bottom = (depth / R.CHOCO.max) * 100 + '%';
  }
  function resetChocoGauge() { setChocoGauge(0); }

  // ───────────── 막대 그리기 ─────────────
  function rgb(c) { return 'rgb(' + c.join(',') + ')'; }
  function mix(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    return rgb(a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }));
  }

  function stickColor(s) {
    if (s.stage === 'dough') return rgb(COLORS.dough);
    var b = R.BAKE;
    if (s.bake < b.perfectStart) return mix(COLORS.dough, COLORS.gold, s.bake / b.perfectStart);
    if (s.bake <= b.perfectEnd) return rgb(COLORS.gold);
    return mix(COLORS.gold, COLORS.burnt, (s.bake - b.perfectEnd) / (b.max - b.perfectEnd));
  }

  function createStickEl(s) {
    var el = document.createElement('div');
    el.className = 'stick';
    var body = document.createElement('div');
    body.className = 'stick-body';
    var choco = document.createElement('div');
    choco.className = 'stick-choco';
    el.appendChild(body);
    el.appendChild(choco);
    el.addEventListener('pointerdown', onStickDown);
    el.addEventListener('pointermove', onStickMove);
    el.addEventListener('pointerup', onStickUp);
    el.addEventListener('pointercancel', onStickCancel);
    el.addEventListener('lostpointercapture', onStickCancel);
    el._stick = s;
    s.el = el;
    s.body = body;
    s.choco = choco;
    s.assetName = '';
    stickLayer.appendChild(el);
    paintStick(s);
  }

  function paintStick(s) {
    var assetName = s.stage === 'dough' ? '반죽' : '막대';
    if (assetName !== s.assetName) {
      s.assetName = assetName;
      s.body.textContent = '';
      if (ASSETS[assetName]) mountAsset(s.body, assetName, assetName);
    }
    var color = stickColor(s);
    s.body.style.backgroundColor = color;
    // 이미지를 쓸 때는 탄 정도를 밝기로만 보여 준다.
    var burn = s.stage === 'dough' ? 0 : Math.max(0, (s.bake - R.BAKE.perfectEnd) / (R.BAKE.max - R.BAKE.perfectEnd));
    s.body.style.filter = s.body.firstChild ? 'brightness(' + (1 - burn * 0.6) + ')' : '';
    s.choco.style.height = (s.previewDepth != null ? s.previewDepth : s.depth) + '%';
  }

  function placeStickEl(s) {
    var p = s.place;
    var x, y;
    if (p.kind === 'bench') {
      var slotW = BENCH.w / R.WORKBENCH_SLOTS;
      x = BENCH.x + slotW * p.index + slotW / 2 - STICK_W / 2;
      y = BENCH.stickTop;
    } else {
      x = OVEN_SLOT_X[p.index] + OVEN_SLOT.w / 2 - STICK_W / 2;
      y = OVEN_SLOT.y + (OVEN_SLOT.h - STICK_H) / 2;
    }
    moveStickEl(s, x, y);
  }

  function moveStickEl(s, x, y) {
    s.x = x;
    s.y = y;
    s.el.style.left = x + 'px';
    s.el.style.top = y + 'px';
  }

  function removeStickEl(s) {
    if (s.el && s.el.parentNode) s.el.parentNode.removeChild(s.el);
  }

  function addTrayMini(score, depth) {
    var mini = document.createElement('div');
    mini.className = 'mini-stick';
    mini.style.backgroundColor = score.bake.grade === 'over' ? mix(COLORS.gold, COLORS.burnt, 0.7) : rgb(COLORS.gold);
    var c = document.createElement('i');
    c.style.height = depth + '%';
    mini.appendChild(c);
    $('tray-items').appendChild(mini);
  }

  function pop(text, x, y, kind) {
    var el = document.createElement('div');
    el.className = 'pop ' + (kind || '');
    el.textContent = text;
    el.style.left = Math.max(30, Math.min(STAGE_W - 30, x)) + 'px';
    el.style.top = Math.max(2, y) + 'px';
    fxLayer.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, POP_MS);
  }

  // ───────────── 반죽 기계 ─────────────
  function onMachine() {
    if (!game || !game.running) return;
    var idx = game.bench.indexOf(null);
    if (idx < 0) return; // 작업대가 꽉 차면 무시
    var s = { id: nextStickId++, stage: 'dough', bake: 0, depth: 0, previewDepth: null, place: { kind: 'bench', index: idx } };
    game.bench[idx] = s;
    createStickEl(s);
    placeStickEl(s);
  }

  // ───────────── 드래그 ─────────────
  function inRect(p, r) {
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }

  function hitTarget(p) {
    if (inRect(p, AREA.kaguya)) return { kind: 'kaguya' };
    if (inRect(p, AREA.oven)) {
      var idx = Math.floor((p.x - (OVEN_SLOT_X[0] - 4)) / 64);
      return { kind: 'oven', index: Math.max(0, Math.min(R.OVEN_SLOTS - 1, idx)) };
    }
    if (inRect(p, AREA.choco)) return { kind: 'choco' };
    if (inRect(p, AREA.tray)) return { kind: 'tray' };
    return null;
  }

  // 오븐에서 집는 순간 baked 로 바뀌므로, 규칙의 단계 이름은 그대로 쓴다.
  function ruleStage(s) { return s.stage === 'baking' ? 'baked' : s.stage; }

  function onStickDown(e) {
    if (!game || !game.running || drag) return;
    if (e.button != null && e.button > 0) return;
    var s = e.currentTarget._stick;
    if (!s) return;
    e.preventDefault();
    try { s.el.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    var p = toStage(e.clientX, e.clientY);
    var fromOven = s.place.kind === 'oven';
    if (fromOven && s.stage === 'baking') {
      // 집는 순간 굽기 판정 확정
      s.stage = 'baked';
      var j = R.judgeBake(s.bake);
      pop(j.label, s.x + STICK_W / 2, s.y - 16, j.grade);
    }
    drag = { stick: s, pointerId: e.pointerId, offX: p.x - s.x, offY: p.y - s.y, fromOven: fromOven };
    s.el.classList.add('dragging');
  }

  function onStickMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    var s = drag.stick;
    var p = toStage(e.clientX, e.clientY);
    moveStickEl(s, p.x - drag.offX, p.y - drag.offY);
    var target = hitTarget(p);
    kaguyaEl.classList.toggle('hover', !!target && target.kind === 'kaguya' && R.canDrop(ruleStage(s), 'kaguya'));
    if (s.stage === 'baked') {
      var depth = target && target.kind === 'choco' ? R.dipDepth(s.y + STICK_H, STICK_H, CHOCO_SURFACE_Y) : 0;
      s.previewDepth = depth;
      setChocoGauge(depth);
      paintStick(s);
    }
  }

  function onStickUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    var d = drag;
    drag = null;
    finishDrag(d, hitTarget(toStage(e.clientX, e.clientY)));
  }

  // pointercancel 또는 포인터 유실: 잘못 놓은 것과 같이 처리한다.
  function onStickCancel(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    var d = drag;
    drag = null;
    finishDrag(d, null);
  }

  function freePlace(s) {
    if (s.place.kind === 'bench') game.bench[s.place.index] = null;
    else game.oven[s.place.index] = null;
  }

  function finishDrag(d, target) {
    var s = d.stick;
    s.el.classList.remove('dragging');
    kaguyaEl.classList.remove('hover');
    try { s.el.releasePointerCapture(d.pointerId); } catch (e) { /* 이미 풀림 */ }
    var depth = s.previewDepth || 0;
    s.previewDepth = null;
    resetChocoGauge();
    var stageName = ruleStage(s);
    var cx = s.x + STICK_W / 2;

    if (target && R.canDrop(stageName, target.kind)) {
      if (target.kind === 'oven' && !game.oven[target.index]) {
        freePlace(s);
        s.stage = 'baking';
        s.bake = 0;
        s.place = { kind: 'oven', index: target.index };
        game.oven[target.index] = s;
        paintStick(s);
        placeStickEl(s);
        updateOvenGauges();
        return;
      }
      if (target.kind === 'choco' && depth > 0) {
        s.stage = 'dipped';
        s.depth = depth;
        var cj = R.judgeChoco(depth);
        pop(cj.label, cx, CHOCO_SURFACE_Y - 20, cj.grade);
        paintStick(s);
        returnHome(s, d.fromOven);
        return;
      }
      if (target.kind === 'tray') {
        freePlace(s);
        var score = R.scoreStick(s.bake, s.depth);
        game.tray.push(score);
        addTrayMini(score, s.depth);
        removeStickEl(s);
        pop((score.perfect ? '완벽! ' : '') + (score.total >= 0 ? '+' : '') + formatNumber(score.total),
          AREA.tray.x + AREA.tray.w / 2, AREA.tray.y + 4, score.perfect ? 'perfect' : (score.total < 0 ? 'over' : 'under'));
        updateHud();
        return;
      }
      if (target.kind === 'kaguya') {
        freePlace(s);
        game.eaten++;
        removeStickEl(s);
        pop('냠!', 640, 50, 'eat');
        return;
      }
    }
    paintStick(s);
    returnHome(s, d.fromOven);
  }

  // 잘못 놓았을 때 돌아갈 곳. 작업대에서 집었으면 원래 칸,
  // 오븐에서 집었으면 작업대 빈칸, 작업대가 꽉 찼으면 오븐 원래 칸(구운 막대는 계속 구워진다).
  function returnHome(s, fromOven) {
    if (fromOven && s.place.kind === 'oven') {
      var idx = game.bench.indexOf(null);
      if (idx >= 0) {
        game.oven[s.place.index] = null;
        s.place = { kind: 'bench', index: idx };
        game.bench[idx] = s;
      } else if (s.stage === 'baked') {
        s.stage = 'baking';
      }
    }
    placeStickEl(s);
    updateOvenGauges();
  }

  // ───────────── 이벤트 연결 ─────────────
  $('btn-start').addEventListener('click', function () {
    if (seen.length === 0) playScript('story', startPlay);
    else startPlay();
  });
  $('btn-story').addEventListener('click', function () { playScript('story', showMenu); });
  $('btn-back').addEventListener('click', function () { window.location.href = '/main'; });
  $('btn-skip').addEventListener('click', function (e) {
    e.stopPropagation();
    finishScene();
  });
  screens.scene.addEventListener('click', nextLine);
  $('btn-result-ok').addEventListener('click', afterResult);
  $('machine').addEventListener('click', onMachine);
  stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('keydown', function (e) {
    if (scene && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      nextLine();
    }
  });
  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', fitStage);

  fitStage();
  mountStaticAssets();
  showMenu();
})();
