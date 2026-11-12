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
    '로고': '../data/forEvent/kaguyasPepero/Img/Kaguya_pepero_LOGO.png',
    '반죽 기계': '../data/forEvent/kaguyasPepero/Img/dough_machine.png',
    '오븐': '../data/forEvent/kaguyasPepero/Img/oven.png',
    '오븐 칸': '../data/forEvent/kaguyasPepero/Img/oven_slot.png',
    '초콜릿 통': '../data/forEvent/kaguyasPepero/Img/choco_pot.png',
    '쟁반': '../data/forEvent/kaguyasPepero/Img/tray.png',
    '작업대': '../data/forEvent/kaguyasPepero/Img/workbench.png',
    '카구야': null, // 게임 화면 카구야는 아래 KAGUYA_FACES 의 표정 그림을 쓴다
    '반죽': null,
    '막대': null
  };
  // 게임 화면 카구야 표정. idle: 막대를 기다릴 때, eat: 막대를 입에 가져왔을 때·먹는 순간,
  // love: 먹은 뒤 하트와 함께(그 뒤 천천히 사라진다).
  var KAGUYA_FACES = {
    idle: '../data/forEvent/kaguyasPepero/Img/Kaguya_Idle.png',
    eat: '../data/forEvent/kaguyasPepero/Img/Kaguya_Eat.png',
    love: '../data/forEvent/kaguyasPepero/Img/Kaguya_Love.png'
  };
  // 스토리·엔딩의 장면 그림과 인물 표정 그림은 아래 대사 파일(JSON)의 scenes, characters 에서 정한다.

  // ───────────── 스토리·엔딩 대사 파일 ─────────────
  // 인트로·엔딩·히든 엔딩마다 JSON 파일 하나. 화자, 줄마다 표정·묘사·장면·등장인물을 파일에서 정한다.
  // 형식은 docs/kaguyas-pepero-dialogue.md, 해석은 kaguyasPeperoRules.js 의 normalizeDialogue.
  // 경로는 HTML 문서 기준(/kaguyas_pepero → /data/...).
  var DIALOGUE_FILES = {
    story: '../data/forEvent/kaguyasPepero/intro.json',
    success: '../data/forEvent/kaguyasPepero/endings/success.json',
    perfect: '../data/forEvent/kaguyasPepero/endings/perfect.json',
    fail: '../data/forEvent/kaguyasPepero/endings/fail.json',
    hidden1: '../data/forEvent/kaguyasPepero/hidden/hidden1.json',
    hidden2: '../data/forEvent/kaguyasPepero/hidden/hidden2.json'
  };
  // 파일을 못 불러왔을 때 대신 보여 줄 최소한의 대본(오류 없이 진행만 되게)
  var FALLBACK_DIALOGUE = {
    story: { title: '인트로', lines: ['…'] },
    success: { title: '엔딩 - 성공', lines: ['…'] },
    perfect: { title: '엔딩 - 완벽', lines: ['…'] },
    fail: { title: '엔딩 - 실패', lines: ['…'] },
    hidden1: { title: '히든 엔딩 1', lines: ['…'] },
    hidden2: { title: '히든 엔딩 2', lines: ['…'] }
  };

  // ───────────── 화면 배치(기준 672x378) ─────────────
  var STAGE_W = 672;
  var STAGE_H = 378;
  var STICK_W = 19;            // 막대 요소(누르는 영역) 너비. 보이는 몸통은 가운데 7px
  var STICK_L = 84;            // 막대 길이 = 초콜릿 깊이 계산의 기준
  var STICK_T = 7;             // 막대 굵기
  var STICK_SIZE = { length: STICK_L, width: STICK_T };
  var MAX_FRAME_MS = 100;      // 프레임 간격 상한(탭을 벗어난 동안 시간이 흐르지 않게)
  var POP_MS = 900;            // 판정 문구 표시 시간
  var RETURN_SEC = 0.22;       // 제자리로 돌아가는 애니메이션 시간
  var PILE_SEC = 0.32;         // 쟁반에 쌓이는 애니메이션 시간
  var DROP_SEC = 0.32;         // 반죽이 기계에서 작업대로 떨어지는 시간
  var SETTLE_SEC = 0.16;       // 아래 막대를 빼면 위 막대가 내려앉는 시간

  // 위쪽에 반죽 기계, 아래에 창 끝까지 이어지는 긴 책상이 있고 그 위에 오븐·초콜릿 통·스테인리스 판이 놓인다.
  // 그 사이는 막대를 흔들며 옮기는 빈 공간이다. 초콜릿 통 위쪽은 위에서 담글 수 있게 비워 둔다(오븐과 겹치지 않게).
  var FLOOR_Y = 338;           // 책상 윗면. 떨어지는 초콜릿·던진 막대가 여기서 멈춘다
  var MACHINE_CHUTE = { x: 76, y: 186 };              // 반죽이 나오는 곳(반죽 기계 아래 가운데)
  // 작업대: 반죽 기계 아래에서 오븐 아래까지 이어지는 긴 탁자. 아무 데나 놓을 수 있고 눕혀서 쌓인다.
  // 작업대 = 책상 전체. 막대는 책상 어디에든 눕혀 놓을 수 있다(초콜릿 통·스파클링 트레이·쟁반 자리만 피한다).
  var BENCH = { x: 0, y: 338, w: 824, h: 28, surfaceY: 338, minX: 44, maxX: 824 - 44 };
  var OVEN_SLOT_X = [212, 280, 348];
  var OVEN_SLOT = { y: 220, w: 56, h: 96, step: 68 };
  var POT = { x: 432, y: 214, w: 108, h: 128 };  // 책상 위에 올려 둔 통(CSS .choco 와 맞춘다)
  var SURFACE_Y = 214;         // 통 윗면 = 초콜릿 수면
  // 작업 공간 폭. 16:9 화면(672)보다 넓어서 빈 곳을 잡고 끌면 옆으로 움직인다(CSS .counter 폭과 맞춘다)
  var WORLD_W = 824;
  // 스파클링 트레이: 책상 위의 낮은 트레이(CSS .sprinkle-tray 와 맞춘다). 막대는 한 번에 하나만 눕는다.
  // 초콜릿 묻은 부분이 트레이 가운데(cx)에 오게 눕고, 막대가 알갱이에 살짝 묻히는 높이가 surfaceY.
  var SPR = { x: 568, y: 324, w: 104, h: 14, cx: 620, surfaceY: 330 };
  var SPRINKLE_COLORS = ['#ff6fa5', '#7fd6ff', '#ffe066', '#8ee08a', '#ffffff', '#c59bff'];
  var TAP = { ms: 320, px: 6 };   // 이보다 짧고 적게 움직이고 떼면 '톡 누름'(트레이 위 막대 뒤집기)
  // 책상에 눕힐 때 막대 가운데가 오면 안 되는 구간(그 물건과 겹치지 않게 옆으로 비킨다)
  var BENCH_BLOCKED = [
    { from: 432 - 30, to: 540 + 30 },   // 초콜릿 통
    { from: 568 - 30, to: 672 + 30 },   // 스파클링 트레이
    { from: 700 - 30, to: 824 }         // 쟁반
  ];
  var TRAY = { x: 700, y: 333, w: 112, h: 5 };    // 책상 끝의 스테인리스 판(CSS .tray 와 맞춘다)
  // 놓기 판정 구역. 겹치는 곳은 hitTarget 의 순서대로(오븐이 작업대보다 먼저) 고른다.
  var AREA = {
    bench: { x: 0, y: 196, w: 424, h: 182 },   // 작업대 + 위로 쌓이는 자리
    oven: { x: 188, y: 150, w: 236, h: 190 },  // 책상 위 오븐 + 위쪽 여유(막대가 손 아래로 매달리므로 손은 오븐보다 조금 위에 있다)
    choco: { x: 426, y: 40, w: 122, h: 338 },  // 통 + 위쪽 깊이 조절 구간
    sprinkle: { x: 554, y: 150, w: 134, h: 228 }, // 스파클링 트레이 + 위쪽(막대가 손 아래로 매달리므로)
    tray: { x: 694, y: 0, w: 130, h: 378 }     // 쟁반 + 위로 쌓이는 자리
  };
  // 들고 있는 막대가 뚫지 못하는 물건(moveHeld). 통은 벽만(위가 열려 있어 담글 수 있다), 바닥은 책상 윗면.
  var POT_WALL = 6;
  var SOLIDS = [
    { x: -2000, y: 338, w: 5000, h: 400 },                                  // 책상
    { x: POT.x, y: SURFACE_Y, w: POT_WALL, h: 338 - SURFACE_Y },            // 초콜릿 통 왼쪽 벽
    { x: POT.x + POT.w - POT_WALL, y: SURFACE_Y, w: POT_WALL, h: 338 - SURFACE_Y }, // 오른쪽 벽
    { x: SPR.x - 3, y: SPR.y + 3, w: SPR.w + 6, h: SPR.h - 3 },             // 스파클링 트레이(살짝 파묻힌다)
    { x: TRAY.x, y: TRAY.y, w: TRAY.w, h: TRAY.h }                          // 쟁반
  ];
  // 카메라: 막대를 들고 창 가장자리 가까이 가면 그쪽으로 저절로 움직인다
  var EDGE_SCROLL = { zone: 44, speed: 420 };
  // 카구야 얼굴(보이는 자리)과 먹이기 판정(조금 넉넉하게)
  // 먹을 수 있는 막대(구운 뒤부터)를 들고 있는 동안 나타난다.
  // 카구야는 창 오른쪽 끝에 붙어 있어서 x 는 fitStage 가 창 폭에 맞춰 옮긴다(KAGUYA_BASE 는 16:9 화면 기준).
  var KAGUYA_BASE = { x: 601, mouthX: 642 }; // mouthX: Eat 그림을 창 끝에 붙이려고 6px 민 만큼 입 위치도 옮겼다
  var sideX = 0;               // 16:9 화면 양옆으로 남는 창의 폭(기준 px). fitStage 가 정한다
  var camX = 0;                // 작업 공간이 왼쪽으로 밀려난 거리(기준 px). 0 이면 맨 왼쪽
  var KAGUYA = { x: 601, y: 16, w: 70, h: 70, pad: 8, mouthX: 642, mouthY: 62 };
  // 쟁반 더미: 막대를 눕혀서 위로 쌓는다
  var PILE = { cx: 756, baseY: 333, step: STICK_T + 1, jitterX: 5, jitterA: 0.06, topY: 104 };
  var DRIP = { seconds: 2.4, interval: 0.16 }; // 갓 묻힌 막대에서 초콜릿이 떨어지는 시간·간격
  // 던지기: 손을 이 속도(px/s) 이상으로 움직이며 놓으면 막대가 날아간다.
  // 날아가다 오븐 빈 칸·쟁반·카구야에 닿으면 거기 들어가고, 작업대나 바닥에 떨어지면 작업대에 눕는다.
  var FLING = { minSpeed: 520, maxSpeed: 1600, gravity: 1300, bounce: 0.45, spinDrag: 0.6, maxSec: 3 };
  var READY = { waitMs: 1200, goMs: 600 }; // 플레이 시작 전 "준비…" 시간과 "시작!" 이 떠 있는 시간
  var ENDLESS_PILE_MAX = 30;  // 무한 모드에서 쟁반에 그려 둘 막대 수(끝없이 쌓여도 느려지지 않게)
  var ENDLESS_OVER_SEC = 0.9;  // 마지막 실수 뒤 결과 화면까지 기다리는 시간
  // 한 판의 실제 시간 상한(일시정지 포함). 서버는 시작한 지 24시간이 지난 판을 받지 않으므로
  // (worker/favoritesShareWorker.js 의 PEPERO_RUN_TTL_MS) 요청이 오가는 몫으로 1분 일찍 판을 끝낸다.
  var RUN_WALL_LIMIT_MS = 24 * 3600000 - 60000;

  var COLORS = { dough: [239, 220, 180], gold: [217, 162, 90], burnt: [74, 44, 28] };
  var FX_COLORS = {
    choco: '#5b3020', chocoHi: '#7a4630', steam: 'rgba(120,112,104,0.4)', smoke: 'rgba(80,70,60,0.75)',
    spark: '#f0a93a', sparkHi: '#ffd36b', crumb: '#d9a25a', crumbDark: '#8a5a30', dough: '#d9bf8a'
  };

  // ───────────── DOM ─────────────
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('kp-stage');
  var screens = { menu: $('scr-menu'), story: $('scr-story'), ranking: $('scr-ranking'), settings: $('scr-settings'), scene: $('scr-scene'), play: $('scr-play'), result: $('scr-result') };
  var Ranking = window.KaguyasPeperoRanking;
  var stickLayer = $('stick-layer');
  var potEl = document.querySelector('#scr-play .slot.choco');
  var pileLayer = $('pile-layer');
  var fxLayer = $('fx-layer');
  var fxCanvas = $('fx-canvas');
  var fx = fxCanvas.getContext ? fxCanvas.getContext('2d') : null;
  var ovenGauges = Array.prototype.slice.call(document.querySelectorAll('#scr-play .gauge-h'));
  var ovenSlots = Array.prototype.slice.call(document.querySelectorAll('#scr-play .oven-slot'));
  var chocoGauge = $('choco-gauge');
  var chocoFill = $('choco-fill');
  var kaguyaEl = $('kaguya');
  var machineEl = $('machine');
  var doughGaugeEl = $('dough-gauge');
  var doughFillEl = $('dough-fill');
  var doughLabelEl = $('dough-label');
  var doughCells = [];
  var hudEl = $('hud');
  var heartsEl = $('hud-hearts');
  var readyEl = $('play-ready');
  var worldEl = $('play-world');
  var sprGaugeEl = $('sprinkle-gauge');
  var sprCellEls = { a: $('spr-a'), b: $('spr-b') };
  var portraitMq = window.matchMedia ? window.matchMedia('(orientation: portrait) and (pointer: coarse)') : null;

  var scale = 1;

  // ───────────── 배율 ─────────────
  function fitStage() {
    var w = window.innerWidth || STAGE_W;
    var h = window.innerHeight || STAGE_H;
    scale = Math.max(0.1, Math.min(w / STAGE_W, h / STAGE_H));
    // 게임 화면 밖의 로딩 화면도 같은 배율을 쓰므로 문서 전체에 건다
    document.documentElement.style.setProperty('--kp-scale', String(scale));
    // 16:9 화면 밖으로 남는 창의 폭과 높이(기준 px). 배경과 무늬를 이만큼 넓혀 창을 다 채운다.
    // 소수점 반올림으로 가장자리에 틈이 생기지 않게 1px 더 넓힌다
    var extraX = (w / scale - STAGE_W) / 2 + 1;
    var extraY = (h / scale - STAGE_H) / 2 + 1;
    stage.style.setProperty('--kp-extra-x', extraX + 'px');
    stage.style.setProperty('--kp-extra-y', extraY + 'px');
    sideX = extraX;
    // 효과 캔버스는 보이는 창 폭만큼(카메라를 따라 움직인다)
    fxCanvas.width = Math.ceil(STAGE_W + 2 * sideX);
    fxCanvas.style.width = fxCanvas.width + 'px';
    setCamera(camX);
    buildPattern(STAGE_W + PATTERN_TILE + 2 * extraX, STAGE_H + PATTERN_TILE + 2 * extraY);
  }

  // ───────────── 카메라(작업 공간 옆으로 움직이기) ─────────────
  // 창에 보이는 작업 공간은 x = camX - sideX 부터 camX + STAGE_W + sideX 까지.
  // 창이 충분히 넓으면 움직이지 않는다.
  function camMax() { return Math.max(0, WORLD_W - STAGE_W - sideX); }
  function setCamera(x) {
    camX = clamp(x, 0, camMax());
    worldEl.style.transform = camX ? 'translateX(' + (-camX) + 'px)' : '';
    // 카구야는 작업 공간 안에 있지만 언제나 창 오른쪽 끝에 붙어 있다
    KAGUYA.x = KAGUYA_BASE.x + sideX + camX;
    KAGUYA.mouthX = KAGUYA_BASE.mouthX + sideX + camX;
    kaguyaEl.style.left = KAGUYA.x + 'px';
    fxCanvas.style.left = (camX - sideX) + 'px';
  }

  // ───────────── 메뉴 빼빼로 무늬 ─────────────
  // 한 칸(72x72)에 초코·딸기 막대를 하나씩 놓아 w x h 를 채운다. 몇 개는 따로 그려 한 바퀴씩 돌린다.
  // 도는 막대는 멈춰 있을 때 다른 막대와 똑같이 보여서, 무늬가 한 칸 되돌아가도 티가 나지 않는다.
  var PATTERN_TILE = 72;
  var PATTERN_SPIN_RATE = 1 / 8;  // 도는 막대의 비율
  var PATTERN_SPIN_BOX = 40;      // 도는 막대를 담는 칸(돌아도 잘리지 않는 크기)
  var patternSize = '';

  function patternStick(kind, x, y) {
    var use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', '#kp-stick-' + kind);
    use.setAttribute('x', x);
    use.setAttribute('y', y);
    return use;
  }

  function patternSpin(kind, x, y) {
    var box = PATTERN_SPIN_BOX;
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'pattern-spin' + (Math.random() < 0.5 ? ' late' : ''));
    svg.setAttribute('width', box);
    svg.setAttribute('height', box);
    svg.setAttribute('viewBox', [-box / 2, -box / 2, box, box].join(' '));
    svg.style.left = x - box / 2 + 'px';
    svg.style.top = y - box / 2 + 'px';
    // 무늬 3칸 중 몇 칸째에 돌지 나눠서 한꺼번에 돌지 않게 한다
    svg.style.animationDelay = 'calc(var(--kp-pattern-sec) * -' + Math.floor(Math.random() * 3) + ')';
    svg.appendChild(patternStick(kind, 0, 0));
    return svg;
  }

  function buildPattern(w, h) {
    var size = w + 'x' + h;
    if (size === patternSize) return;
    patternSize = size;
    var still = $('pattern-static');
    var spins = $('pattern-spins');
    still.textContent = '';
    spins.textContent = '';
    function place(kind, x, y) {
      if (Math.random() < PATTERN_SPIN_RATE) spins.appendChild(patternSpin(kind, x, y));
      else still.appendChild(patternStick(kind, x, y));
    }
    for (var y = 0; y < h; y += PATTERN_TILE) {
      for (var x = 0; x < w; x += PATTERN_TILE) {
        place('choco', x + 21, y + 21);
        place('berry', x + 57, y + 57);
      }
    }
    // 흐름과 돌기가 같이 시작해야 멈춘 순간에 무늬가 되돌아간다
    var el = $('menu-pattern');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  }

  // 화면(client) 좌표 → 기준 좌표
  function toStage(clientX, clientY) {
    var rect = stage.getBoundingClientRect();
    return { x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale };
  }
  // 화면(client) 좌표 → 작업 공간 좌표(게임 판정은 모두 이 좌표를 쓴다)
  function toWorld(clientX, clientY) {
    var p = toStage(clientX, clientY);
    return { x: p.x + camX, y: p.y };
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
    mountImage(el, ASSETS[name], label || name);
  }

  // el 안을 src 이미지로 채운다. src 가 없거나 불러오지 못하면 label 을 단 레터박스.
  function mountImage(el, src, label) {
    el.textContent = '';
    if (!src) {
      el.appendChild(letterbox(label));
      return;
    }
    var img = document.createElement('img');
    img.className = 'asset-img';
    img.alt = '';
    img.draggable = false;
    img.onerror = function () {
      if (img.parentNode === el) {
        el.textContent = '';
        el.appendChild(letterbox(label));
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

  // [테스트용] true 면 스토리 다시보기에서 인트로와 모든 엔딩을 본 적 없어도 바로 열어 준다.
  // 저장된 본 엔딩 기록과 엔딩 판정에는 손대지 않는다. 정식 공개 전에 false 로 되돌린다.
  var TEST_UNLOCK_ALL_STORIES = false;

  function markSeen(id) {
    if (seen.indexOf(id) < 0) seen.push(id);
    R.saveSeen(storage(), seen);
  }

  // ───────────── 볼륨 설정 ─────────────
  // 설정 화면에서 음악·효과음을 0~100% 로 정한다. 각 소리의 기본 음량에 이 비율을 곱한다.
  var VOLUME_KEY = 'kaguyasPepero.volume';
  var volumeLevel = { music: 100, sfx: 100 };

  function clampLevel(v) {
    v = Math.round(Number(v));
    return isFinite(v) ? Math.max(0, Math.min(100, v)) : 100;
  }
  (function loadVolume() {
    var s = storage();
    if (!s) return;
    try {
      var saved = JSON.parse(s.getItem(VOLUME_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if ('music' in saved) volumeLevel.music = clampLevel(saved.music);
        if ('sfx' in saved) volumeLevel.sfx = clampLevel(saved.sfx);
      }
    } catch (e) { /* 저장값이 깨졌으면 기본값으로 */ }
  })();
  function saveVolume() {
    var s = storage();
    if (!s) return;
    try { s.setItem(VOLUME_KEY, JSON.stringify(volumeLevel)); } catch (e) { /* 이번 방문 동안만 기억한다 */ }
  }

  // ───────────── 음악 페이드 ─────────────
  // 모든 배경음악은 켤 때 0 에서 정해진 음량까지 서서히 커지고, 끌 때 서서히 작아진 뒤 멈춘다.
  // 탭이 백그라운드여도 타이머 간격과 무관하게 정해진 시간 안에 끝나도록 경과 시간으로 계산한다.
  var FADE_IN_MS = 1200;
  var FADE_OUT_MS = 800;
  var FADE_STEP_MS = 30;

  function makeMusic(el, baseVolume) {
    var timer = null;
    var fadingOut = false;
    el.volume = 0;

    // 목표 음량 = 곡마다 정한 기본 음량 × 설정의 음악 볼륨
    function volume() {
      return baseVolume * volumeLevel.music / 100;
    }

    function stopFade() {
      if (timer) clearInterval(timer);
      timer = null;
    }

    function fadeTo(target, ms, onDone) {
      stopFade();
      var from = el.volume;
      var started = Date.now();
      if (from === target) { if (onDone) onDone(); return; }
      timer = setInterval(function () {
        var t = Math.min(1, (Date.now() - started) / ms);
        el.volume = Math.max(0, Math.min(1, from + (target - from) * t));
        if (t >= 1) {
          stopFade();
          if (onDone) onDone();
        }
      }, FADE_STEP_MS);
    }

    return {
      el: el,
      // fromStart 면 곡 처음부터, 아니면 멈춘 곳부터 이어서 서서히 켠다.
      fadeIn: function (fromStart) {
        if (fromStart) {
          stopFade();
          el.volume = 0;
          el.currentTime = 0;
        }
        fadingOut = false;
        if (el.paused) {
          stopFade();
          el.volume = 0;
          var playing = el.play();
          if (playing && playing.catch) playing.catch(function () { /* 입력을 기다리거나 소리 없이 계속 */ });
        }
        fadeTo(volume(), FADE_IN_MS);
      },
      // 설정에서 볼륨을 바꾸면 재생 중인 곡에 바로 반영한다(꺼지는 중인 곡은 그대로 꺼진다).
      applyVolume: function () {
        if (el.paused || fadingOut) return;
        stopFade();
        el.volume = volume();
      },
      // 서서히 줄인 뒤 멈춘다. 이미 멈춰 있으면 아무것도 하지 않는다.
      fadeOut: function () {
        if (el.paused) { stopFade(); return; }
        if (fadingOut) return;
        fadingOut = true;
        fadeTo(0, FADE_OUT_MS, function () {
          fadingOut = false;
          el.pause();
        });
      }
    };
  }

  // ───────────── 메인 메뉴 음악 ─────────────
  // 메뉴와 스토리 다시보기, 랭킹에서만 나오고, 돌아오면 멈춘 곳부터 이어서 나온다.
  // 브라우저가 사용자 입력 전의 소리 재생을 막으므로, 막혔다면 첫 입력 때 다시 튼다.
  var bgm = $('kp-bgm');
  var menuMusic = makeMusic(bgm, 0.1);
  var bgmWanted = false;

  function playBgm() {
    if (!bgmWanted) return;
    menuMusic.fadeIn(false);
  }
  ['pointerdown', 'keydown'].forEach(function (type) {
    window.addEventListener(type, playBgm, true);
  });

  // ───────────── 게임 플레이 음악 ─────────────
  // 플레이 화면에서만 나온다. 새 판은 처음부터, 일시정지에서 돌아오면 멈춘 곳부터 이어서 나온다.
  var playMusic = makeMusic($('kp-play-bgm'), 0.06);

  function startPlayMusic(fromStart) {
    playMusic.fadeIn(fromStart);
  }

  // ───────────── 인트로 음악 ─────────────
  // 인트로(처음 시작할 때와 스토리 다시보기 모두)가 재생되는 동안에만 나오고, 매번 처음부터 시작한다.
  var introMusic = makeMusic($('kp-intro-bgm'), 0.1);

  // ───────────── 효과음 ─────────────
  // 여러 막대가 거의 동시에 다 구워져도 소리가 끊기지 않도록 매번 복제해서 튼다.
  var sfxOven = $('kp-sfx-oven');
  var SFX_VOLUME = 0.2;

  function playSfx(el) {
    if (!el) return;
    var a = el.cloneNode();
    a.volume = SFX_VOLUME * volumeLevel.sfx / 100;
    if (a.volume <= 0) return;
    var playing = a.play();
    if (playing && playing.catch) playing.catch(function () { /* 재생이 막혀도 게임은 계속 */ });
  }

  // ───────────── 화면 전환 ─────────────
  function show(name) {
    for (var key in screens) screens[key].hidden = key !== name;
    bgmWanted = name === 'menu' || name === 'story' || name === 'ranking' || name === 'settings';
    if (bgmWanted) playBgm();
    else menuMusic.fadeOut();
    if (name === 'play') startPlayMusic(true);
    else playMusic.fadeOut();
    // playScript 가 scene 을 먼저 정한 뒤 show('scene') 을 부른다.
    if (name === 'scene' && scene && scene.id === 'story') introMusic.fadeIn(true);
    else introMusic.fadeOut();
  }

  function showMenu() {
    $('btn-story').hidden = !TEST_UNLOCK_ALL_STORIES && seen.length === 0;
    $('btn-endless').hidden = !R.isEndlessUnlocked(seen);
    show('menu');
  }

  // ───────────── 스토리·엔딩 ─────────────
  // 대사 파일은 페이지를 열 때 미리 불러 두고, 고친 내용이 바로 보이도록 매번 서버에 확인한다(no-cache).
  var dialogues = {};
  function loadDialogue(id) {
    if (!dialogues[id]) {
      dialogues[id] = fetch(DIALOGUE_FILES[id], { cache: 'no-cache' })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status + ' ' + DIALOGUE_FILES[id]);
          return r.json();
        })
        .then(function (json) {
          var d = R.normalizeDialogue(json);
          // 파일을 고치다 생긴 실수(없는 화자·표정 등)를 콘솔에서 바로 볼 수 있게 남긴다.
          if (d.warnings.length) console.warn('[kaguyasPepero] ' + DIALOGUE_FILES[id] + '\n' + d.warnings.join('\n'));
          return d;
        })
        .catch(function (err) {
          console.warn('[kaguyasPepero] 대사 파일을 못 불러와 기본 대본으로 진행합니다:', err && err.message);
          return R.normalizeDialogue(FALLBACK_DIALOGUE[id]);
        });
    }
    return dialogues[id];
  }

  var scene = null; // { id, dlg, index, done }
  var castEl = $('scene-cast');

  // 스토리 다시보기 목록. 인트로는 언제나, 엔딩은 본 것만 고를 수 있고 못 본 엔딩은 이름을 가린다.
  // 아직 열리지 않은 엔딩은 본 적이 없으면 목록에 나오지 않는다.
  var STORY_LIST = [
    { id: 'story', label: '인트로' },
    { id: 'fail', label: '엔딩: 실패' },
    { id: 'success', label: '엔딩: 성공' },
    { id: 'perfect', label: '엔딩: 완벽' },
    { id: 'hidden1', label: '히든 엔딩 1' },
    { id: 'hidden2', label: '히든 엔딩 2' }
  ];

  function showStoryList() {
    var list = $('story-list');
    list.textContent = '';
    STORY_LIST.forEach(function (item) {
      var open = TEST_UNLOCK_ALL_STORIES || item.id === 'story' || seen.indexOf(item.id) >= 0;
      if (!open && !R.isEndingUnlocked(item.id, seen)) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'px-btn story-item';
      btn.textContent = open ? item.label : '???';
      btn.disabled = !open;
      if (open) btn.addEventListener('click', function () { playScript(item.id, showStoryList); });
      else btn.setAttribute('aria-label', '아직 보지 못한 엔딩');
      list.appendChild(btn);
    });
    show('story');
  }

  function playScript(id, done) {
    scene = { id: id, dlg: null, index: 0, done: done };
    castEl.textContent = '';
    $('scene-title').textContent = '';
    $('scene-name').hidden = true;
    stopTyping();
    $('scene-text').textContent = '';
    show('scene');
    var mine = scene;
    loadDialogue(id).then(function (dlg) {
      if (scene !== mine) return; // 그새 건너뛰었다
      $('scene-title').textContent = dlg.title;
      // 로딩 화면에서 이미 다 받아 두었으면 바로 넘어간다. 그때 다 못 받았으면 조금 더 기다린다.
      return preloadDialogueImages(dlg, 3000).then(function () {
        if (scene !== mine) return;
        scene.dlg = dlg;
        if (!dlg.lines.length) finishScene();
        else renderSceneLine();
      });
    });
  }

  function renderSceneLine() {
    var dlg = scene.dlg;
    var line = dlg.lines[scene.index];
    // 장면
    var slot = $('scene-slot');
    var sceneKey = line.scene == null ? '' : line.scene;
    // 대본의 첫 장면은 바로 깔고, 그 뒤로 장면이 바뀌면 이전 배경 위에 새 배경을 서서히 겹친다.
    if (slot.getAttribute('data-scene') !== sceneKey || !slot.firstChild || !scene.bgShown) {
      slot.setAttribute('data-scene', sceneKey);
      swapPortrait(slot, sceneKey ? dlg.scenes[sceneKey] : null, sceneKey || dlg.title || '장면',
        !scene.bgShown, SCENE_FADE_MS);
      scene.bgShown = true;
    }
    // 등장인물(표정 그림): 말하는 인물은 밝게, 나머지는 어둡게
    // 새로 나오는 인물은 한꺼번에 튀어나오지 않고 cast 순서대로 PORTRAIT_STAGGER_MS 씩 늦게 뒤에서 올라온다.
    var keep = {};
    var entering = 0;
    line.cast.forEach(function (c) {
      keep[c.id] = true;
      var el = castEl.querySelector('[data-id="' + c.id + '"]');
      var wait = 0;
      var isNew = !el;
      if (isNew) {
        el = document.createElement('div');
        el.className = 'portrait';
        el.setAttribute('data-id', c.id);
        var body = document.createElement('div');
        body.className = 'portrait-body';
        var fx = document.createElement('div');
        fx.className = 'portrait-fx';
        el.appendChild(body);
        el.appendChild(fx);
        wait = entering++ * PORTRAIT_STAGGER_MS;
        // className 은 줄마다 다시 쓰므로 등장 애니메이션은 인라인으로 걸고, 끝나면 지운다.
        // 그림이 디코드되기 전에 등장을 시작하면 빈 칸이 올라오다 그림이 툭 튀어나오므로,
        // 그림이 붙는 순간(swapPortrait 의 reveal)에 남은 대기 시간만큼 늦춰 등장시킨다.
        el.style.opacity = '0';
        el._onShown = (function (el, wait, bornAt) {
          return function () {
            el.style.opacity = '';
            el.style.animation = 'kp-portrait-in ' + PORTRAIT_IN_MS + 'ms ease-out ' +
              Math.max(0, wait - (Date.now() - bornAt)) + 'ms both';
          };
        })(el, wait, Date.now());
        el.addEventListener('animationend', function (e) {
          if (e.target === e.currentTarget && e.animationName === 'kp-portrait-in') e.currentTarget.style.animation = '';
        });
        castEl.appendChild(el);
      }
      el.className = 'portrait pos-' + c.position + (c.speaking ? ' speaking' : ' dim');
      var key = c.id + '|' + c.expression;
      if (el.getAttribute('data-key') !== key) {
        el.setAttribute('data-key', key);
        var who = dlg.characters[c.id] || {};
        var src = who.expressions && c.expression != null ? who.expressions[c.expression] : null;
        // 처음 나올 때는 등장 애니메이션이 있으니 바로 붙이고, 표정이 바뀔 때만 겹쳐서 서서히 바꾼다.
        swapPortrait(el.firstChild, src, (who.name || c.id) + (c.expression ? '\n(' + c.expression + ')' : ''), isNew);
      }
      playEmotes(el, c, wait);
    });
    playScreenEffects(line.screen);
    Array.prototype.slice.call(castEl.children).forEach(function (el) {
      if (el.classList.contains('leaving')) return;
      if (!keep[el.getAttribute('data-id')]) leavePortrait(el);
    });
    // 이름표·대사(묘사 칸은 이름표 없이 흐린 글씨)
    var nameEl = $('scene-name');
    nameEl.hidden = !line.name;
    nameEl.textContent = line.name;
    nameEl.style.setProperty('--name-color', line.color || '');
    var textEl = $('scene-text');
    textEl.classList.toggle('is-desc', line.kind === 'description');
    startTyping(line.text);
  }

  // ───────────── 한 글자씩 나오는 대사 ─────────────
  // 글자가 나오는 동안 ▼ 는 숨기고, 그사이 클릭·Enter 를 누르면 그 줄을 한 번에 다 보여 준다.
  var TYPE_MS = 40; // 한 글자 간격
  var typing = null; // { chars, shown, timer }

  function startTyping(text) {
    stopTyping();
    var textEl = $('scene-text');
    var chars = Array.from(text || ''); // 이모지처럼 두 칸짜리 글자도 한 글자로
    if (!chars.length) { textEl.textContent = ''; return; }
    textEl.textContent = '';
    typing = { chars: chars, shown: 0, timer: 0 };
    $('scene-next').hidden = true;
    typing.timer = setInterval(function () {
      typing.shown++;
      textEl.textContent = typing.chars.slice(0, typing.shown).join('');
      if (typing.shown >= typing.chars.length) completeTyping();
    }, TYPE_MS);
  }

  // 지금 줄을 끝까지 보여 준다. 글자가 나오던 중이었으면 true.
  function completeTyping() {
    if (!typing) return false;
    var t = typing;
    stopTyping();
    $('scene-text').textContent = t.chars.join('');
    return t.shown < t.chars.length;
  }

  function stopTyping() {
    if (typing) clearInterval(typing.timer);
    typing = null;
    $('scene-next').hidden = false;
  }

  // ───────────── 감정 연출 ─────────────
  // 움직임은 표정 그림(.portrait-body)에 CSS 애니메이션으로, 파티클·말풍선은 얼굴 위치(face)에서 나온다.
  var PORTRAIT_W = 270; // .portrait 크기(kaguyas-pepero-page.css)와 같아야 한다
  var PORTRAIT_H = 236;
  var MOTION_EMOTES = ['shake', 'bounce', 'jump', 'nod', 'tremble'];
  // 인물 등장·표정 전환. 시간을 바꾸면 kaguyas-pepero-page.css 의 .portrait-body > .pl 전환 시간도 같이 바꾼다.
  var PORTRAIT_IN_MS = 520;      // 뒤에서 올라오며 나타나는 시간
  var PORTRAIT_STAGGER_MS = 220; // 여러 명이 한 줄에서 새로 나올 때 사이 간격
  var PORTRAIT_OUT_MS = 360;     // 퇴장할 때 내려가며 사라지는 시간
  var EXPR_FADE_MS = 320;        // 표정이 겹쳐 바뀌는 시간
  var SCENE_FADE_MS = 700;       // 이야기 장면 배경이 겹쳐 바뀌는 시간(CSS #scene-slot > .pl 과 같게)

  // 퇴장: 갑자기 지우지 않고 등장의 반대로 살짝 내려가며 사라진다. data-id 를 떼어 두어서
  // 사라지는 동안 같은 인물이 다시 나오면 새 칸으로 등장한다.
  function leavePortrait(el) {
    el.classList.add('leaving');
    el.removeAttribute('data-id');
    el.style.animation = 'kp-portrait-out ' + PORTRAIT_OUT_MS + 'ms ease-in both';
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, PORTRAIT_OUT_MS);
  }

  // 표정 그림을 바꾼다. 새 그림을 다 불러오고 디코드까지 끝낸 뒤에 위에 겹쳐 서서히 드러낸다.
  // 이전 그림은 새 그림이 완전히 드러날 때까지 그대로 두었다가 지운다. 둘을 동시에 흐리게 하면
  // 전환 중간에 인물이 반쯤 비쳐 보이기 때문이다. 그림을 불러오는 동안에도 이전 표정이 남아 있다.
  // 이야기 장면 배경도 같은 방식으로 바꾼다(fadeMs 로 더 천천히).
  function swapPortrait(body, src, label, instant, fadeMs) {
    var fade = fadeMs || EXPR_FADE_MS;
    var old = Array.prototype.slice.call(body.children);
    var next = src ? document.createElement('img') : letterbox(label);
    if (src) {
      next.className = 'asset-img';
      next.alt = '';
      next.draggable = false;
    }
    next.classList.add('pl');
    body._next = next;

    function reveal(layer) {
      if (body._next !== next) return; // 그새 다음 표정으로 넘어갔다
      if (layer !== next) { // 그림을 못 불러와 레터박스로 대신한다
        if (next.parentNode === body) body.removeChild(next);
        layer.classList.add('pl');
        next = body._next = layer;
      }
      if (next.parentNode !== body) body.appendChild(next);
      // 막 등장한 인물이면 그림이 붙은 지금 등장 애니메이션을 시작한다(renderSceneLine 의 _onShown)
      var host = body.parentNode;
      if (host && host._onShown) { var shown = host._onShown; host._onShown = null; shown(); }
      if (instant) {
        old.forEach(function (o) { if (o.parentNode === body) body.removeChild(o); });
        return;
      }
      next.classList.add('pl-hide');
      void next.offsetWidth; // 투명한 상태를 한 번 그린 뒤에 전환을 시작한다
      next.classList.remove('pl-hide');
      old.forEach(function (o) {
        setTimeout(function () {
          if (o.parentNode !== body) return;
          // 배경은 새 그림이 화면을 다 덮으므로 바로 지운다.
          if (fadeMs) { body.removeChild(o); return; }
          // 표정은 새 그림에 가려지지 않는 가장자리(자세가 다른 그림)만 보이므로 그 부분을 서서히 지운다.
          o.classList.add('pl-hide');
          setTimeout(function () { if (o.parentNode === body) body.removeChild(o); }, fade);
        }, fade);
      });
    }

    if (!src) { reveal(next); return; }
    // 이미 받아 둔 그림이라도 새 <img> 는 처음 그릴 때 디코드를 다시 해서, 큰 그림은 0.5초 넘게
    // 빈칸(투명)으로 보인다. 그래서 이 <img> 의 디코드를 끝낸 뒤에 붙인다.
    var decoded = false;
    function whenDecoded() {
      if (decoded) return;
      decoded = true;
      if (!next.decode) { reveal(next); return; }
      next.decode().then(function () { reveal(next); }, function () {
        if (next.naturalWidth) reveal(next); // 디코드만 실패했으면 그대로 붙인다(그림을 못 받은 건 onerror)
      });
    }
    next.onerror = function () { reveal(letterbox(label)); };
    next.onload = whenDecoded;
    next.src = src;
    if (next.complete && next.naturalWidth) whenDecoded();
  }

  // 대사 파일의 그림(표정·장면 배경)을 미리 받아 디코드까지 해 둔다. 등장·표정·장면 전환 중에
  // 그림이 늦게 떠서 빈칸(투명)이 보이는 일을 막는다. Image 를 붙잡아 두어야 브라우저가
  // 디코드한 결과를 버리지 않아서, 로딩 화면에서 한 번 받으면 스토리 내내 바로 뜬다.
  var preloadedImages = {};
  function preloadImage(src) {
    if (!src) return Promise.resolve();
    if (!preloadedImages[src]) {
      var img = new Image();
      preloadedImages[src] = { img: img, ready: new Promise(function (resolve) {
        img.onload = function () {
          if (img.decode) img.decode().then(resolve, resolve);
          else resolve();
        };
        img.onerror = resolve;
        img.src = src;
      }) };
    }
    return preloadedImages[src].ready;
  }
  function dialogueImages(dlg) {
    var urls = [];
    function add(src) { if (src && urls.indexOf(src) < 0) urls.push(src); }
    Object.keys(dlg.scenes || {}).forEach(function (k) { add(dlg.scenes[k]); });
    Object.keys(dlg.characters || {}).forEach(function (id) {
      var ex = dlg.characters[id].expressions || {};
      Object.keys(ex).forEach(function (name) { add(ex[name]); });
    });
    return urls;
  }
  // 다 받거나 maxMs 가 지나면 끝난다(maxMs 를 안 주면 다 받을 때까지).
  function preloadDialogueImages(dlg, maxMs) {
    var all = Promise.all(dialogueImages(dlg).map(preloadImage));
    if (!maxMs) return all;
    return Promise.race([all, new Promise(function (r) { setTimeout(r, maxMs); })]);
  }
  var BUBBLE_TEXT = { exclaim: '!', question: '?', dots: '…' };

  function restartClass(el, prefix, name) {
    Array.prototype.slice.call(el.classList).forEach(function (cls) {
      if (cls.indexOf(prefix) === 0) el.classList.remove(cls);
    });
    if (!name) return;
    void el.offsetWidth; // 같은 연출이 연달아 와도 처음부터 다시
    el.classList.add(prefix + name);
  }

  function spawnFx(layer, cls, x, y, delay, life, html) {
    // 아직 안 나온 파티클은 다음 줄로 넘어가면 취소된다(playEmotes 참고)
    layer._timers = layer._timers || [];
    layer._timers.push(setTimeout(function () {
      if (!layer.isConnected) return;
      var p = document.createElement('span');
      p.className = 'emo ' + cls;
      p.style.left = Math.round(x) + 'px';
      p.style.top = Math.round(y) + 'px';
      if (html) p.innerHTML = html;
      layer.appendChild(p);
      setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, life);
    }, delay));
  }

  // wait: 인물이 막 등장하는 줄이면 등장이 시작될 때까지 연출을 미룬다(ms).
  function playEmotes(el, c, wait) {
    var body = el.firstChild;
    var layer = el.lastChild;
    (layer._timers || []).forEach(clearTimeout);
    layer._timers = [];
    wait = wait || 0;
    var motion = null;
    for (var i = 0; i < c.emotes.length; i++) {
      if (MOTION_EMOTES.indexOf(c.emotes[i]) >= 0) { motion = c.emotes[i]; break; }
    }
    if (wait && motion) {
      restartClass(body, 'emote-', null);
      layer._timers.push(setTimeout(function () { restartClass(body, 'emote-', motion); }, wait));
    } else {
      restartClass(body, 'emote-', motion);
    }
    var spawn = function (l, cls, x, y, delay, life, html) { spawnFx(l, cls, x, y, delay + wait, life, html); };
    var fx = c.face.x * PORTRAIT_W;
    var fy = c.face.y * PORTRAIT_H;
    c.emotes.forEach(function (e) {
      var k;
      if (e === 'tears') {
        // 양쪽 눈에서 번갈아 뚝뚝
        for (k = 0; k < 6; k++) {
          spawn(layer, 'emo-tear', fx - 13 + rand(-1, 1), fy + 8, k * 200, 900);
          spawn(layer, 'emo-tear', fx + 11 + rand(-1, 1), fy + 8, k * 200 + 100, 900);
        }
      } else if (e === 'sweat') {
        spawn(layer, 'emo-sweat', fx + 30, fy - 18, 0, 1300);
      } else if (e === 'hearts') {
        for (k = 0; k < 4; k++) spawn(layer, 'emo-heart', fx + rand(-34, 30), fy - 6 + rand(-6, 6), k * 170, 1100, '&#9829;');
      } else if (e === 'sparkle') {
        for (k = 0; k < 6; k++) spawn(layer, 'emo-sparkle', fx + rand(-48, 44), fy + rand(-40, 24), k * 110, 800);
      } else if (e === 'anger') {
        spawn(layer, 'emo-anger', fx + 30, fy - 40, 0, 1300, '<i></i><i></i><i></i><i></i>');
      } else if (BUBBLE_TEXT[e]) {
        spawn(layer, 'emo-bubble', fx + 34, fy - 52, 0, 1400, BUBBLE_TEXT[e]);
      }
    });
  }

  function playScreenEffects(list) {
    var scr = screens.scene;
    restartClass(scr, 'screen-', list.indexOf('shake') >= 0 ? 'shake' : null);
    if (list.indexOf('flash') >= 0) {
      var f = document.createElement('div');
      f.className = 'scene-flash';
      scr.appendChild(f);
      setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 650);
    }
  }

  function nextLine() {
    if (!scene || !scene.dlg) return;
    if (completeTyping()) return; // 글자가 나오던 중이면 먼저 그 줄을 다 보여 준다
    scene.index++;
    if (scene.index >= scene.dlg.lines.length) finishScene();
    else renderSceneLine();
  }

  function finishScene() {
    if (!scene) return;
    stopTyping();
    var done = scene.done;
    scene = null;
    done();
  }

  // ───────────── 수학 도우미 ─────────────
  var TAU = Math.PI * 2;
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function rand(lo, hi) { return lo + Math.random() * (hi - lo); }
  function inRect(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
  function nearestTurn(a) { return Math.round(a / TAU) * TAU; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeIn(t) { return t * t; }
  function easeBack(t) { var c = 1.7; t -= 1; return 1 + t * t * ((c + 1) * t + c); }

  // 막대 좌표(가로 lx, 세로 ly: 중심 기준, +y 가 아래 끝)를 화면 좌표로
  function stickPoint(s, lx, ly) {
    var c = Math.cos(s.angle);
    var sn = Math.sin(s.angle);
    return { x: s.cx + lx * c - ly * sn, y: s.cy + lx * sn + ly * c };
  }
  function stickEnds(s) {
    return { top: stickPoint(s, 0, -STICK_L / 2), bottom: stickPoint(s, 0, STICK_L / 2) };
  }

  // ───────────── 게임 상태 ─────────────
  // stick.stage: 'dough' | 'baking' | 'baked' | 'dipped'
  // stick.place: { kind: 'bench' | 'oven', index }
  // stick 위치: 중심(cx, cy), 각도(angle, 0 = 똑바로 서 있음, 초콜릿 쪽이 아래)
  var game = null;
  var drag = null;
  var nextStickId = 1;

  function newGame(endless) {
    stickLayer.textContent = '';
    pileLayer.textContent = '';
    fxLayer.textContent = '';
    game = {
      endless: !!endless,   // 무한 모드: 시간·점수 없이 완벽한 막대만, 하트를 다 잃으면 끝
      hearts: R.ENDLESS_HEARTS,
      overIn: null,         // 하트를 다 잃은 뒤 결과 화면까지 남은 시간(초)
      elapsed: 0,
      bench: [],      // 작업대에 놓인 막대(눕혀서 쌓임, 순서 무관)
      machine: R.createMachine(),
      oven: new Array(R.OVEN_SLOTS).fill(null),
      tray: [],       // R.scoreStick 결과
      pile: [],       // 쟁반에 쌓인 막대(그림)
      moving: [],     // 애니메이션 중인 막대
      flying: [],     // 던져서 날아가는 막대
      particles: [],
      eaten: 0,
      steamClock: [0, 0, 0],
      sprinkleSlot: null, // 스파클링 트레이에 누워 있는 막대
      running: false,
      last: 0,
      raf: 0
    };
    setKaguya(false);
    endPan();
    setCamera(0);
    hideSprinkleGauge();
    clearFx();
    updateDoughGauge();
  }

  function startPlay(endless) {
    newGame(endless);
    game.startedAt = Date.now(); // 랭킹 판 시작과 같은 순간부터 실제 시간을 잰다(RUN_WALL_LIMIT_MS)
    Ranking.startRun(game.endless ? 'endless' : 'normal');
    layoutGauges();
    resetChocoGauge();
    show('play');
    hudEl.classList.toggle('endless', game.endless);
    updateHearts();
    updateHud();
    updateOven();
    // 처음 하는 일반 모드라면 튜토리얼 카드를 먼저 보여 주고, 닫으면 "준비…" 로 넘어간다
    if (!game.endless && !tutorialSeen()) openTutorial(beginCountdown);
    else beginCountdown();
  }

  function beginCountdown() {
    if (!game) return;
    // 누르자마자 시작하지 않고 "준비…" 를 보여 준 뒤, "시작!" 과 함께 시간이 흐른다
    var starting = game;
    showReady('준비…', false);
    setTimeout(function () {
      if (game !== starting) return;
      showReady('시작!', true);
      setTimeout(function () { readyEl.hidden = true; }, READY.goMs);
      game.running = true;
      game.last = performance.now();
      game.raf = requestAnimationFrame(tick);
    }, READY.waitMs);
  }

  // ───────────── 튜토리얼 카드 ─────────────
  // 처음 일반 모드를 시작할 때 한 번만 나온다(본 뒤에는 저장해 두고 다시 띄우지 않는다).
  // pic: 'img:경로' 면 그 그림, 'sprinkle' 이면 스파클링 트레이 무늬를 그린다.
  var TUTORIAL_KEY = 'kaguyasPepero.tutorialSeen';
  var TUTORIAL = [
    {
      title: '① 반죽 뽑기',
      pic: 'img:' + ASSETS['반죽 기계'],
      text: '먼저 왼쪽 반죽 기계를 톡톡 눌러!\n반죽이 작업대에 떨어질 거야.\n다 쓰면 한 번 더 누르면 금방 또 만들어 준다구~'
    },
    {
      title: '② 오븐에 굽기',
      pic: 'img:' + ASSETS['오븐'],
      text: '반죽을 잡아서 오븐 빈 칸에 쏙!\n게이지가 초록색일 때 꺼내는 거야.\n너무 오래 두면… 새까맣게 타 버린다?'
    },
    {
      title: '③ 초콜릿 담그기',
      pic: 'img:' + ASSETS['초콜릿 통'],
      text: '구운 막대를 초콜릿 통 위에서 쑥 담가!\n옆 게이지 초록 칸, 70% 쯤에서 빼면 완벽~\n너무 깊으면 손잡이까지 초코범벅이 돼!'
    },
    {
      title: '④ 스파클링 뿌리기',
      pic: 'sprinkle',
      text: '초콜릿 묻힌 막대는 스파클링 트레이에 눕혀.\n막대를 톡 누르면 뒤집히니까,\n앞면 한 번, 뒷면 한 번! 알록달록하게~'
    },
    {
      title: '⑤ 쟁반에 올리기',
      pic: 'img:' + KAGUYA_FACES.love,
      text: '다 만든 빼빼로는 오른쪽 쟁반에 차곡차곡!\n이로하가 퇴근하기 전까지 잔뜩 만들자~\n…아, 나한테 가져오면 냠 먹어 버릴지도? 에헤헤.'
    }
  ];
  var tutorialEl = $('play-tutorial');
  var tutorial = null; // { page, done }

  function tutorialSeen() {
    try { return !!(storage() && storage().getItem(TUTORIAL_KEY)); } catch (e) { return false; }
  }

  function openTutorial(done) {
    tutorial = { page: 0, done: done };
    var dots = $('tut-dots');
    dots.textContent = '';
    TUTORIAL.forEach(function () { dots.appendChild(document.createElement('i')); });
    renderTutorial();
    tutorialEl.hidden = false;
    $('btn-tut-next').focus();
  }

  function renderTutorial() {
    var step = TUTORIAL[tutorial.page];
    var last = tutorial.page === TUTORIAL.length - 1;
    $('tut-title').textContent = step.title;
    $('tut-text').textContent = step.text;
    var pic = $('tut-pic');
    pic.textContent = '';
    if (step.pic === 'sprinkle') {
      var spr = document.createElement('div');
      spr.className = 'tut-spr';
      pic.appendChild(spr);
    } else {
      var img = document.createElement('img');
      img.alt = '';
      img.src = step.pic.slice(4);
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
      pic.appendChild(img);
    }
    Array.prototype.forEach.call($('tut-dots').children, function (dot, i) {
      dot.classList.toggle('on', i === tutorial.page);
    });
    $('btn-tut-prev').disabled = tutorial.page === 0;
    $('btn-tut-next').textContent = last ? '시작하기!' : '다음';
  }

  function turnTutorial(delta) {
    if (!tutorial) return;
    var page = tutorial.page + delta;
    if (page < 0) return;
    if (page >= TUTORIAL.length) { closeTutorial(); return; }
    tutorial.page = page;
    renderTutorial();
  }

  function closeTutorial() {
    if (!tutorial) return;
    var done = tutorial.done;
    tutorial = null;
    tutorialEl.hidden = true;
    try { if (storage()) storage().setItem(TUTORIAL_KEY, '1'); } catch (e) { /* 저장이 막혀도 이번 판은 진행 */ }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (done) done();
  }

  function showReady(text, go) {
    readyEl.hidden = false;
    readyEl.classList.toggle('go', go);
    readyEl.textContent = '';
    var label = document.createElement('span'); // 새로 만들어야 튀어나오는 애니메이션이 다시 돈다
    label.textContent = text;
    readyEl.appendChild(label);
  }

  function tick(now) {
    if (!game || !game.running || game.paused) return;
    if (runWallLimitReached()) {
      endGame(true);
      return;
    }
    var dt = Math.max(0, Math.min(MAX_FRAME_MS, now - game.last));
    game.last = now;
    // 세로 화면 안내가 떠 있는 동안은 멈춘다.
    if (portraitMq && portraitMq.matches) dt = 0;
    var sec = dt / 1000;
    game.elapsed += sec;
    var wasMaking = game.machine.making;
    R.tickMachine(game.machine, sec);
    if (wasMaking && !game.machine.making) {
      burst(MACHINE_CHUTE.x, MACHINE_CHUTE.y - 4, 6, FX_COLORS.dough, 50, 0.4, 1);
    }
    updateDoughGauge();
    for (var i = 0; i < game.oven.length; i++) {
      var s = game.oven[i];
      if (s && s.stage === 'baking' && s !== (drag && drag.stick)) {
        var prevBake = s.bake;
        s.bake = Math.min(R.BAKE.max, s.bake + sec);
        // 완벽 구간에 막 들어선 순간 = 다 구워졌다
        if (prevBake < R.BAKE.perfectStart && s.bake >= R.BAKE.perfectStart) playSfx(sfxOven);
        paintStick(s);
        // 무한 모드에서는 오븐에 끝까지 두면 타 버려서 실수가 된다
        if (game.endless && game.overIn === null && s.bake >= R.BAKE.max) {
          pop('타 버렸다!', homePoint(s).x, OVEN_SLOT.y - 34, 'over');
          missStick(s);
        }
      }
    }
    updateDrag(sec);
    updateFlying(sec);
    updateMoving(sec);
    emitEffects(sec);
    updateParticles(sec);
    drawParticles();
    updateOven();
    updateSprinkleGauge();
    if (game.overIn !== null) {
      game.overIn -= sec;
      if (game.overIn <= 0) {
        endGame();
        return;
      }
    } else if (!game.endless && game.elapsed >= R.GAME_SECONDS) {
      game.elapsed = R.GAME_SECONDS;
      updateHud();
      endGame();
      return;
    }
    updateHud();
    game.raf = requestAnimationFrame(tick);
  }

  // 들고 있던 막대는 세지 않는다.
  function cancelDrag() {
    if (!drag) return;
    var d = drag;
    drag = null;
    setPotFront(false);
    hideSprinkleGauge();
    try { d.stick.el.releasePointerCapture(d.pointerId); } catch (e) { /* 이미 풀림 */ }
    removeStickEl(d.stick);
  }

  // ───────────── 일시정지 ─────────────
  // ESC 또는 HUD 의 Ⅱ 버튼으로 연다. 멈춘 동안은 tick 이 돌지 않아 시계·굽기·반죽·날아가는 막대가 모두 선다.
  // "준비…" 중이거나 하트를 다 잃고 결과를 기다리는 동안에는 열지 않는다.
  var pauseEl = $('play-pause');

  function pauseGame() {
    if (!game || !game.running || game.paused || game.overIn !== null) return;
    game.paused = true;
    cancelAnimationFrame(game.raf);
    endPan();
    // 들고 있던 막대는 그 자리에서 놓은 것으로 친다(멈춘 사이 손을 떼도 엉키지 않게). 던지지는 않는다.
    if (drag) {
      var d = drag;
      drag = null;
      d.vx = 0;
      d.vy = 0;
      finishDrag(d, null);
    }
    pauseEl.hidden = false;
    playMusic.fadeOut();
    $('btn-pause-resume').focus();
  }

  // 시작한 지 RUN_WALL_LIMIT_MS 가 지났는가(일시정지한 시간도 센다).
  function runWallLimitReached() {
    return !!(game && game.startedAt && Date.now() - game.startedAt >= RUN_WALL_LIMIT_MS);
  }

  // 일시정지한 채 시간이 다 되면 그 자리에서 판을 끝낸다. 플레이 중에는 tick 이 확인한다.
  // 탭이 뒤에 있거나 컴퓨터가 잠들었다 깨어나도 다음 확인 때 바로 끝난다.
  setInterval(function () {
    if (!game || !game.running || !game.paused || !runWallLimitReached()) return;
    game.paused = false;
    pauseEl.hidden = true;
    endGame(true);
  }, 30000);

  function resumeGame() {
    if (!game || !game.paused) return;
    if (runWallLimitReached()) {
      game.paused = false;
      pauseEl.hidden = true;
      endGame(true);
      return;
    }
    game.paused = false;
    pauseEl.hidden = true;
    startPlayMusic(false);
    // 버튼에 포커스가 남아 있으면 스페이스·엔터가 그 버튼을 다시 누른다
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    game.last = performance.now(); // 멈춰 있던 시간은 흐르지 않은 것으로
    game.raf = requestAnimationFrame(tick);
  }

  // 판을 결과 없이 버린다(랭킹에도 남지 않는다).
  function abandonGame() {
    if (!game) return;
    game.running = false;
    game.paused = false;
    cancelAnimationFrame(game.raf);
    cancelDrag();
    endPan();
    setKaguya(false);
    pauseEl.hidden = true;
    readyEl.hidden = true;
    game = null;
  }

  // wallLimit: 시작한 지 24시간(RUN_WALL_LIMIT_MS)이 지나 강제로 끝난 판
  function endGame(wallLimit) {
    game.running = false;
    cancelAnimationFrame(game.raf);
    cancelDrag();
    endPan();
    setKaguya(false);
    var result = R.summarize(game.tray, game.eaten);
    $('res-title').textContent = wallLimit === true ? '24시간이 지나 게임 오버' : (game.endless ? '게임 오버' : '시간 종료!');
    $('res-score').textContent = formatNumber(result.totalScore);
    $('res-tray').textContent = result.trayCount + '개';
    $('res-perfect').textContent = result.perfectCount + '개';
    $('res-eaten').textContent = result.eatenCount + '개';
    $('res-count').textContent = result.trayCount + '개';
    var rows = document.querySelectorAll('.res-normal, .res-endless');
    for (var i = 0; i < rows.length; i++) {
      rows[i].hidden = rows[i].classList.contains('res-normal') === game.endless;
    }
    Ranking.endRun(
      game.endless ? 'endless' : 'normal',
      game.endless ? result.trayCount : result.totalScore,
      Math.floor(game.elapsed * 1000)
    );
    // 무한 모드는 엔딩으로 이어지지 않는다(afterResult 가 메뉴로 돌아간다).
    if (!game.endless) game.result = result;
    show('result');
  }

  // 무한 모드의 실수: 완벽하지 않은 막대는 부서져 없어지고 하트가 하나 줄어든다.
  function missStick(s) {
    if (drag && drag.stick === s) {
      drag = null;
      setKaguya(false);
      setPotFront(false);
      hideSprinkleGauge();
    }
    s.broken = true;
    stopFling(s);
    freePlace(s);
    burst(s.cx, s.cy, 10, FX_COLORS.crumb, 70, 0.6, 1.2);
    burst(s.cx, s.cy, 5, FX_COLORS.crumbDark, 60, 0.6, 1.2);
    removeStickEl(s);
    updateOven();
    game.hearts--;
    updateHearts();
    hudEl.classList.remove('hit');
    void hudEl.offsetWidth; // 애니메이션 다시 시작
    hudEl.classList.add('hit');
    if (game.hearts <= 0) {
      game.overIn = ENDLESS_OVER_SEC;
      cancelDrag();
      pop('게임 오버', camX + STAGE_W / 2, 150, 'over');
    }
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

  // ───────────── HUD / 게이지 / 오븐 ─────────────
  function formatNumber(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function currentScore() {
    return R.totalScore(game.tray.map(function (t) { return t.total; }));
  }

  function updateHud() {
    $('hud-done').textContent = game.tray.length + '개';
    if (game.endless) return; // 무한 모드에는 시간과 점수가 없다
    var remain = Math.max(0, R.GAME_SECONDS - game.elapsed);
    var timeEl = $('hud-time');
    timeEl.textContent = R.gameClock(game.elapsed);
    timeEl.classList.toggle('low', remain <= 10);
    $('hud-score').textContent = formatNumber(currentScore());
  }

  function buildHearts() {
    for (var i = 0; i < R.ENDLESS_HEARTS; i++) {
      var heart = document.createElement('i');
      heart.textContent = '♥';
      heartsEl.appendChild(heart);
    }
  }
  function updateHearts() {
    for (var i = 0; i < heartsEl.children.length; i++) {
      heartsEl.children[i].classList.toggle('lost', i >= game.hearts);
    }
  }

  // 게이지 색 구간을 규칙 상수로 그린다.
  // 적당함 칸은 끝까지 깔고 넘침 칸을 그 위에 덮는다. 두 칸을 맞대어 놓으면 화면 배율에 따라
  // 경계가 반 픽셀씩 어긋나 그 틈으로 바탕(모자람 빨강)이 비친다.
  function layoutGauges() {
    var b = R.BAKE;
    var c = R.CHOCO;
    ovenGauges.forEach(function (g) {
      var ok = g.querySelector('.gz-ok');
      var bad = g.querySelector('.gz-bad');
      ok.style.left = (b.perfectStart / b.max) * 100 + '%';
      ok.style.right = '0';
      bad.style.left = (b.perfectEnd / b.max) * 100 + '%';
      bad.style.right = '0';
    });
    var vok = chocoGauge.querySelector('.gz-ok');
    var vbad = chocoGauge.querySelector('.gz-bad');
    vok.style.bottom = (c.perfectStart / c.max) * 100 + '%';
    vok.style.top = '0';
    vbad.style.bottom = (c.perfectEnd / c.max) * 100 + '%';
    vbad.style.top = '0';
  }

  // 오븐 게이지(굽는 동안에만 보인다)와 칸 불빛(굽는 중 / 타는 중)
  function updateOven() {
    for (var i = 0; i < ovenGauges.length; i++) {
      var s = game.oven[i];
      var baking = !!s && s.stage === 'baking';
      ovenSlots[i].classList.toggle('heat', baking && s.bake <= R.BAKE.perfectEnd);
      ovenSlots[i].classList.toggle('burn', baking && s.bake > R.BAKE.perfectEnd);
      ovenGauges[i].hidden = !baking;
      if (baking) ovenGauges[i].querySelector('.gauge-mark').style.left = (s.bake / R.BAKE.max) * 100 + '%';
    }
  }

  // 초콜릿 게이지: 담근 동안에만 보인다
  function setChocoGauge(depth) {
    chocoGauge.hidden = false;
    chocoFill.style.bottom = (depth / R.CHOCO.max) * 100 + '%';
  }
  function resetChocoGauge() { chocoGauge.hidden = true; }

  // 스파클링 게이지: 면마다 묻은 횟수(칸 하나 = 한 번). 스파클링 트레이에 막대가 있거나
  // 초콜릿만 묻은 막대를 들고 있을 때 그 막대를 보여 준다.
  function buildSprinkleGauge() {
    ['a', 'b'].forEach(function (face) {
      for (var i = 0; i < R.SPRINKLE.coatsPerSide; i++) sprCellEls[face].appendChild(document.createElement('i'));
    });
  }
  function updateSprinkleGauge() {
    var s = drag && drag.stick && drag.stick.stage === 'dipped' ? drag.stick : null;
    var slot = game && game.sprinkleSlot;
    if (!s && slot && slot.stage === 'dipped') s = slot;
    if (!s) { hideSprinkleGauge(); return; }
    var st = s.sprinkle || R.sprinkleStart();
    sprGaugeEl.hidden = false;
    ['a', 'b'].forEach(function (face) {
      var cells = sprCellEls[face].children;
      for (var i = 0; i < cells.length; i++) cells[i].classList.toggle('on', i < st[face]);
      // 다음에 대야 할 면(마지막으로 댄 면의 반대쪽)을 깜빡여 알려 준다
      sprCellEls[face].classList.toggle('next', st.last !== face && st[face] < R.SPRINKLE.coatsPerSide);
    });
  }
  function hideSprinkleGauge() { sprGaugeEl.hidden = true; }

  // ───────────── 카구야 ─────────────
  var kaguyaShown = false;
  var kaguyaHideTimer = 0;     // 먹은 뒤 연출(냠 → 하트 → 천천히 사라짐)이 도는 중이면 0 이 아니다
  var kaguyaAfterTimers = [];
  var KAGUYA_LOVE_DELAY = 280; // 먹고 나서 Love 표정으로 바뀌기까지(ms)
  var KAGUYA_FADE_DELAY = 900; // Love 표정을 보여 준 뒤 옆으로 들어가기 시작할 때까지(ms)
  var KAGUYA_STICK_SCALE = 0.5; // 카구야에게 가져간 막대는 카구야 얼굴 크기에 맞게 이만큼 줄어든다
  var STICK_SCALE_RATE = 14;     // 줄어들고 돌아오는 빠르기(클수록 빠르다)
  var KAGUYA_FADE_MS = 1100;   // 옆으로 천천히 들어가는 데 걸리는 시간(ms). CSS .kaguya.leave 의 transition 과 맞춘다

  function mountKaguyaFaces() {
    kaguyaEl.textContent = '';
    Object.keys(KAGUYA_FACES).forEach(function (face) {
      var box = document.createElement('div');
      box.className = 'kaguya-face kaguya-face-' + face;
      mountImage(box, KAGUYA_FACES[face], '카구야 ' + face);
      kaguyaEl.appendChild(box);
    });
  }
  // 표정: 'eat' | 'love' | null(=idle)
  function setKaguyaFace(face) {
    kaguyaEl.classList.toggle('face-eat', face === 'eat');
    kaguyaEl.classList.toggle('face-love', face === 'love');
  }
  function clearKaguyaAfter() {
    kaguyaAfterTimers.forEach(clearTimeout);
    kaguyaAfterTimers = [];
    kaguyaHideTimer = 0;
    kaguyaEl.classList.remove('chomp', 'leave');
  }
  function setKaguya(on) {
    // 방금 먹고 사라지려던 참에 다음 막대를 집으면 연출을 끊고 다시 기다리는 얼굴로 나온다
    var wasAfter = !!kaguyaHideTimer;
    // 흐려지는 중에 숨기면 미끄러져 나가거나 다시 진해지는 모습 없이 그 자리에서 정리한다
    if (wasAfter && !on) kaguyaEl.classList.add('instant');
    clearKaguyaAfter();
    kaguyaShown = on;
    kaguyaEl.classList.toggle('peek', on);
    setKaguyaFace(null);
    if (!on) kaguyaEl.classList.remove('hover');
    if (wasAfter && !on) {
      void kaguyaEl.offsetWidth;
      kaguyaEl.classList.remove('instant');
    }
  }
  // 막대를 먹은 직후: 냠 → Love 표정 + 하트 → 오른쪽으로 천천히 들어가며 사라짐
  function kaguyaAte() {
    clearKaguyaAfter();
    setKaguyaFace('eat');
    void kaguyaEl.offsetWidth;
    kaguyaEl.classList.add('chomp');
    kaguyaHideTimer = 1;
    kaguyaAfterTimers.push(setTimeout(function () {
      kaguyaEl.classList.remove('chomp');
      setKaguyaFace('love');
      kaguyaHearts();
    }, KAGUYA_LOVE_DELAY));
    kaguyaAfterTimers.push(setTimeout(function () {
      // 들어가는 동안에는 막대를 받지 않는다(먹을 막대를 다시 들면 setKaguya(true) 로 돌아 나온다)
      kaguyaShown = false;
      kaguyaEl.classList.add('leave');
      kaguyaEl.classList.remove('peek', 'hover');
    }, KAGUYA_LOVE_DELAY + KAGUYA_FADE_DELAY));
    kaguyaAfterTimers.push(setTimeout(function () {
      setKaguya(false);
    }, KAGUYA_LOVE_DELAY + KAGUYA_FADE_DELAY + KAGUYA_FADE_MS));
  }
  function kaguyaHearts() {
    var cx = KAGUYA.x + KAGUYA.w * 0.4;
    var cy = KAGUYA.y + KAGUYA.h * 0.45;
    for (var k = 0; k < 6; k++) {
      spawnFx(fxLayer, 'emo-heart kaguya-heart', clamp(cx + rand(-30, 18), 4, KAGUYA.x + KAGUYA.w - 14), cy + rand(-10, 12), k * 120, 1100, '&#9829;');
    }
  }
  function kaguyaHit() {
    return { x: KAGUYA.x - KAGUYA.pad, y: KAGUYA.y - KAGUYA.pad, w: KAGUYA.w + KAGUYA.pad * 2, h: KAGUYA.h + KAGUYA.pad * 2 };
  }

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
    // 스파클링: 초콜릿 위에 두 면(왼쪽 = a 면, 오른쪽 = b 면, 막대 좌표 기준)을 따로 덮고,
    // 면마다 묻은 횟수만큼 진해진다
    var sprinkle = document.createElement('div');
    sprinkle.className = 'stick-sprinkle';
    sprinkle.appendChild(document.createElement('i'));
    sprinkle.appendChild(document.createElement('i'));
    choco.appendChild(sprinkle);
    s.sprinkleEl = sprinkle;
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
    s.body.style.backgroundColor = stickColor(s);
    // 이미지를 쓸 때는 탄 정도를 밝기로만 보여 준다.
    var burn = s.stage === 'dough' ? 0 : Math.max(0, (s.bake - R.BAKE.perfectEnd) / (R.BAKE.max - R.BAKE.perfectEnd));
    s.body.style.filter = s.body.firstChild ? 'brightness(' + (1 - burn * 0.6) + ')' : '';
    var preview = s.previewDepth != null;
    s.choco.style.height = (preview ? s.previewDepth : s.depth) + '%';
    s.choco.classList.toggle('top', preview && s.previewEnd === 'top');
    var faces = s.sprinkleEl.children;
    var st = s.sprinkle;
    faces[0].style.opacity = st && st.a ? String(Math.min(1, st.a / R.SPRINKLE.coatsPerSide)) : '';
    faces[1].style.opacity = st && st.b ? String(Math.min(1, st.b / R.SPRINKLE.coatsPerSide)) : '';
  }

  // 초콜릿이 묻은 막대(스파클링까지 묻힌 막대 포함)
  function hasChoco(s) { return s.stage === 'dipped' || s.stage === 'sprinkled'; }

  function renderStick(s) {
    var sc = s.scale == null ? 1 : s.scale;
    s.el.style.transform = 'translate(' + (s.cx - STICK_W / 2) + 'px,' + (s.cy - STICK_L / 2) + 'px) rotate(' +
      s.angle + 'rad)' + (sc !== 1 ? ' scale(' + sc + ')' : '');
  }

  // 작업대에 놓인 막대의 높이(layer 층)
  function benchY(layer) { return BENCH.surfaceY - STICK_T / 2 - layer * STICK_T; }
  // 작업대에서는 눕힌다: 지금 각도에서 가장 가까운 '가로' 각도
  function lyingAngle(a) { return Math.PI / 2 + Math.round((a - Math.PI / 2) / Math.PI) * Math.PI; }

  function homePoint(s) {
    if (s.place.kind === 'bench') return { x: s.bx, y: benchY(s.layer), angle: lyingAngle(s.angle) };
    if (s.place.kind === 'sprinkle') {
      // 초콜릿 묻은 부분의 가운데가 트레이 가운데에 오게 눕는다(초콜릿 끝이 어느 쪽을 보든)
      var choco = STICK_L * (s.depth || 0) / R.CHOCO.max;
      return { x: SPR.cx + Math.sin(s.layAngle) * (STICK_L / 2 - choco / 2), y: SPR.surfaceY - STICK_T / 2, angle: s.layAngle };
    }
    return { x: OVEN_SLOT_X[s.place.index] + OVEN_SLOT.w / 2, y: OVEN_SLOT.y + OVEN_SLOT.h / 2, angle: nearestTurn(s.angle) };
  }

  // 막대를 (x, y, angle)까지 부드럽게 옮긴다. done 은 도착했을 때.
  function moveTo(s, x, y, angle, seconds, ease, done, toScale) {
    stopMoving(s);
    s.move = {
      fx: s.cx, fy: s.cy, fa: s.angle, fs: s.scale == null ? 1 : s.scale,
      tx: x, ty: y, ta: angle, ts: toScale == null ? 1 : toScale,
      t: 0, dur: seconds, ease: ease || easeOut, done: done
    };
    s.spin = 0;
    game.moving.push(s);
  }

  function moveHome(s, seconds, ease, done) {
    var p = homePoint(s);
    moveTo(s, p.x, p.y, p.angle, seconds || RETURN_SEC, ease || easeOut, function () {
      s.angle = ((p.angle % TAU) + TAU) % TAU;
      renderStick(s);
      if (done) done();
    });
  }

  // ───────────── 작업대(쌓기) ─────────────
  function benchItems() {
    return game.bench.map(function (b) { return { x: b.bx, layer: b.layer }; });
  }
  // x 근처에서 막대를 놓을 수 있는 자리. 그 자리가 너무 높게 쌓였으면 옆으로 찾고, 없으면 null.
  function benchSpot(x) {
    var items = benchItems();
    function at(cx) {
      for (var b = 0; b < BENCH_BLOCKED.length; b++) {
        if (cx > BENCH_BLOCKED[b].from && cx < BENCH_BLOCKED[b].to) return null;
      }
      var layer = R.stackLanding(items, cx, STICK_L);
      return layer < R.BENCH_MAX_LAYERS ? { x: cx, layer: layer } : null;
    }
    x = clamp(x, BENCH.minX, BENCH.maxX);
    var spot = at(x);
    for (var dx = 6; !spot && dx <= BENCH.maxX - BENCH.minX; dx += 6) {
      if (x - dx >= BENCH.minX) spot = at(x - dx);
      if (!spot && x + dx <= BENCH.maxX) spot = at(x + dx);
    }
    return spot;
  }
  function putOnBench(s, spot) {
    s.place = { kind: 'bench' };
    s.bx = spot.x;
    s.layer = spot.layer;
    game.bench.push(s);
    stickLayer.appendChild(s.el); // 새로 얹은 막대가 위에 그려지게
  }
  // 작업대에서 막대를 빼면 그 위에 있던 막대들이 내려앉는다.
  function takeFromBench(s) {
    var i = game.bench.indexOf(s);
    if (i < 0) return;
    game.bench.splice(i, 1);
    var layers = R.settleStack(benchItems(), STICK_L);
    game.bench.forEach(function (b, k) {
      if (layers[k] === b.layer) return;
      b.layer = layers[k];
      moveHome(b, SETTLE_SEC, easeIn);
    });
  }

  // ───────────── 반죽 게이지 ─────────────
  function buildDoughGauge() {
    for (var i = 0; i < R.DOUGH.batch; i++) {
      var cell = document.createElement('i');
      cell.className = 'dough-cell';
      doughGaugeEl.insertBefore(cell, doughFillEl);
      doughCells.push(cell);
    }
  }
  function updateDoughGauge() {
    var m = game.machine;
    for (var i = 0; i < doughCells.length; i++) doughCells[i].classList.toggle('on', !m.making && i < m.dough);
    doughFillEl.style.height = (m.making ? m.progress * 100 : 0) + '%';
    var empty = !m.making && m.dough === 0;
    doughLabelEl.textContent = m.making ? '만드는 중' : empty ? '채우기!' : '반죽 ' + m.dough;
    doughLabelEl.classList.toggle('making', m.making);
    doughLabelEl.classList.toggle('empty', empty);
    machineEl.classList.toggle('making', m.making);
    machineEl.classList.toggle('empty', empty);
  }

  function stopMoving(s) {
    if (!s.move) return;
    s.move = null;
    var i = game.moving.indexOf(s);
    if (i >= 0) game.moving.splice(i, 1);
  }

  function updateMoving(sec) {
    for (var i = game.moving.length - 1; i >= 0; i--) {
      var s = game.moving[i];
      var m = s.move;
      m.t = Math.min(1, m.t + (m.dur > 0 ? sec / m.dur : 1));
      var k = m.ease(m.t);
      s.cx = m.fx + (m.tx - m.fx) * k;
      s.cy = m.fy + (m.ty - m.fy) * k;
      s.angle = m.fa + (m.ta - m.fa) * k;
      s.scale = m.fs + (m.ts - m.fs) * k;
      renderStick(s);
      if (m.t >= 1) {
        s.move = null;
        game.moving.splice(i, 1);
        if (m.done) m.done();
      }
    }
  }

  function removeStickEl(s) {
    if (game) stopMoving(s);
    if (s.el && s.el.parentNode) s.el.parentNode.removeChild(s.el);
  }

  function pop(text, x, y, kind) {
    var el = document.createElement('div');
    el.className = 'pop ' + (kind || '');
    el.textContent = text;
    el.style.left = clamp(x, 30, WORLD_W - 30) + 'px';
    el.style.top = Math.max(2, y) + 'px';
    fxLayer.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, POP_MS);
  }

  // ───────────── 쟁반 더미 ─────────────
  function pileStep() {
    var n = Math.max(1, game.pile.length);
    return Math.min(PILE.step, (PILE.baseY - STICK_T / 2 - PILE.topY) / n);
  }
  function pileTarget(item, index, step) {
    return {
      x: PILE.cx + item.jx,
      y: PILE.baseY - STICK_T / 2 - index * step,
      angle: item.side * Math.PI / 2 + item.ja
    };
  }

  function addToPile(s) {
    s.el.classList.add('piled');
    s.el.classList.remove('wet');
    pileLayer.appendChild(s.el);
    var item = { s: s, jx: rand(-PILE.jitterX, PILE.jitterX), ja: rand(-PILE.jitterA, PILE.jitterA), side: game.tray.length % 2 ? 1 : -1 };
    game.pile.push(item);
    if (game.endless && game.pile.length > ENDLESS_PILE_MAX) removeStickEl(game.pile.shift().s);
    var step = pileStep();
    // 막대가 많아져 간격이 줄면 아래쪽 막대도 다시 자리를 잡는다.
    for (var i = 0; i < game.pile.length - 1; i++) {
      var t = pileTarget(game.pile[i], i, step);
      var old = game.pile[i].s;
      if (Math.abs(old.cy - t.y) > 0.5) moveTo(old, t.x, t.y, t.angle, 0.15);
    }
    var target = pileTarget(item, game.pile.length - 1, step);
    // 각도는 가까운 쪽으로 돈다
    var ta = target.angle + nearestTurn(s.angle - target.angle);
    moveTo(s, target.x, target.y, ta, PILE_SEC, easeBack, function () {
      burst(target.x, target.y + 4, 4, FX_COLORS.crumb, 40, 0.3, 1);
    });
    return target;
  }

  // ───────────── 효과(파티클) ─────────────
  function clearFx() {
    if (fx) fx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
  }

  function addParticle(p) {
    if (!game) return;
    if (game.particles.length > 400) game.particles.shift();
    p.age = 0;
    p.w = p.w || 2;
    p.h = p.h || 2;
    p.g = p.g || 0;
    game.particles.push(p);
  }

  // 여러 방향으로 튀는 작은 조각
  function burst(x, y, count, color, speed, life, gravityScale) {
    for (var i = 0; i < count; i++) {
      var a = rand(0, TAU);
      var v = rand(speed * 0.4, speed);
      addParticle({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, g: 300 * (gravityScale || 0), life: life, color: color });
    }
  }

  function sparkle(x, y) {
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * TAU;
      addParticle({ x: x, y: y, vx: Math.cos(a) * 46, vy: Math.sin(a) * 46, life: 0.45, color: i % 2 ? FX_COLORS.spark : FX_COLORS.sparkHi, drag: 3 });
    }
  }

  // 초콜릿에 막대가 들어갈 때 수면에서 튀는 방울
  function splash(x) {
    for (var i = 0; i < 6; i++) {
      addParticle({ x: x + rand(-4, 4), y: SURFACE_Y - 1, vx: rand(-45, 45), vy: rand(-110, -50), g: 520, life: 0.6, color: i % 3 ? FX_COLORS.choco : FX_COLORS.chocoHi, floor: SURFACE_Y, land: 'vanish' });
    }
  }

  // 방울이 떨어질 바닥: 통 위면 수면, 작업대·쟁반 위면 그 윗면, 나머지는 바닥선
  function floorFor(x, y) {
    if (y < SURFACE_Y && x >= POT.x && x <= POT.x + POT.w) return { y: SURFACE_Y, land: 'ripple' };
    if (y < SPR.y && x >= SPR.x && x <= SPR.x + SPR.w) return { y: SPR.y, land: 'vanish' };
    if (y < TRAY.y && x >= TRAY.x && x <= TRAY.x + TRAY.w) return { y: TRAY.y, land: 'splat' };
    if (y < BENCH.surfaceY && x >= BENCH.x && x <= BENCH.x + BENCH.w) return { y: BENCH.surfaceY, land: 'splat' };
    return { y: FLOOR_Y, land: 'splat' };
  }

  function drip(s) {
    // 초콜릿이 묻은 끝(막대 좌표 아래 끝)에서 떨어진다
    var tip = stickPoint(s, rand(-2, 2), STICK_L / 2);
    var floor = floorFor(tip.x, tip.y);
    if (floor.y <= tip.y + 1) return;
    addParticle({ x: tip.x - 1, y: tip.y + 2, vx: rand(-6, 6), vy: rand(10, 30), g: 640, life: 3, color: FX_COLORS.choco, w: 3, h: 4, floor: floor.y, land: floor.land });
  }

  // 초콜릿이 떨어질 수 있는 막대: 작업대·오븐에 있는 것, 들고 있는 것(원래 칸을 차지하고 있을 수도 있다), 날아가는 것
  function wetCandidates() {
    var all = game.bench.concat(game.oven);
    var extra = game.flying.slice();
    if (game.sprinkleSlot) extra.push(game.sprinkleSlot);
    if (drag) extra.push(drag.stick);
    for (var i = 0; i < extra.length; i++) if (all.indexOf(extra[i]) < 0) all.push(extra[i]);
    return all;
  }

  function emitEffects(sec) {
    if (!(sec > 0)) return;
    // 오븐: 굽는 동안 김, 타기 시작하면 연기
    for (var i = 0; i < game.oven.length; i++) {
      var s = game.oven[i];
      if (!s || s.stage !== 'baking') continue;
      var burning = s.bake > R.BAKE.perfectEnd;
      game.steamClock[i] -= sec;
      if (game.steamClock[i] <= 0) {
        game.steamClock[i] = burning ? rand(0.08, 0.16) : rand(0.35, 0.6);
        var x = OVEN_SLOT_X[i] + OVEN_SLOT.w / 2 + rand(-8, 8);
        addParticle({ x: x, y: OVEN_SLOT.y + 4, vx: rand(-6, 6), vy: burning ? rand(-34, -22) : rand(-22, -14), life: burning ? 1.1 : 0.9, color: burning ? FX_COLORS.smoke : FX_COLORS.steam, w: burning ? 3 : 2, h: burning ? 3 : 2, grow: burning ? 2.5 : 1.5 });
      }
    }
    // 갓 묻힌 막대: 초콜릿이 뚝뚝 떨어진다(작업대·들고 있을 때·날아갈 때 모두).
    var all = wetCandidates();
    for (var j = 0; j < all.length; j++) {
      var w = all[j];
      if (!w || !hasChoco(w) || !(w.wetUntil > game.elapsed)) {
        if (w && w.el.classList.contains('wet') && !(w.wetUntil > game.elapsed)) w.el.classList.remove('wet');
        continue;
      }
      w.dripClock = (w.dripClock || 0) - sec;
      if (w.dripClock <= 0) {
        // 갓 꺼냈을 때는 자주, 마를수록 드물게
        var wet = (w.wetUntil - game.elapsed) / DRIP.seconds;
        w.dripClock = DRIP.interval * rand(0.6, 1.4) / Math.max(0.25, wet);
        w.dripPeriod = w.dripClock;
        drip(w);
      }
    }
  }

  function updateParticles(sec) {
    var ps = game.particles;
    for (var i = ps.length - 1; i >= 0; i--) {
      var p = ps[i];
      p.age += sec;
      if (p.drag) { p.vx -= p.vx * p.drag * sec; p.vy -= p.vy * p.drag * sec; }
      p.vy += p.g * sec;
      p.x += p.vx * sec;
      p.y += p.vy * sec;
      if (p.grow) { p.w += p.grow * sec; p.h += p.grow * sec; }
      if (p.floor != null && p.y >= p.floor && p.vy > 0) {
        var land = p.land;
        ps.splice(i, 1);
        if (land === 'splat') {
          addParticle({ x: p.x - 2, y: p.floor - 1, vx: 0, vy: 0, life: 0.9, color: FX_COLORS.choco, w: 5, h: 1 });
        } else if (land === 'ripple') {
          addParticle({ x: p.x - 3, y: p.floor - 1, vx: -14, vy: 0, life: 0.35, color: FX_COLORS.chocoHi, w: 2, h: 1, drag: 4 });
          addParticle({ x: p.x + 1, y: p.floor - 1, vx: 14, vy: 0, life: 0.35, color: FX_COLORS.chocoHi, w: 2, h: 1, drag: 4 });
        }
        continue;
      }
      if (p.age >= p.life) ps.splice(i, 1);
    }
  }

  function drawParticles() {
    if (!fx) return;
    fx.setTransform(1, 0, 0, 1, 0, 0);
    fx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    // 캔버스는 보이는 창 왼쪽 끝(camX - sideX)에 붙어 있으므로 작업 공간 좌표를 그만큼 민다
    fx.setTransform(1, 0, 0, 1, -Math.round(camX - sideX), 0);
    var ps = game.particles;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      var fade = p.floor != null && p.land ? 1 : 1 - p.age / p.life;
      fx.globalAlpha = clamp(fade, 0, 1);
      fx.fillStyle = p.color;
      fx.fillRect(Math.round(p.x), Math.round(p.y), Math.max(1, Math.round(p.w)), Math.max(1, Math.round(p.h)));
    }
    fx.globalAlpha = 1;
    // 갓 묻힌 막대 끝에 맺혀 늘어지는 초콜릿 방울(떨어지기 직전까지 점점 길어진다)
    var all = wetCandidates();
    fx.fillStyle = FX_COLORS.choco;
    for (var j = 0; j < all.length; j++) {
      var w = all[j];
      if (!w || !hasChoco(w) || !(w.wetUntil > game.elapsed)) continue;
      var grow = w.dripPeriod ? 1 - clamp(w.dripClock / w.dripPeriod, 0, 1) : 0;
      var tip = stickPoint(w, 0, STICK_L / 2);
      var len = 1 + Math.round(grow * 5);
      fx.fillRect(Math.round(tip.x) - 1, Math.round(tip.y), 3, len);
      if (len > 3) fx.fillRect(Math.round(tip.x) - 2, Math.round(tip.y) + len - 2, 5, 2);
    }
  }

  // ───────────── 반죽 기계 ─────────────
  function onMachine() {
    if (!game || !game.running || game.paused || game.overIn !== null) return;
    var m = game.machine;
    machineEl.classList.remove('press', 'deny');
    void machineEl.offsetWidth; // 애니메이션 다시 시작
    // 다 쓴 기계를 누르면 그때부터 반죽을 다시 만든다
    if (R.startMaking(m)) {
      machineEl.classList.add('press');
      updateDoughGauge();
      return;
    }
    // 반죽은 기계 바로 아래 더미에만 떨어진다. 그 더미가 최대 개수만큼 쌓였으면 뽑지 않는다.
    var layer = R.stackLanding(benchItems(), MACHINE_CHUTE.x, STICK_L);
    var spot = !m.making && layer < R.BENCH_MAX_LAYERS ? { x: MACHINE_CHUTE.x, layer: layer } : null;
    if (!spot) {
      machineEl.classList.add('deny');
      if (!m.making) pop('작업대가 가득!', MACHINE_CHUTE.x, MACHINE_CHUTE.y - 40, 'over');
      return;
    }
    machineEl.classList.add('press');
    R.useDough(m);
    updateDoughGauge();
    var s = { id: nextStickId++, stage: 'dough', bake: 0, depth: 0, previewDepth: null, angle: 0, spin: 0 };
    createStickEl(s);
    // 기계 입구에서 나와 작업대 위로 떨어지며 눕는다
    s.cx = MACHINE_CHUTE.x;
    s.cy = MACHINE_CHUTE.y + STICK_L / 2 - 34;
    renderStick(s);
    putOnBench(s, spot);
    s.el.classList.add('spawn');
    setTimeout(function () { s.el.classList.remove('spawn'); }, 260);
    moveHome(s, DROP_SEC, easeIn, function () {
      burst(s.cx, s.cy + 3, 5, FX_COLORS.dough, 45, 0.35, 1);
    });
  }

  // ───────────── 드래그 ─────────────
  function hitTarget(p) {
    if (kaguyaShown && inRect(p, kaguyaHit())) return { kind: 'kaguya' };
    if (inRect(p, AREA.oven)) {
      var idx = Math.floor((p.x - (OVEN_SLOT_X[0] - (OVEN_SLOT.step - OVEN_SLOT.w) / 2)) / OVEN_SLOT.step);
      return { kind: 'oven', index: clamp(idx, 0, R.OVEN_SLOTS - 1) };
    }
    if (inRect(p, AREA.choco)) return { kind: 'choco' };
    if (inRect(p, AREA.sprinkle)) return { kind: 'sprinkle' };
    if (inRect(p, AREA.tray)) return { kind: 'tray' };
    // 그 밖의 어디든: 책상 위 그 자리에 눕힌다
    return { kind: 'bench' };
  }

  // 오븐에서 집는 순간 baked 로 바뀌므로, 규칙의 단계 이름은 그대로 쓴다.
  function ruleStage(s) { return s.stage === 'baking' ? 'baked' : s.stage; }

  function onStickDown(e) {
    if (!game || !game.running || game.paused || drag || game.overIn !== null) return;
    if (e.button != null && e.button > 0) return;
    var s = e.currentTarget._stick;
    if (!s || s.piled || s.eating) return;
    // 스파클링 트레이에서 눕거나 뒤집히는 중에는 잡지 않는다(묻는 순간을 놓치지 않게)
    if (s.place.kind === 'sprinkle' && s.move) return;
    e.preventDefault();
    try { s.el.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    stopMoving(s);
    // 날아가는 막대도 잡을 수 있다. 던지기 전에 어디서 왔는지는 그대로 이어받는다.
    var flung = s.fling;
    stopFling(s);
    var p = toWorld(e.clientX, e.clientY);
    var fromOven = s.place.kind === 'oven';
    if (fromOven && s.stage === 'baking') {
      // 집는 순간 굽기 판정(덜 구웠으면 다시 넣어 더 구울 수 있다)
      s.stage = 'baked';
      var j = R.judgeBake(s.bake);
      var hp = homePoint(s);
      pop(j.label, hp.x, OVEN_SLOT.y - 34, j.grade);
      if (j.grade === 'perfect') sparkle(hp.x, OVEN_SLOT.y + 10);
      else if (game.endless && j.grade === 'over') {
        // 무한 모드: 탄 막대는 되돌릴 수 없으니 바로 실수
        missStick(s);
        return;
      }
    }
    // 잡은 점을 막대 좌표로 바꾼다(그 점이 흔들림의 축이 된다).
    var dx = p.x - s.cx;
    var dy = p.y - s.cy;
    var c = Math.cos(s.angle);
    var sn = Math.sin(s.angle);
    var q = clamp(dx * c + dy * sn, -STICK_T, STICK_T);
    var ly = clamp(-dx * sn + dy * c, -STICK_L / 2, STICK_L / 2);
    // 똑바로 선 채 균형을 잡고 있지 않도록 살짝 흔들어 둔다.
    s.spin = rand(-0.6, 0.6);
    // 작업대에서 집으면 바로 빼낸다(위에 있던 막대들이 내려앉는다). 원래 x 는 기억해 둔다.
    var benchX = flung ? flung.benchX : null;
    if (s.place.kind === 'bench') {
      benchX = s.bx;
      takeFromBench(s);
      s.place = { kind: 'hand' };
    }
    drag = {
      stick: s, pointerId: e.pointerId, fromOven: fromOven, benchX: benchX,
      q: q, s: ly, px: p.x, py: p.y, lastX: p.x, lastY: p.y, vx: 0, vy: 0,
      clientX: e.clientX, clientY: e.clientY, // 카메라가 움직여도 손 자리를 다시 계산할 수 있게 창 좌표도 둔다
      downAt: performance.now(), downX: e.clientX, downY: e.clientY, // 톡 누름(뒤집기) 판정용
      dip: R.dipStart(), dipEnd: 'bottom', prevTip: null, blockedHint: false,
      leftOven: !fromOven   // 오븐에서 꺼낸 막대는 오븐 구역을 한 번 벗어나야 다시 넣을 수 있다
    };
    s.el.classList.add('dragging');
  }

  function onStickMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.clientX = e.clientX;
    drag.clientY = e.clientY;
    var p = toWorld(e.clientX, e.clientY);
    drag.px = p.x;
    drag.py = p.y;
  }

  // 막대를 든 손이 창 가장자리 가까이 있으면 그쪽으로 작업 공간을 움직인다.
  function edgeScroll(d, sec) {
    if (!(sec > 0)) return;
    var hx = toStage(d.clientX, d.clientY).x;
    var left = -sideX + EDGE_SCROLL.zone;
    var right = STAGE_W + sideX - EDGE_SCROLL.zone;
    var push = 0;
    if (hx < left) push = -Math.min(1, (left - hx) / EDGE_SCROLL.zone);
    else if (hx > right) push = Math.min(1, (hx - right) / EDGE_SCROLL.zone);
    if (push) setCamera(camX + push * EDGE_SCROLL.speed * sec);
  }

  // 매 프레임: 손 위치를 따라가며 진자처럼 흔들리고, 초콜릿 깊이와 카구야 등장을 갱신한다.
  function updateDrag(sec) {
    var d = drag;
    if (!d) return;
    var s = d.stick;
    edgeScroll(d, sec);
    var hand = toWorld(d.clientX, d.clientY);
    d.px = hand.x;
    d.py = hand.y;
    if (sec > 0) {
      // 손 속도는 살짝 부드럽게, 가속도는 그 변화량
      var vx = (d.px - d.lastX) / sec;
      var vy = (d.py - d.lastY) / sec;
      var nvx = d.vx + (vx - d.vx) * 0.5;
      var nvy = d.vy + (vy - d.vy) * 0.5;
      var ax = (nvx - d.vx) / sec;
      var ay = (nvy - d.vy) / sec;
      d.vx = nvx; d.vy = nvy;
      d.lastX = d.px; d.lastY = d.py;
      var st = R.swingStep({ angle: s.angle, spin: s.spin }, { q: d.q, s: d.s }, { x: ax, y: ay }, sec, STICK_SIZE);
      s.angle = st.angle;
      s.spin = st.spin;
      // 초콜릿 속에서는 끈적해서 흔들림이 금방 잦아든다
      if (d.dip && d.dip.phase === 'in') s.spin *= Math.exp(-R.CHOCO_DRAG * sec);
    }
    var p = { x: d.px, y: d.py };
    var target = hitTarget(p);
    if (!d.leftOven && !inRect(p, AREA.oven)) d.leftOven = true;
    // 구운 막대(오븐에서 집는 순간 baked)부터는 들고 있기만 해도 카구야가 나온다.
    var edible = R.canDrop(ruleStage(s), 'kaguya');
    if (edible && (!kaguyaShown || kaguyaHideTimer)) setKaguya(true);
    else if (!edible && kaguyaShown) setKaguya(false);
    var overKaguya = !!(kaguyaShown && target && target.kind === 'kaguya');

    // 카구야 위로 가져가면 막대가 카구야 크기에 맞게 줄어들고, 벗어나면 원래 크기로 돌아온다.
    var sc = s.scale == null ? 1 : s.scale;
    var toSc = overKaguya ? KAGUYA_STICK_SCALE : 1;
    if (sec > 0) sc += (toSc - sc) * (1 - Math.exp(-STICK_SCALE_RATE * sec));
    if (Math.abs(sc - toSc) < 0.005) sc = toSc;
    s.scale = sc;

    // 잡은 점이 손 위치에 오도록 중심을 정한다(줄어든 만큼 잡은 점도 중심 쪽으로 당긴다).
    // 책상·통 벽·트레이는 뚫지 못한다. 옆에서 막히면 막대가 스스로 벽을 넘어 손 쪽으로 간다(followHand).
    var c = Math.cos(s.angle);
    var sn = Math.sin(s.angle);
    var anchorX = d.px - (d.q * c - d.s * sn) * sc;
    var anchorY = d.py - (d.q * sn + d.s * c) * sc;
    var held = followHand(s, d, anchorX, anchorY, sec);
    // 위에서 눌러 막혔다면(트레이·책상 위로 내리는 중) 잡은 점을 축으로 기울어 그 위에 눕는다
    if (held && anchorY - s.cy > 1 && Math.abs(anchorX - s.cx) < 2) pivotOnSurface(s, d, sc);
    renderStick(s);
    setPotFront(stickInPot(s));
    // 초콜릿만 묻힌 막대를 든 채 스파클링 트레이에 눕혀 대면, 닿는 순간 아래 면이 묻는다
    // 닿은 채 살짝 떨려도 한 번만 묻도록, 다음 접촉은 막대를 확실히 들어 올린 뒤부터 센다
    if (s.stage === 'dipped') {
      if (!d.sprTouch && touchesSprinkle(s, 0)) {
        d.sprTouch = true;
        coatFace(s, faceDown(s.angle), 'touch');
      } else if (d.sprTouch && !touchesSprinkle(s, 8)) {
        d.sprTouch = false;
      }
    }

    kaguyaEl.classList.toggle('hover', overKaguya);
    // 막대를 입 가까이 가져오면 입을 벌린다(먹은 뒤 연출 중에는 그대로 둔다)
    if (!kaguyaHideTimer) setKaguyaFace(overKaguya ? 'eat' : null);

    if (s.stage === 'baked' || s.stage === 'dipped') {
      var ends = stickEnds(s);
      var redip = s.stage === 'dipped';
      // 담그는 중이면 처음 담근 끝을, 아니면 지금 아래쪽에 있는 끝을 본다.
      // 이미 묻힌 막대는 초콜릿 쪽(막대 좌표 아래 끝)으로만 다시 담근다.
      var endName = redip ? 'bottom' : d.dip.phase === 'in' ? d.dipEnd : (ends.bottom.y >= ends.top.y ? 'bottom' : 'top');
      var tip = ends[endName];
      var other = endName === 'bottom' ? ends.top : ends.bottom;
      var overPot = tip.x >= POT.x + 3 && tip.x <= POT.x + POT.w - 3;
      var depth = tip.y >= other.y ? R.dipDepth(ends.top.y, ends.bottom.y, SURFACE_Y) : 0;
      var prevTipY = d.prevTip ? d.prevTip[endName] : tip.y;
      var res = R.dipStep(d.dip, { tipY: tip.y, prevTipY: prevTipY, surfaceY: SURFACE_Y, overPot: overPot, depth: depth });
      d.prevTip = { top: ends.top.y, bottom: ends.bottom.y };
      d.dip = res;
      if (res.event === 'enter') {
        // 수면과 만나는 곳에서 튄다
        d.dipEnd = endName;
        var t = (SURFACE_Y - other.y) / ((tip.y - other.y) || 1);
        splash(other.x + (tip.x - other.x) * clamp(t, 0, 1));
      } else if (res.event === 'blocked' && !d.blockedHint) {
        // 수면 아래 높이에서 옆으로 밀고 들어오면 통 벽에 막힌다
        d.blockedHint = true;
        pop('위에서 담가요!', POT.x + POT.w / 2, SURFACE_Y - 34, 'under');
      }
      if (res.event === 'done') {
        confirmDip(s, d);
      } else {
        // 다시 담글 때는 이미 묻은 높이보다 낮아지지 않는다
        var shown = redip ? Math.max(s.depth || 0, res.max) : res.max;
        s.previewDepth = res.phase === 'in' ? shown : null;
        s.previewEnd = d.dipEnd;
        if (res.phase === 'in') setChocoGauge(shown);
        else resetChocoGauge();
        paintStick(s);
      }
    }
  }

  // ───────────── 들고 있는 막대가 물건에 막히기 ─────────────
  // 막대를 굵기 STICK_T 인 막대기(가운데 선 위의 점들)로 보고, 단단한 물건(SOLIDS)과 겹치면
  // 가장 얕게 빠져나오는 쪽으로 밀어낸다. 손이 빠르게 움직여도 얇은 통 벽을 건너뛰지 않도록
  // 3px 씩 나눠 옮기며 매번 밀어낸다. 통은 양옆 벽만 단단하고 위가 열려 있어 위에서 담글 수 있다.
  function stickSamples(s) {
    var pts = [];
    for (var k = 0; k <= 12; k++) pts.push(stickPoint(s, 0, -STICK_L / 2 + (k / 12) * STICK_L));
    return pts;
  }
  // 겹친 곳 중 가장 깊은 곳을 빼내는 밀기. 겹치지 않았으면 null.
  function stickPush(s) {
    var r = STICK_T / 2;
    var pts = stickSamples(s);
    var best = null;
    for (var i = 0; i < SOLIDS.length; i++) {
      var b = SOLIDS[i];
      for (var k = 0; k < pts.length; k++) {
        var p = pts[k];
        var l = p.x - (b.x - r), rt = (b.x + b.w + r) - p.x, u = p.y - (b.y - r), dn = (b.y + b.h + r) - p.y;
        if (!(l > 0 && rt > 0 && u > 0 && dn > 0)) continue;
        var depth = Math.min(l, rt, u, dn);
        if (best && best.depth >= depth) continue;
        if (depth === u) best = { depth: depth, x: 0, y: -u, solid: i };
        else if (depth === l) best = { depth: depth, x: -l, y: 0, solid: i };
        else if (depth === rt) best = { depth: depth, x: rt, y: 0, solid: i };
        else best = { depth: depth, x: 0, y: dn, solid: i };
      }
    }
    return best;
  }
  function resolveStick(s) {
    var pushed = false;
    for (var i = 0; i < 6; i++) {
      var push = stickPush(s);
      if (!push) break;
      s.cx += push.x;
      s.cy += push.y;
      pushed = true;
    }
    return pushed;
  }
  function moveHeld(s, tx, ty) {
    // 지금 자리에서 돌기만 해도 박힐 수 있으므로 먼저 빼내고, 막혔으면 흔들림을 줄인다
    if (resolveStick(s)) s.spin *= 0.6;
    var dx = tx - s.cx;
    var dy = ty - s.cy;
    var steps = Math.min(60, Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) / 3)));
    for (var i = 0; i < steps; i++) {
      s.cx += dx / steps;
      s.cy += dy / steps;
      if (resolveStick(s)) s.spin *= 0.9;
    }
  }

  // ───────────── 막대의 자아: 막히면 스스로 손 쪽으로 돌아간다 ─────────────
  // 평소에는 손에 딱 붙어 따라간다. 통 벽·트레이처럼 옆에서 막는 물건에 걸리면(손과 가로로 벌어지면)
  // 손에서 잠깐 떨어져 스스로 움직인다: 벽 윗면 위로 떠올라(detour) 넘어간 뒤, 손까지 곧게 갈 수 있게 되면
  // 부드럽게 따라붙고(catch), 다 붙으면 다시 손에 딱 붙는다. 책상(바닥)에 눌린 건 막힌 것으로 보지 않는다.
  // blockPx: 이만큼은 벽에 기대 손과 벌어져도 참는다(담그다 손이 살짝 벽 밖으로 나가도 막대가 튀어나오지 않게)
  // waitSec: 그 이상 벌어진 채 이만큼 버텨야 스스로 움직이기 시작한다(벽에 잠깐 스친 정도로는 움직이지 않게)
  var SELF = { blockPx: 30, waitSec: 0.2, clear: 5, gain: 8, minSpeed: 150, maxSpeed: 520, catchRate: 12, doneDist: 1.5 };

  // 손 자리(tx, ty)로 곧게 옮겨 보면 막대가 어디서 멈추는지(실제 막대는 건드리지 않는다)
  function sweepCopy(s, tx, ty) {
    var g = { cx: s.cx, cy: s.cy, angle: s.angle };
    resolveStick(g);
    var dx = tx - g.cx;
    var dy = ty - g.cy;
    var steps = Math.min(60, Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) / 3)));
    for (var i = 0; i < steps; i++) {
      g.cx += dx / steps;
      g.cy += dy / steps;
      resolveStick(g);
    }
    return g;
  }
  // 곧게 가도 가로로 막히지 않으면 멈출 자리를, 막히면 null
  function reachable(s, tx, ty) {
    var g = sweepCopy(s, tx, ty);
    return Math.abs(tx - g.cx) <= SELF.blockPx ? g : null;
  }
  // dir(+1 오른쪽 / -1 왼쪽) 쪽 바로 앞에서 옆으로 막는 물건(책상 제외). 없으면 null
  function wallAhead(s, dir) {
    var push = stickPush({ cx: s.cx + dir * 3, cy: s.cy, angle: s.angle });
    return push && push.solid > 0 && push.x !== 0 ? SOLIDS[push.solid] : null;
  }
  function lowestY(s) {
    var e = stickEnds(s);
    return Math.max(e.top.y, e.bottom.y);
  }
  // 남은 거리에 비례하되 너무 느리거나 빠르지 않게(가까워질수록 살살 멈춘다)
  function selfStep(dist, sec) {
    return Math.min(dist, clamp(dist * SELF.gain, SELF.minSpeed, SELF.maxSpeed) * sec);
  }
  // 벽을 넘는 한 걸음: 벽이 앞에 있으면 위로 떠오르고, 벽보다 높아졌으면 손 쪽으로 옆으로 간다
  function detourStep(s, d, tx, sec) {
    var dx = tx - s.cx;
    var dir = dx >= 0 ? 1 : -1;
    var wall = wallAhead(s, dir);
    if (wall) {
      var need = lowestY(s) - (wall.y - STICK_T / 2 - SELF.clear);
      moveHeld(s, s.cx, s.cy - selfStep(Math.max(need, 1), sec));
    } else if (Math.abs(dx) > 0.5) {
      moveHeld(s, s.cx + dir * selfStep(Math.abs(dx), sec), s.cy);
    } else {
      d.auto.mode = 'catch'; // 더 갈 데가 없으면 갈 수 있는 데까지 따라붙는다
    }
  }

  // 들고 있는 막대를 손 자리(tx, ty)로 옮긴다. 손에 딱 붙어 있으면 true.
  function followHand(s, d, tx, ty, sec) {
    if (!d.auto) {
      moveHeld(s, tx, ty);
      var gap = tx - s.cx;
      if (Math.abs(gap) <= SELF.blockPx || !wallAhead(s, gap > 0 ? 1 : -1)) {
        d.blockedFor = 0;
        return true;
      }
      // 막힌 채로 잠깐은 벽에 기대 있기만 한다
      d.blockedFor = (d.blockedFor || 0) + (sec > 0 ? sec : 0);
      if (d.blockedFor < SELF.waitSec) return false;
      d.blockedFor = 0;
      d.auto = { mode: 'detour' };
      return false;
    }
    if (!(sec > 0)) return false;
    var stop = reachable(s, tx, ty);
    if (d.auto.mode === 'detour') {
      if (stop) d.auto.mode = 'catch';
      else { detourStep(s, d, tx, sec); return false; }
    }
    // catch: 손이 다시 벽 너머로 가면 또 넘어가고, 아니면 멈출 자리로 부드럽게 다가간다
    if (!stop) { d.auto.mode = 'detour'; return false; }
    var cx = stop.cx - s.cx;
    var cy = stop.cy - s.cy;
    var dist = Math.sqrt(cx * cx + cy * cy);
    if (dist <= SELF.doneDist) {
      d.auto = null;
      moveHeld(s, tx, ty);
      return true;
    }
    var step = Math.max(dist * (1 - Math.exp(-SELF.catchRate * sec)), Math.min(dist, SELF.minSpeed * sec));
    moveHeld(s, s.cx + cx / dist * step, s.cy + cy / dist * step);
    return false;
  }

  // 손이 막대를 바닥 쪽으로 누르고 있으면, 잡은 점(손)을 축으로 막대를 지금 기운 쪽으로 돌려
  // 아무것도 뚫지 않는 가장 가까운 각도를 찾는다. 찾으면 그 자세로 손에 붙어 있고 흔들림은 멈춘다.
  function pivotOnSurface(s, d, sc) {
    var keep = { cx: s.cx, cy: s.cy, angle: s.angle };
    var lean = Math.abs(Math.sin(s.angle)) > 0.02 ? (Math.sin(s.angle) > 0 ? 1 : -1) : (d.vx >= 0 ? -1 : 1);
    function place(a) {
      var c = Math.cos(a);
      var sn = Math.sin(a);
      s.angle = a;
      s.cx = d.px - (d.q * c - d.s * sn) * sc;
      s.cy = d.py - (d.q * sn + d.s * c) * sc;
      return !stickPush(s);
    }
    for (var k = 1; k <= 40; k++) {
      if (place(keep.angle + lean * k * 0.04) || place(keep.angle - lean * k * 0.04)) {
        s.spin = 0;
        return true;
      }
    }
    s.cx = keep.cx;
    s.cy = keep.cy;
    s.angle = keep.angle;
    return false;
  }

  // 초콜릿 묻은 부분이 옆으로 누운 채(세로에서 60도 넘게 기움) 트레이 알갱이에 닿아 있는가.
  // margin 만큼 떠 있어도 닿은 것으로 본다(들어 올렸는지 볼 때 쓴다).
  function touchesSprinkle(s, margin) {
    if (!margin && Math.abs(Math.cos(s.angle)) > 0.5) return false;
    var choco = STICK_L * (s.depth || 0) / R.CHOCO.max;
    var top = SPR.y + 3 - STICK_T / 2 - 1.5 - (margin || 0);
    for (var k = 0; k <= 4; k++) {
      var p = stickPoint(s, 0, STICK_L / 2 - (k / 4) * choco);
      if (p.x >= SPR.x && p.x <= SPR.x + SPR.w && p.y >= top) return true;
    }
    return false;
  }

  // ───────────── 스파클링 트레이 ─────────────
  // 눕힌 각도에서 아래를 향한 면. 막대 좌표의 +가로(오른쪽, b 면)가 화면 아래를 보면 b.
  function faceDown(angle) { return Math.sin(angle) > 0 ? 'b' : 'a'; }

  // 막대를 트레이에 옆으로 눕힌다. flip 이면 지금 누운 자세에서 뒤집는다.
  function layOnSprinkle(s, flip) {
    setKaguya(false);
    if (flip) {
      s.layAngle = (s.layAngle + Math.PI) % TAU;
      s.el.classList.remove('flip');
      void s.el.offsetWidth;
      s.el.classList.add('flip');
    } else {
      freePlace(s);
      s.layAngle = ((lyingAngle(s.angle) % TAU) + TAU) % TAU;
      s.place = { kind: 'sprinkle' };
      game.sprinkleSlot = s;
    }
    var p = homePoint(s);
    // 각도는 가까운 쪽으로 돈다(뒤집을 때는 반 바퀴)
    var ta = p.angle + nearestTurn(s.angle - p.angle);
    if (flip) ta = s.angle + Math.PI;
    moveTo(s, p.x, p.y, ta, flip ? 0.28 : RETURN_SEC, flip ? easeBack : easeOut, function () {
      s.angle = s.layAngle;
      renderStick(s);
      coatFace(s, faceDown(s.layAngle), flip ? 'flip' : 'lay');
    });
  }

  // 트레이에 닿은 면에 스파클링이 묻는다. 두 면이 다 묻으면 완성(sprinkled).
  // how: 'lay' 놓아서 눕힘, 'flip' 트레이 위에서 뒤집음, 'touch' 든 채로 댐.
  // 든 채로 묻힌 면 그대로 놓는 건 흔한 일이라, 놓을 때 같은 면이면 '뒤집어요!' 를 띄우지 않는다.
  function coatFace(s, face, how) {
    if (s.stage !== 'dipped') return;
    if (how !== 'touch' && s.place.kind !== 'sprinkle') return;
    var r = R.sprinkleCoat(s.sprinkle || R.sprinkleStart(), face);
    s.sprinkle = r.state;
    var choco = STICK_L * (s.depth || 0) / R.CHOCO.max;
    var mid = stickPoint(s, 0, STICK_L / 2 - choco / 2);
    for (var i = 0; i < 8; i++) {
      var color = SPRINKLE_COLORS[Math.floor(Math.random() * SPRINKLE_COLORS.length)];
      addParticle({ x: mid.x + rand(-choco / 2, choco / 2), y: SPR.y - 1, vx: rand(-30, 30), vy: rand(-70, -30), g: 500, life: 0.5, color: color, w: 1, h: 2, floor: SPR.y, land: 'vanish' });
    }
    paintStick(s);
    if (R.sprinkleDone(s.sprinkle)) {
      s.stage = 'sprinkled';
      pop('완성!', mid.x, SPR.y - 40, 'perfect');
      sparkle(mid.x, mid.y - 6);
    } else if (r.counted) {
      var n = R.SPRINKLE.coatsPerSide;
      pop((face === 'a' ? '앞면 ' : '뒷면 ') + s.sprinkle[face] + '/' + n, mid.x, SPR.y - 40, 'under');
    } else if (how !== 'lay') {
      pop('뒤집어요!', mid.x, SPR.y - 40, 'under');
    }
  }

  // 막대 아래쪽 끝이 통 위에서 수면보다 내려가 있으면 통 안에 들어간 것으로 본다.
  function stickInPot(s) {
    var ends = stickEnds(s);
    var low = ends.bottom.y >= ends.top.y ? ends.bottom : ends.top;
    return low.y > SURFACE_Y && low.x >= POT.x && low.x <= POT.x + POT.w;
  }
  // 담그는 동안에는 통을 막대보다 앞에 그려, 막대가 통을 뚫고 나와 보이지 않게 한다.
  function setPotFront(on) { potEl.classList.toggle('front', !!on); }

  // 담근 깊이(그동안 들어간 가장 깊은 곳)로 초콜릿을 확정한다. 들고 있는 채로도 묻은 채 유지된다.
  // 이미 묻힌 막대를 다시 담그면 더 깊이 들어간 만큼만 늘어난다. 확정한 뒤에도 들고 있는 채로 또 담글 수 있다.
  function confirmDip(s, d) {
    var redip = s.stage === 'dipped';
    var depth = d.dip.max;
    d.dip = R.dipStart();
    d.prevTip = null;
    s.previewDepth = null;
    resetChocoGauge();
    if (!(depth > 0)) { paintStick(s); return; }
    if (redip) depth = Math.max(s.depth || 0, depth);
    // 더 깊이 담그면 새 초콜릿이 스파클링을 덮으므로 처음부터 다시 묻힌다
    if (!redip || depth > (s.depth || 0)) s.sprinkle = null;
    // 위쪽 끝을 담갔다면 막대 좌표를 뒤집어, 초콜릿 쪽을 늘 '아래 끝'으로 둔다(잡은 점도 같이 뒤집어 자세는 그대로).
    if (!redip && d.dipEnd === 'top') {
      s.angle += Math.PI;
      d.q = -d.q;
      d.s = -d.s;
    }
    var tip = stickPoint(s, 0, STICK_L / 2);
    s.stage = 'dipped';
    s.depth = depth;
    s.wetUntil = game.elapsed + DRIP.seconds;
    s.dripClock = 0.03;
    s.el.classList.add('wet');
    var cj = R.judgeChoco(depth);
    pop(cj.label, tip.x, SURFACE_Y - 34, cj.grade);
    if (cj.grade === 'perfect') sparkle(tip.x, SURFACE_Y - 8);
    paintStick(s);
    // 무한 모드: 넘치게 묻힌 건 되돌릴 수 없으니 바로 실수(덜 묻었으면 다시 담그면 된다)
    if (game.endless && cj.grade === 'over') missStick(s);
  }

  function onStickUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    var d = drag;
    var p = toWorld(e.clientX, e.clientY);
    d.px = p.x;
    d.py = p.y;
    drag = null;
    // 스파클링 트레이 위 막대를 짧게 톡 누르고 떼면 뒤집기
    var tap = d.stick.place.kind === 'sprinkle' && performance.now() - d.downAt < TAP.ms &&
      Math.abs(e.clientX - d.downX) / scale < TAP.px && Math.abs(e.clientY - d.downY) / scale < TAP.px;
    finishDrag(d, tap ? { kind: 'sprinkle', flip: true } : hitTarget(p));
  }

  // pointercancel 또는 포인터 유실: 잘못 놓은 것과 같이 처리한다.
  function onStickCancel(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    var d = drag;
    drag = null;
    finishDrag(d, null);
  }

  // 오븐 칸을 비운다(작업대 막대는 집는 순간 이미 빠져 있다).
  function freePlace(s) {
    if (s.place.kind === 'oven' && game.oven[s.place.index] === s) game.oven[s.place.index] = null;
    if (s.place.kind === 'sprinkle' && game.sprinkleSlot === s) game.sprinkleSlot = null;
  }

  function finishDrag(d, target) {
    var s = d.stick;
    s.el.classList.remove('dragging');
    setPotFront(false);
    hideSprinkleGauge();
    try { s.el.releasePointerCapture(d.pointerId); } catch (e) { /* 이미 풀림 */ }
    // 초콜릿에 담근 채로 놓으면 그때까지 묻은 깊이로 확정한다.
    if ((s.stage === 'baked' || s.stage === 'dipped') && d.dip && d.dip.phase === 'in') confirmDip(s, d);
    if (s.broken) return; // 무한 모드에서 실수로 부서졌다
    s.previewDepth = null;
    resetChocoGauge();

    // 스파클링 트레이에 누워 있는 막대를 톡 누르면 그 자리에서 뒤집는다
    if (target && target.flip && s.place.kind === 'sprinkle') {
      layOnSprinkle(s, true);
      return;
    }

    // 오븐·스파클링 트레이·쟁반·카구야 위에서 놓으면 거기 넣는다.
    if (target && target.kind === 'oven' && !canReturnToOven(s, d, target.index)) target = null;
    // 초콜릿만 묻힌 막대는 쟁반에 올릴 수 없다
    if (target && target.kind === 'tray' && s.stage === 'dipped') pop('스파클링을 묻혀요!', PILE.cx, TRAY.y - 30, 'under');
    if (target && target.kind !== 'bench' && dropOn(s, target)) return;

    // 손을 빠르게 움직이며 놓으면 던진다.
    var speed = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
    if (speed >= FLING.minSpeed) {
      startFling(s, d, speed);
      return;
    }

    // 그 밖에는 어떤 단계든 놓은 자리(x)의 책상 위에 눕혀서 쌓는다(물건이 있는 자리면 옆으로 비킨다).
    if (target && layOnBench(s, d.px)) return;

    setKaguya(false);
    paintStick(s);
    returnHome(s, d);
  }

  // 작업대 x 근처에 눕힌다. 자리가 없으면 false.
  function layOnBench(s, x) {
    var spot = benchSpot(x);
    if (!spot) return false;
    setKaguya(false);
    freePlace(s);
    if (s.stage === 'baking') s.stage = 'baked';
    putOnBench(s, spot);
    paintStick(s);
    moveHome(s);
    updateOven();
    return true;
  }

  // 오븐 빈 칸 / 스파클링 트레이 / 쟁반 / 카구야에 넣는다. 넣을 수 없으면 false.
  function dropOn(s, target) {
    if (!target || !R.canDrop(ruleStage(s), target.kind)) return false;
    if (target.kind === 'sprinkle') {
      if (game.sprinkleSlot && game.sprinkleSlot !== s) {
        pop('트레이가 차 있어요', SPR.cx, SPR.y - 40, 'under');
        return false;
      }
      layOnSprinkle(s, false);
      return true;
    }
    if (target.kind === 'oven') {
      var holder = game.oven[target.index];
      if (holder && holder !== s) return false;
      setKaguya(false);
      freePlace(s);
      // 반죽은 처음부터, 이미 구운 막대는 구운 만큼에 이어서 더 굽는다
      if (s.stage === 'dough') s.bake = 0;
      s.stage = 'baking';
      s.place = { kind: 'oven', index: target.index };
      game.oven[target.index] = s;
      paintStick(s);
      moveHome(s);
      updateOven();
      return true;
    }
    if (target.kind === 'tray') {
      setKaguya(false);
      var score = R.scoreStick(s.bake, s.depth);
      // 무한 모드: 완벽하지 않은 막대를 쟁반에 올리면 실수
      if (game.endless && !score.perfect) {
        var why = score.bake.grade !== 'perfect' ? score.bake.label : score.choco.label;
        pop(why, PILE.cx, TRAY.y - 30, 'over');
        missStick(s);
        return true;
      }
      freePlace(s);
      s.piled = true;
      game.tray.push(score);
      var spot = addToPile(s);
      var scoreText = (score.perfect ? '완벽! ' : '') + (score.total >= 0 ? '+' : '') + formatNumber(score.total);
      pop(game.endless ? '+1개' : scoreText,
        PILE.cx, spot.y - 26, score.perfect ? 'perfect' : (score.total < 0 ? 'over' : 'under'));
      if (score.perfect) sparkle(PILE.cx, spot.y);
      updateHud();
      return true;
    }
    if (target.kind === 'kaguya') {
      if (!kaguyaShown) return false;
      freePlace(s);
      game.eaten++;
      s.eating = true;
      s.el.classList.remove('dragging');
      // 입으로 쏙 들어가며 작아진다
      moveTo(s, KAGUYA.mouthX, KAGUYA.mouthY, s.angle, 0.18, easeOut, function () {
        removeStickEl(s);
        burst(KAGUYA.mouthX, KAGUYA.mouthY + 6, 10, FX_COLORS.crumb, 70, 0.6, 1.2);
        burst(KAGUYA.mouthX, KAGUYA.mouthY + 6, 5, FX_COLORS.crumbDark, 60, 0.6, 1.2);
        kaguyaAte();
      }, 0.15);
      kaguyaEl.classList.remove('hover');
      setKaguyaFace('eat');
      return true;
    }
    return false;
  }

  // ───────────── 던지기 ─────────────
  // 날아가는 동안에도 오븐 칸 자리는 그대로 붙잡고 있다(잘 못 떨어지면 returnHome 이 정리한다).
  function startFling(s, d, speed) {
    var k = speed > FLING.maxSpeed ? FLING.maxSpeed / speed : 1;
    s.fling = { vx: d.vx * k, vy: d.vy * k, t: 0, benchX: d.benchX, fromOven: d.fromOven, clearOfOven: !inOvenSlot({ x: s.cx, y: s.cy }) };
    s.spin = clamp(s.spin || 0, -R.SWING.maxSpin, R.SWING.maxSpin);
    game.flying.push(s);
  }

  function stopFling(s) {
    if (!s.fling) return;
    s.fling = null;
    if (!game) return;
    var i = game.flying.indexOf(s);
    if (i >= 0) game.flying.splice(i, 1);
  }

  function updateFlying(sec) {
    if (!(sec > 0)) return;
    for (var i = game.flying.length - 1; i >= 0; i--) {
      var s = game.flying[i];
      var f = s.fling;
      if (!f) continue;
      f.t += sec;
      f.vy += FLING.gravity * sec;
      s.cx += f.vx * sec;
      s.cy += f.vy * sec;
      s.spin *= Math.exp(-FLING.spinDrag * sec);
      s.angle += s.spin * sec;
      // 카구야 앞에서 줄어든 채 던졌다면 날아가며 원래 크기로 돌아온다
      if (s.scale != null && s.scale !== 1) {
        s.scale += (1 - s.scale) * (1 - Math.exp(-STICK_SCALE_RATE * sec));
        if (Math.abs(1 - s.scale) < 0.005) s.scale = 1;
      }
      // 창 양옆 끝에 튕긴다
      var wallL = STICK_T - sideX;
      var wallR = Math.max(STAGE_W + sideX, WORLD_W) - STICK_T;
      if (s.cx < wallL) { s.cx = wallL; f.vx = Math.abs(f.vx) * FLING.bounce; }
      if (s.cx > wallR) { s.cx = wallR; f.vx = -Math.abs(f.vx) * FLING.bounce; }
      // 초콜릿 통 윗면에 떨어지면 튕겨 나온다(던져서는 담글 수 없다)
      if (f.vy > 0 && s.cx >= POT.x && s.cx <= POT.x + POT.w && s.cy >= SURFACE_Y - STICK_L / 2 && s.cy <= SURFACE_Y) {
        s.cy = SURFACE_Y - STICK_L / 2;
        f.vy = -f.vy * FLING.bounce;
        f.vx = f.vx * 0.8 + (s.cx < POT.x + POT.w / 2 ? -60 : 60);
        splash(s.cx);
      }
      renderStick(s);
      if (R.canDrop(ruleStage(s), 'kaguya') && !kaguyaShown) setKaguya(true);

      var here = { x: s.cx, y: s.cy };
      // 오븐 칸 안에서 던지면 칸을 한 번 빠져나간 뒤부터 다시 들어갈 수 있다
      if (!f.clearOfOven && inOvenSlot(here) < 0) f.clearOfOven = true;
      var target = flyTarget(here, f.vy);
      if (target && target.kind === 'oven' && !f.clearOfOven) target = null;
      if (target && R.canDrop(ruleStage(s), target.kind)) {
        stopFling(s);
        if (dropOn(s, target)) continue;
        s.fling = f; // 꽉 찬 오븐 칸처럼 넣을 수 없으면 계속 날아간다
        game.flying.push(s);
      }
      var falling = f.vy > 0;
      var onBench = falling && s.cx >= BENCH.x && s.cx <= BENCH.x + BENCH.w && s.cy >= BENCH.surfaceY - STICK_T * 2;
      var onFloor = falling && s.cy >= FLOOR_Y - STICK_T;
      if (onBench || onFloor || f.t >= FLING.maxSec) landFling(s, f);
    }
  }

  // 날아가는 막대가 들어갈 곳. 놓을 때(hitTarget)보다 좁게, 실제 오븐 칸과 쟁반 바로 위만 본다.
  // 점이 들어 있는 오븐 칸 번호(실제 칸 크기 그대로), 없으면 -1
  function inOvenSlot(p) {
    for (var i = 0; i < OVEN_SLOT_X.length; i++) {
      if (inRect(p, { x: OVEN_SLOT_X[i], y: OVEN_SLOT.y, w: OVEN_SLOT.w, h: OVEN_SLOT.h })) return i;
    }
    return -1;
  }

  // 구운 막대를 오븐에 다시 넣는 건 일부러 넣을 때만: 손이 그 칸 안에 있어야 하고,
  // 오븐에서 막 꺼낸 막대라면 오븐 구역을 한 번 완전히 벗어났다가 돌아와야 한다.
  // (반죽은 예전처럼 오븐 근처에만 놓아도 들어간다)
  function canReturnToOven(s, d, index) {
    if (ruleStage(s) === 'dough') return true;
    return d.leftOven && inOvenSlot({ x: d.px, y: d.py }) === index;
  }

  function flyTarget(p, vy) {
    if (kaguyaShown && inRect(p, kaguyaHit())) return { kind: 'kaguya' };
    for (var i = 0; i < OVEN_SLOT_X.length; i++) {
      if (inRect(p, { x: OVEN_SLOT_X[i], y: OVEN_SLOT.y, w: OVEN_SLOT.w, h: OVEN_SLOT.h })) return { kind: 'oven', index: i };
    }
    if (vy > 0 && inRect(p, { x: TRAY.x, y: TRAY.y - 60, w: TRAY.w, h: 60 + TRAY.h })) return { kind: 'tray' };
    return null;
  }

  // 날아간 막대가 떨어진 곳: 작업대 빈자리에 눕고, 작업대가 가득이면 원래 자리로 돌아간다.
  function landFling(s, f) {
    stopFling(s);
    var x = clamp(s.cx, BENCH.minX, BENCH.maxX);
    if (layOnBench(s, x)) return;
    setKaguya(false);
    paintStick(s);
    returnHome(s, { benchX: f.benchX, fromOven: f.fromOven, px: x });
  }

  // 잘못 놓았을 때 돌아갈 곳. 작업대에서 집었으면 원래 자리(x),
  // 오븐에서 집었으면 작업대(놓은 쪽에 가까운 빈자리), 작업대가 가득이면 오븐 원래 칸(구운 막대는 계속 구워진다).
  function returnHome(s, d) {
    if (d.benchX != null) {
      putOnBench(s, benchSpot(d.benchX) || { x: d.benchX, layer: R.stackLanding(benchItems(), d.benchX, STICK_L) });
    } else if (d.fromOven && s.place.kind === 'oven') {
      var spot = benchSpot(d.px);
      if (spot) {
        game.oven[s.place.index] = null;
        putOnBench(s, spot);
      } else if (s.stage === 'baked') {
        s.stage = 'baking';
      }
    }
    moveHome(s);
    updateOven();
  }

  // ───────────── 빈 곳을 잡고 끌어 옆으로 움직이기 ─────────────
  // 막대·반죽 기계·버튼이 아닌 곳을 누르고 끌면 작업 공간이 손을 따라 옆으로 움직인다.
  // 터치 화면에서는 한 손가락으로 막대를 든 채 다른 손가락으로 끌 수도 있다.
  var pan = null; // { pointerId, startX, startCam }

  function onPanDown(e) {
    if (pan || !game || game.paused) return;
    if (e.button != null && e.button > 0) return;
    if (e.target.closest && e.target.closest('.stick, #machine, button, .play-pause, .play-tutorial')) return;
    e.preventDefault();
    pan = { pointerId: e.pointerId, startX: e.clientX, startCam: camX };
    try { screens.play.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    screens.play.classList.add('panning');
  }
  function onPanMove(e) {
    if (!pan || e.pointerId !== pan.pointerId) return;
    setCamera(pan.startCam - (e.clientX - pan.startX) / scale);
  }
  function onPanEnd(e) {
    if (!pan || e.pointerId !== pan.pointerId) return;
    endPan();
  }
  function endPan() {
    if (!pan) return;
    try { screens.play.releasePointerCapture(pan.pointerId); } catch (err) { /* 이미 풀림 */ }
    pan = null;
    screens.play.classList.remove('panning');
  }

  // ───────────── 로딩 화면 ─────────────
  // 글꼴·이미지·대사·음악이 준비되면 글자가 한꺼번에 점프하고, 원이 커지며 메뉴로 넘어간다.
  var LOADER = {
    minMs: 2600,      // 금방 끝나도 이만큼은 보여 준다(원이 걷힌 뒤 글자 파도가 한 번 이상 보이게)
    maxMs: 10000,     // 네트워크가 죽어도 이보다 오래 붙잡지 않는다
    outroAtMs: 350,   // 점프를 시작하고 원이 커지기 시작할 때까지(글자가 내려오는 동안 사라지게)
    revealMs: 550,    // 원이 화면을 덮을 때까지
    fadeMs: 400       // CSS .kp-loader 의 opacity 전환 시간
  };

  function loaderReady() {
    // 대사 파일과 함께 그 안의 표정·장면 그림까지 받아 둔다(스토리 중에 그림이 늦게 떠 비어 보이지 않게)
    var tasks = Object.keys(DIALOGUE_FILES).map(function (id) {
      return loadDialogue(id).then(function (dlg) { return preloadDialogueImages(dlg); });
    });
    // 화면에 있는 이미지는 스크립트가 넣어 둔 것까지 window load 가 기다려 준다
    tasks.push(new Promise(function (resolve) {
      if (document.readyState === 'complete') resolve();
      else window.addEventListener('load', resolve);
    }));
    if (document.fonts && document.fonts.load) {
      tasks.push(document.fonts.load("bold 11px 'Galmuri11'").catch(function () { /* 기본 글꼴로 진행 */ }));
    }
    tasks.push(new Promise(function (resolve) {
      if (bgm.readyState >= 3) return resolve();
      bgm.addEventListener('canplay', resolve);
      bgm.addEventListener('error', resolve);
    }));
    return Promise.all(tasks);
  }

  function finishLoader() {
    var loader = $('kp-loader');
    loader.classList.add('done');
    setTimeout(function () {
      showMenu();
      $('kp-loader-content').classList.remove('visible');
      $('kp-loader-wipe').classList.add('covering');
      setTimeout(function () {
        loader.classList.add('hidden');
        setTimeout(function () { loader.parentNode.removeChild(loader); }, LOADER.fadeMs);
      }, LOADER.revealMs);
    }, LOADER.outroAtMs);
  }

  function runLoader() {
    var startedAt = Date.now();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        $('kp-loader-wipe').classList.remove('covering');
        $('kp-loader-content').classList.add('visible');
      });
    });
    var limit = new Promise(function (resolve) { setTimeout(resolve, LOADER.maxMs); });
    Promise.race([loaderReady(), limit]).then(function () {
      setTimeout(finishLoader, Math.max(0, LOADER.minMs - (Date.now() - startedAt)));
    });
  }

  // ───────────── 이벤트 연결 ─────────────
  $('btn-start').addEventListener('click', function () {
    if (seen.length === 0) playScript('story', function () { startPlay(false); });
    else startPlay(false);
  });
  $('btn-endless').addEventListener('click', function () { startPlay(true); });
  $('btn-story').addEventListener('click', showStoryList);
  $('btn-story-back').addEventListener('click', showMenu);
  $('btn-ranking').addEventListener('click', function () {
    Ranking.openBoard();
    show('ranking');
  });
  $('btn-ranking-back').addEventListener('click', showMenu);

  // 설정: 슬라이더를 움직이는 동안 음악 볼륨이 바로 바뀌고, 효과음은 손을 뗄 때 한 번 들려준다.
  function bindVolumeSlider(kind, onChange) {
    var input = $('vol-' + kind);
    var out = $('vol-' + kind + '-value');
    function render() {
      input.value = volumeLevel[kind];
      out.textContent = volumeLevel[kind] + '%';
      input.style.setProperty('--vol', volumeLevel[kind] + '%');
    }
    input.addEventListener('input', function () {
      volumeLevel[kind] = clampLevel(input.value);
      render();
      if (onChange) onChange();
    });
    input.addEventListener('change', function () {
      saveVolume();
      if (kind === 'sfx') playSfx(sfxOven);
    });
    render();
  }
  bindVolumeSlider('music', function () {
    menuMusic.applyVolume();
    playMusic.applyVolume();
    introMusic.applyVolume();
  });
  bindVolumeSlider('sfx');
  $('btn-settings').addEventListener('click', function () {
    show('settings');
    $('vol-music').focus();
  });
  $('btn-settings-back').addEventListener('click', showMenu);
  $('btn-back').addEventListener('click', function () { window.location.href = '/main'; });
  $('btn-skip').addEventListener('click', function (e) {
    e.stopPropagation();
    finishScene();
  });
  screens.scene.addEventListener('click', nextLine);
  $('btn-result-ok').addEventListener('click', afterResult);
  // 빠르게 연타해도 클릭이 더블탭으로 먹히지 않도록 누르는 순간 반응한다.
  machineEl.addEventListener('pointerdown', function (e) {
    if (e.button != null && e.button > 0) return;
    e.preventDefault();
    onMachine();
  });
  screens.play.addEventListener('pointerdown', onPanDown);
  screens.play.addEventListener('pointermove', onPanMove);
  screens.play.addEventListener('pointerup', onPanEnd);
  screens.play.addEventListener('pointercancel', onPanEnd);
  screens.play.addEventListener('lostpointercapture', onPanEnd);
  stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  $('btn-pause').addEventListener('click', pauseGame);
  $('btn-tut-prev').addEventListener('click', function () { turnTutorial(-1); });
  $('btn-tut-next').addEventListener('click', function () { turnTutorial(1); });
  $('btn-tut-skip').addEventListener('click', closeTutorial);
  $('btn-pause-resume').addEventListener('click', resumeGame);
  $('btn-pause-restart').addEventListener('click', function () {
    var endless = game && game.endless;
    abandonGame();
    startPlay(endless);
  });
  $('btn-pause-menu').addEventListener('click', function () {
    abandonGame();
    showMenu();
  });
  document.addEventListener('keydown', function (e) {
    // 튜토리얼 카드: ←/→ 로 넘기고, ESC 는 건너뛰기
    if (tutorial) {
      if (e.key === 'ArrowRight') { e.preventDefault(); turnTutorial(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); turnTutorial(-1); }
      else if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); closeTutorial(); }
      return;
    }
    if ((e.key === 'Escape' || e.key === 'Esc') && !screens.play.hidden && game) {
      e.preventDefault();
      if (game.paused) resumeGame();
      else pauseGame();
      return;
    }
    // R: 지금 판을 버리고 같은 모드로 바로 다시 시작한다(일시정지 메뉴의 "다시 시작"과 같다).
    // 한글 자판(ㄱ)에서도 먹도록 e.code 로 보고, Ctrl+R 같은 새로고침 단축키는 건드리지 않는다.
    // 하트를 다 잃고 결과를 기다리는 동안에는 받지 않는다.
    if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey &&
        !screens.play.hidden && game && game.overIn === null) {
      e.preventDefault();
      var endless = game.endless;
      abandonGame();
      startPlay(endless);
      return;
    }
    if (scene && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      nextLine();
    }
  });
  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', fitStage);

  fitStage();
  mountStaticAssets();
  mountKaguyaFaces();
  buildDoughGauge();
  buildSprinkleGauge();
  buildHearts();
  runLoader(); // 준비가 끝나면 메뉴를 연다
})();
