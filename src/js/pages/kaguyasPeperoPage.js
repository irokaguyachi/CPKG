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
    '로고': '../offlineSrc/forEvent/pepero/Img/Kaguya_pepero_LOGO.png',
    '반죽 기계': null,
    '오븐': null,
    '오븐 칸': null,
    '초콜릿 통': null,
    '쟁반': null,
    '작업대': null,
    '카구야': null,
    '반죽': null,
    '막대': null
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

  // 위쪽에 반죽 기계와 오븐, 바닥선(FLOOR_Y)에 작업대·초콜릿 통·쟁반이 있고, 그 사이는 막대를 흔들며 옮기는 빈 공간이다.
  // 초콜릿 통 위쪽은 위에서 담글 수 있게 비워 둔다(오븐과 겹치지 않게).
  var FLOOR_Y = 366;
  var MACHINE_CHUTE = { x: 76, y: 186 };              // 반죽이 나오는 곳(반죽 기계 아래 가운데)
  // 작업대: 반죽 기계 아래에서 오븐 아래까지 이어지는 긴 탁자. 아무 데나 놓을 수 있고 눕혀서 쌓인다.
  var BENCH = { x: 12, y: 338, w: 400, h: 28, surfaceY: 338, minX: 12 + 44, maxX: 412 - 44 };
  var OVEN_SLOT_X = [212, 280, 348];
  var OVEN_SLOT = { y: 60, w: 56, h: 96, step: 68 };
  var POT = { x: 432, y: 238, w: 108, h: 128 };
  var SURFACE_Y = 238;         // 통 윗면 = 초콜릿 수면
  var TRAY = { x: 560, y: 338, w: 104, h: 28 };
  // 놓기 판정 구역. 겹치는 곳은 hitTarget 의 순서대로(오븐이 작업대보다 먼저) 고른다.
  var AREA = {
    bench: { x: 0, y: 196, w: 424, h: 182 },   // 작업대 + 위로 쌓이는 자리
    oven: { x: 188, y: 0, w: 236, h: 236 },    // 오븐 + 바로 아래 여유(막대가 손 아래로 매달려 있어도 넣기 쉽게)
    choco: { x: 426, y: 40, w: 122, h: 338 },  // 통 + 위쪽 깊이 조절 구간
    tray: { x: 556, y: 0, w: 116, h: 378 }     // 쟁반 + 위로 쌓이는 자리
  };
  // 카구야 얼굴(보이는 자리)과 먹이기 판정(조금 넉넉하게)
  var KAGUYA = { x: 596, y: 16, w: 70, h: 70, pad: 8, mouthX: 631, mouthY: 62 };
  var KAGUYA_NEAR_X = 552;     // 먹을 수 있는 막대를 이보다 오른쪽(쟁반 쪽)으로 가져오면 나타난다
  // 쟁반 더미: 막대를 눕혀서 위로 쌓는다
  var PILE = { cx: 612, baseY: 338, step: STICK_T + 1, jitterX: 5, jitterA: 0.06, topY: 104 };
  var DRIP = { seconds: 2.4, interval: 0.16 }; // 갓 묻힌 막대에서 초콜릿이 떨어지는 시간·간격
  var READY = { waitMs: 1200, goMs: 600 }; // 플레이 시작 전 "준비…" 시간과 "시작!" 이 떠 있는 시간
  var ENDLESS_PILE_MAX = 30;  // 무한 모드에서 쟁반에 그려 둘 막대 수(끝없이 쌓여도 느려지지 않게)
  var ENDLESS_OVER_SEC = 0.9;  // 마지막 실수 뒤 결과 화면까지 기다리는 시간

  var COLORS = { dough: [239, 220, 180], gold: [217, 162, 90], burnt: [74, 44, 28] };
  var FX_COLORS = {
    choco: '#5b3020', chocoHi: '#7a4630', steam: 'rgba(120,112,104,0.4)', smoke: 'rgba(80,70,60,0.75)',
    spark: '#f0a93a', sparkHi: '#ffd36b', crumb: '#d9a25a', crumbDark: '#8a5a30', dough: '#d9bf8a'
  };

  // ───────────── DOM ─────────────
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('kp-stage');
  var screens = { menu: $('scr-menu'), story: $('scr-story'), scene: $('scr-scene'), play: $('scr-play'), result: $('scr-result') };
  var stickLayer = $('stick-layer');
  var pileLayer = $('pile-layer');
  var fxLayer = $('fx-layer');
  var fxCanvas = $('fx-canvas');
  var fx = fxCanvas.getContext ? fxCanvas.getContext('2d') : null;
  var ovenGauges = Array.prototype.slice.call(document.querySelectorAll('#scr-play .gauge-h'));
  var ovenSlots = Array.prototype.slice.call(document.querySelectorAll('#scr-play .oven-slot'));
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
    buildPattern(STAGE_W + PATTERN_TILE + 2 * extraX, STAGE_H + PATTERN_TILE + 2 * extraY);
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

  function markSeen(id) {
    if (seen.indexOf(id) < 0) seen.push(id);
    R.saveSeen(storage(), seen);
  }

  // ───────────── 메인 메뉴 음악 ─────────────
  // 메뉴와 스토리 다시보기에서만 나오고, 돌아오면 멈춘 곳부터 이어서 나온다.
  // 브라우저가 사용자 입력 전의 소리 재생을 막으므로, 막혔다면 첫 입력 때 다시 튼다.
  var bgm = $('kp-bgm');
  var bgmWanted = false;
  bgm.volume = 0.1;

  function playBgm() {
    if (!bgmWanted) return;
    var playing = bgm.play();
    if (playing && playing.catch) playing.catch(function () { /* 입력을 기다린다 */ });
  }
  ['pointerdown', 'keydown'].forEach(function (type) {
    window.addEventListener(type, playBgm, true);
  });

  // ───────────── 화면 전환 ─────────────
  function show(name) {
    for (var key in screens) screens[key].hidden = key !== name;
    bgmWanted = name === 'menu' || name === 'story';
    if (bgmWanted) playBgm();
    else bgm.pause();
  }

  function showMenu() {
    $('btn-story').hidden = seen.length === 0;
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
      var open = item.id === 'story' || seen.indexOf(item.id) >= 0;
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
    $('scene-desc').textContent = '';
    $('scene-text').textContent = '';
    show('scene');
    var mine = scene;
    loadDialogue(id).then(function (dlg) {
      if (scene !== mine) return; // 그새 건너뛰었다
      scene.dlg = dlg;
      $('scene-title').textContent = dlg.title;
      if (!dlg.lines.length) finishScene();
      else renderSceneLine();
    });
  }

  function renderSceneLine() {
    var dlg = scene.dlg;
    var line = dlg.lines[scene.index];
    // 장면
    var slot = $('scene-slot');
    var sceneKey = line.scene == null ? '' : line.scene;
    if (slot.getAttribute('data-scene') !== sceneKey || !slot.firstChild) {
      slot.setAttribute('data-scene', sceneKey);
      mountImage(slot, sceneKey ? dlg.scenes[sceneKey] : null, sceneKey || dlg.title || '장면');
    }
    // 등장인물(표정 그림): 말하는 인물은 밝게, 나머지는 어둡게
    var keep = {};
    line.cast.forEach(function (c) {
      keep[c.id] = true;
      var el = castEl.querySelector('[data-id="' + c.id + '"]');
      if (!el) {
        el = document.createElement('div');
        el.className = 'portrait';
        el.setAttribute('data-id', c.id);
        var body = document.createElement('div');
        body.className = 'portrait-body';
        var fx = document.createElement('div');
        fx.className = 'portrait-fx';
        el.appendChild(body);
        el.appendChild(fx);
        castEl.appendChild(el);
      }
      el.className = 'portrait pos-' + c.position + (c.speaking ? ' speaking' : ' dim');
      var key = c.id + '|' + c.expression;
      if (el.getAttribute('data-key') !== key) {
        el.setAttribute('data-key', key);
        var who = dlg.characters[c.id] || {};
        var src = who.expressions && c.expression != null ? who.expressions[c.expression] : null;
        mountImage(el.firstChild, src, (who.name || c.id) + (c.expression ? '\n(' + c.expression + ')' : ''));
      }
      playEmotes(el, c);
    });
    playScreenEffects(line.screen);
    Array.prototype.slice.call(castEl.children).forEach(function (el) {
      if (!keep[el.getAttribute('data-id')]) castEl.removeChild(el);
    });
    // 이름표·묘사·대사
    var nameEl = $('scene-name');
    nameEl.hidden = !line.name;
    nameEl.textContent = line.name;
    nameEl.style.setProperty('--name-color', line.color || '');
    $('scene-desc').textContent = line.description;
    $('scene-text').textContent = line.text;
  }

  // ───────────── 감정 연출 ─────────────
  // 움직임은 표정 그림(.portrait-body)에 CSS 애니메이션으로, 파티클·말풍선은 얼굴 위치(face)에서 나온다.
  var PORTRAIT_W = 150;
  var PORTRAIT_H = 230;
  var MOTION_EMOTES = ['shake', 'bounce', 'jump', 'nod', 'tremble'];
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

  function playEmotes(el, c) {
    var body = el.firstChild;
    var layer = el.lastChild;
    (layer._timers || []).forEach(clearTimeout);
    layer._timers = [];
    var motion = null;
    for (var i = 0; i < c.emotes.length; i++) {
      if (MOTION_EMOTES.indexOf(c.emotes[i]) >= 0) { motion = c.emotes[i]; break; }
    }
    restartClass(body, 'emote-', motion);
    var fx = c.face.x * PORTRAIT_W;
    var fy = c.face.y * PORTRAIT_H;
    c.emotes.forEach(function (e) {
      var k;
      if (e === 'tears') {
        // 양쪽 눈에서 번갈아 뚝뚝
        for (k = 0; k < 6; k++) {
          spawnFx(layer, 'emo-tear', fx - 13 + rand(-1, 1), fy + 8, k * 200, 900);
          spawnFx(layer, 'emo-tear', fx + 11 + rand(-1, 1), fy + 8, k * 200 + 100, 900);
        }
      } else if (e === 'sweat') {
        spawnFx(layer, 'emo-sweat', fx + 30, fy - 18, 0, 1300);
      } else if (e === 'hearts') {
        for (k = 0; k < 4; k++) spawnFx(layer, 'emo-heart', fx + rand(-34, 30), fy - 6 + rand(-6, 6), k * 170, 1100, '&#9829;');
      } else if (e === 'sparkle') {
        for (k = 0; k < 6; k++) spawnFx(layer, 'emo-sparkle', fx + rand(-48, 44), fy + rand(-40, 24), k * 110, 800);
      } else if (e === 'anger') {
        spawnFx(layer, 'emo-anger', fx + 30, fy - 40, 0, 1300, '<i></i><i></i><i></i><i></i>');
      } else if (BUBBLE_TEXT[e]) {
        spawnFx(layer, 'emo-bubble', fx + 34, fy - 52, 0, 1400, BUBBLE_TEXT[e]);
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
    scene.index++;
    if (scene.index >= scene.dlg.lines.length) finishScene();
    else renderSceneLine();
  }

  function finishScene() {
    if (!scene) return;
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
      particles: [],
      eaten: 0,
      steamClock: [0, 0, 0],
      running: false,
      last: 0,
      raf: 0
    };
    setKaguya(false);
    clearFx();
    updateDoughGauge();
  }

  function startPlay(endless) {
    newGame(endless);
    layoutGauges();
    resetChocoGauge();
    show('play');
    hudEl.classList.toggle('endless', game.endless);
    updateHearts();
    updateHud();
    updateOven();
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

  function showReady(text, go) {
    readyEl.hidden = false;
    readyEl.classList.toggle('go', go);
    readyEl.textContent = '';
    var label = document.createElement('span'); // 새로 만들어야 튀어나오는 애니메이션이 다시 돈다
    label.textContent = text;
    readyEl.appendChild(label);
  }

  function tick(now) {
    if (!game || !game.running) return;
    var dt = Math.max(0, Math.min(MAX_FRAME_MS, now - game.last));
    game.last = now;
    // 세로 화면 안내가 떠 있는 동안은 멈춘다.
    if (portraitMq && portraitMq.matches) dt = 0;
    var sec = dt / 1000;
    game.elapsed += sec;
    var wasMaking = game.machine.making;
    R.tickMachine(game.machine, sec);
    if (wasMaking && !game.machine.making) {
      pop('반죽 완성!', MACHINE_CHUTE.x, MACHINE_CHUTE.y - 40, 'perfect');
      burst(MACHINE_CHUTE.x, MACHINE_CHUTE.y - 4, 6, FX_COLORS.dough, 50, 0.4, 1);
    }
    updateDoughGauge();
    for (var i = 0; i < game.oven.length; i++) {
      var s = game.oven[i];
      if (s && s.stage === 'baking' && s !== (drag && drag.stick)) {
        s.bake = Math.min(R.BAKE.max, s.bake + sec);
        paintStick(s);
        // 무한 모드에서는 오븐에 끝까지 두면 타 버려서 실수가 된다
        if (game.endless && game.overIn === null && s.bake >= R.BAKE.max) {
          pop('타 버렸다!', homePoint(s).x, OVEN_SLOT.y + OVEN_SLOT.h + 20, 'over');
          missStick(s);
        }
      }
    }
    updateDrag(sec);
    updateMoving(sec);
    emitEffects(sec);
    updateParticles(sec);
    drawParticles();
    updateOven();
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
    try { d.stick.el.releasePointerCapture(d.pointerId); } catch (e) { /* 이미 풀림 */ }
    removeStickEl(d.stick);
  }

  function endGame() {
    game.running = false;
    cancelAnimationFrame(game.raf);
    cancelDrag();
    setKaguya(false);
    var result = R.summarize(game.tray, game.eaten);
    $('res-title').textContent = game.endless ? '게임 오버' : '시간 종료!';
    document.querySelector('.result-panel').classList.toggle('endless', game.endless);
    $('res-score').textContent = formatNumber(result.totalScore);
    $('res-tray').textContent = result.trayCount + '개';
    $('res-perfect').textContent = result.perfectCount + '개';
    $('res-eaten').textContent = result.eatenCount + '개';
    $('res-count').textContent = result.trayCount + '개';
    var rows = document.querySelectorAll('.res-normal, .res-endless');
    for (var i = 0; i < rows.length; i++) {
      rows[i].hidden = rows[i].classList.contains('res-normal') === game.endless;
    }
    // 무한 모드는 엔딩으로 이어지지 않는다(afterResult 가 메뉴로 돌아간다).
    if (!game.endless) game.result = result;
    show('result');
  }

  // 무한 모드의 실수: 완벽하지 않은 막대는 부서져 없어지고 하트가 하나 줄어든다.
  function missStick(s) {
    if (drag && drag.stick === s) {
      drag = null;
      setKaguya(false);
    }
    s.broken = true;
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
      pop('게임 오버', STAGE_W / 2, 150, 'over');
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

  // 오븐 게이지 표시와 칸 불빛(굽는 중 / 타는 중)
  function updateOven() {
    for (var i = 0; i < ovenGauges.length; i++) {
      var mark = ovenGauges[i].querySelector('.gauge-mark');
      var s = game.oven[i];
      var baking = !!s && s.stage === 'baking';
      ovenSlots[i].classList.toggle('heat', baking && s.bake <= R.BAKE.perfectEnd);
      ovenSlots[i].classList.toggle('burn', baking && s.bake > R.BAKE.perfectEnd);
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

  // ───────────── 카구야 ─────────────
  var kaguyaShown = false;
  var kaguyaHideTimer = 0;
  function setKaguya(on) {
    clearTimeout(kaguyaHideTimer);
    kaguyaShown = on;
    kaguyaEl.classList.toggle('peek', on);
    if (!on) kaguyaEl.classList.remove('hover');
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
  }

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
    el.style.left = clamp(x, 30, STAGE_W - 30) + 'px';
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
    if (fx) fx.clearRect(0, 0, STAGE_W, STAGE_H);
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
    if (y < BENCH.surfaceY && x >= BENCH.x && x <= BENCH.x + BENCH.w) return { y: BENCH.surfaceY, land: 'splat' };
    if (y < TRAY.y && x >= TRAY.x && x <= TRAY.x + TRAY.w) return { y: TRAY.y, land: 'splat' };
    return { y: FLOOR_Y, land: 'splat' };
  }

  function drip(s) {
    // 초콜릿이 묻은 끝(막대 좌표 아래 끝)에서 떨어진다
    var tip = stickPoint(s, rand(-2, 2), STICK_L / 2);
    var floor = floorFor(tip.x, tip.y);
    if (floor.y <= tip.y + 1) return;
    addParticle({ x: tip.x - 1, y: tip.y + 2, vx: rand(-6, 6), vy: rand(10, 30), g: 640, life: 3, color: FX_COLORS.choco, w: 3, h: 4, floor: floor.y, land: floor.land });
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
    // 갓 묻힌 막대: 초콜릿이 뚝뚝 떨어진다(작업대·들고 있을 때 모두).
    // 들고 있는 막대도 원래 칸을 차지하고 있으므로 이 목록에 들어 있다.
    var all = game.bench.concat(game.oven);
    if (drag && all.indexOf(drag.stick) < 0) all.push(drag.stick);
    for (var j = 0; j < all.length; j++) {
      var w = all[j];
      if (!w || w.stage !== 'dipped' || !(w.wetUntil > game.elapsed)) {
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
    fx.clearRect(0, 0, STAGE_W, STAGE_H);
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
    var all = game.bench.concat(game.oven);
    if (drag && all.indexOf(drag.stick) < 0) all.push(drag.stick);
    fx.fillStyle = FX_COLORS.choco;
    for (var j = 0; j < all.length; j++) {
      var w = all[j];
      if (!w || w.stage !== 'dipped' || !(w.wetUntil > game.elapsed)) continue;
      var grow = w.dripPeriod ? 1 - clamp(w.dripClock / w.dripPeriod, 0, 1) : 0;
      var tip = stickPoint(w, 0, STICK_L / 2);
      var len = 1 + Math.round(grow * 5);
      fx.fillRect(Math.round(tip.x) - 1, Math.round(tip.y), 3, len);
      if (len > 3) fx.fillRect(Math.round(tip.x) - 2, Math.round(tip.y) + len - 2, 5, 2);
    }
  }

  // ───────────── 반죽 기계 ─────────────
  function onMachine() {
    if (!game || !game.running || game.overIn !== null) return;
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
    if (inRect(p, AREA.tray)) return { kind: 'tray' };
    if (inRect(p, AREA.bench)) return { kind: 'bench' };
    return null;
  }

  // 오븐에서 집는 순간 baked 로 바뀌므로, 규칙의 단계 이름은 그대로 쓴다.
  function ruleStage(s) { return s.stage === 'baking' ? 'baked' : s.stage; }

  function onStickDown(e) {
    if (!game || !game.running || drag || game.overIn !== null) return;
    if (e.button != null && e.button > 0) return;
    var s = e.currentTarget._stick;
    if (!s || s.piled || s.eating) return;
    e.preventDefault();
    try { s.el.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    stopMoving(s);
    var p = toStage(e.clientX, e.clientY);
    var fromOven = s.place.kind === 'oven';
    if (fromOven && s.stage === 'baking') {
      // 집는 순간 굽기 판정 확정
      s.stage = 'baked';
      var j = R.judgeBake(s.bake);
      var hp = homePoint(s);
      pop(j.label, hp.x, OVEN_SLOT.y + OVEN_SLOT.h + 20, j.grade);
      if (j.grade === 'perfect') sparkle(hp.x, OVEN_SLOT.y + 10);
      else if (game.endless) {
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
    var benchX = null;
    if (s.place.kind === 'bench') {
      benchX = s.bx;
      takeFromBench(s);
      s.place = { kind: 'hand' };
    }
    drag = {
      stick: s, pointerId: e.pointerId, fromOven: fromOven, benchX: benchX,
      q: q, s: ly, px: p.x, py: p.y, lastX: p.x, lastY: p.y, vx: 0, vy: 0,
      dip: R.dipStart(), dipEnd: 'bottom', prevTip: null, blockedHint: false
    };
    s.el.classList.add('dragging');
  }

  function onStickMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    var p = toStage(e.clientX, e.clientY);
    drag.px = p.x;
    drag.py = p.y;
  }

  // 매 프레임: 손 위치를 따라가며 진자처럼 흔들리고, 초콜릿 깊이와 카구야 등장을 갱신한다.
  function updateDrag(sec) {
    var d = drag;
    if (!d) return;
    var s = d.stick;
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
    // 잡은 점이 손 위치에 오도록 중심을 정한다.
    var c = Math.cos(s.angle);
    var sn = Math.sin(s.angle);
    s.cx = d.px - (d.q * c - d.s * sn);
    s.cy = d.py - (d.q * sn + d.s * c);
    renderStick(s);

    var p = { x: d.px, y: d.py };
    var target = hitTarget(p);
    var edible = R.canDrop(ruleStage(s), 'kaguya');
    if (edible && d.px >= KAGUYA_NEAR_X) setKaguya(true);
    else if (kaguyaShown && d.px < KAGUYA_NEAR_X - 12) setKaguya(false);
    kaguyaEl.classList.toggle('hover', kaguyaShown && target && target.kind === 'kaguya');

    if (s.stage === 'baked') {
      var ends = stickEnds(s);
      // 담그는 중이면 처음 담근 끝을, 아니면 지금 아래쪽에 있는 끝을 본다
      var endName = d.dip.phase === 'in' ? d.dipEnd : (ends.bottom.y >= ends.top.y ? 'bottom' : 'top');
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
        s.previewDepth = res.phase === 'in' ? res.max : null;
        s.previewEnd = d.dipEnd;
        setChocoGauge(res.phase === 'in' ? res.max : 0);
        paintStick(s);
      }
    }
  }

  // 담근 깊이(그동안 들어간 가장 깊은 곳)로 초콜릿을 확정한다. 들고 있는 채로도 묻은 채 유지된다.
  function confirmDip(s, d) {
    var depth = d.dip.max;
    d.dip = { phase: 'done', max: depth, event: null };
    s.previewDepth = null;
    resetChocoGauge();
    if (!(depth > 0)) { paintStick(s); return; }
    // 위쪽 끝을 담갔다면 막대 좌표를 뒤집어, 초콜릿 쪽을 늘 '아래 끝'으로 둔다(잡은 점도 같이 뒤집어 자세는 그대로).
    if (d.dipEnd === 'top') {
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
    if (game.endless && cj.grade !== 'perfect') missStick(s);
  }

  function onStickUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    var d = drag;
    var p = toStage(e.clientX, e.clientY);
    d.px = p.x;
    d.py = p.y;
    drag = null;
    finishDrag(d, hitTarget(p));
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
  }

  function finishDrag(d, target) {
    var s = d.stick;
    s.el.classList.remove('dragging');
    try { s.el.releasePointerCapture(d.pointerId); } catch (e) { /* 이미 풀림 */ }
    // 초콜릿에 담근 채로 놓으면 그때까지 묻은 깊이로 확정한다.
    if (s.stage === 'baked' && d.dip && d.dip.phase === 'in') confirmDip(s, d);
    if (s.broken) return; // 무한 모드에서 실수로 부서졌다
    s.previewDepth = null;
    resetChocoGauge();
    var stageName = ruleStage(s);

    // 작업대: 어떤 단계든 놓은 자리(x)에 눕혀서 쌓는다.
    if (target && target.kind === 'bench') {
      var spot = benchSpot(d.px);
      if (spot) {
        setKaguya(false);
        freePlace(s);
        if (s.stage === 'baking') s.stage = 'baked';
        putOnBench(s, spot);
        paintStick(s);
        moveHome(s);
        updateOven();
        return;
      }
    }

    if (target && R.canDrop(stageName, target.kind)) {
      if (target.kind === 'oven' && !game.oven[target.index]) {
        setKaguya(false);
        freePlace(s);
        s.stage = 'baking';
        s.bake = 0;
        s.place = { kind: 'oven', index: target.index };
        game.oven[target.index] = s;
        paintStick(s);
        moveHome(s);
        updateOven();
        return;
      }
      if (target.kind === 'tray') {
        setKaguya(false);
        freePlace(s);
        s.piled = true;
        var score = R.scoreStick(s.bake, s.depth);
        game.tray.push(score);
        var spot = addToPile(s);
        var scoreText = (score.perfect ? '완벽! ' : '') + (score.total >= 0 ? '+' : '') + formatNumber(score.total);
        pop(game.endless ? '+1개' : scoreText,
          PILE.cx, spot.y - 26, score.perfect ? 'perfect' : (score.total < 0 ? 'over' : 'under'));
        if (score.perfect) sparkle(PILE.cx, spot.y);
        updateHud();
        return;
      }
      if (target.kind === 'kaguya') {
        freePlace(s);
        game.eaten++;
        s.eating = true;
        s.el.classList.remove('dragging');
        // 입으로 쏙 들어가며 작아진다
        moveTo(s, KAGUYA.mouthX, KAGUYA.mouthY, s.angle, 0.18, easeOut, function () {
          removeStickEl(s);
          burst(KAGUYA.mouthX, KAGUYA.mouthY + 6, 10, FX_COLORS.crumb, 70, 0.6, 1.2);
          burst(KAGUYA.mouthX, KAGUYA.mouthY + 6, 5, FX_COLORS.crumbDark, 60, 0.6, 1.2);
          kaguyaEl.classList.remove('chomp');
          void kaguyaEl.offsetWidth;
          kaguyaEl.classList.add('chomp');
          pop('냠!', KAGUYA.x + KAGUYA.w / 2 - 10, KAGUYA.y + KAGUYA.h + 6, 'eat');
          kaguyaHideTimer = setTimeout(function () { setKaguya(false); kaguyaEl.classList.remove('chomp'); }, 520);
        }, 0.15);
        kaguyaEl.classList.remove('hover');
        return;
      }
    }
    setKaguya(false);
    paintStick(s);
    returnHome(s, d);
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
    var tasks = Object.keys(DIALOGUE_FILES).map(loadDialogue);
    // 이미지는 스크립트가 넣어 둔 것까지 window load 가 기다려 준다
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
  buildDoughGauge();
  buildHearts();
  runLoader(); // 준비가 끝나면 메뉴를 연다
})();
