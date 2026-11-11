/**
 * 카구야의 빼빼로 — 판정·점수·엔딩·저장값 규칙 (DOM 없음).
 *
 * 화면(kaguyasPeperoPage.js)과 테스트(tests/kaguyas-pepero-rules.test.cjs)가
 * 같은 규칙을 쓰도록 순수 함수만 둔다. 노출하는 이름은 window.KaguyasPeperoRules 하나.
 * 수치를 조정할 때는 아래 상수 블록만 고치면 된다.
 */
(function () {
  'use strict';

  // ───────────── 조정 수치 ─────────────
  var GAME_SECONDS = 120;          // 제한 시간(초)
  var CLOCK_STEP_MINUTES = 15;     // 화면 시계가 한 번에 올라가는 폭(분)
  var CLOCK_TOTAL_MINUTES = 8 * 60; // 화면 시계가 흐르는 길이(12:00~8:00)
  var BENCH_MAX_LAYERS = 6;        // 작업대 한 더미에 쌓을 수 있는 최대 개수(반죽 한 번 분량과 같게)
  var STACK_OVERLAP = 4;           // 막대 끝이 이만큼(px) 이상 겹쳐야 위에 얹힌다
  var DIP_EXIT_MARGIN = 3;         // 담근 끝이 수면보다 이만큼(px) 위로 올라와야 '뺐다'로 본다(살짝 출렁여도 확정되지 않게)
  var CHOCO_DRAG = 10;             // 초콜릿 속에서 흔들림이 잦아드는 정도(1/s). 끈적해서 담그면 금방 멈춘다
  var OVEN_SLOTS = 3;              // 오븐 칸 수
  var ENDLESS_HEARTS = 3;          // 무한 모드 하트 수(이만큼 실수하면 게임 오버)

  // 굽기(초). 게이지는 BAKE.max 에서 멈춘다(꺼내지 않으면 최대 탐 상태).
  var BAKE = { perfectStart: 5, perfectEnd: 6.5, max: 10 };
  // 초콜릿 깊이(%).
  var CHOCO = { perfectStart: 63, perfectEnd: 77, max: 100 };   // 70% 언저리가 완벽

  // 점수
  var UNDER_BASE = 200;            // 모자람 최소 점수
  var UNDER_RANGE = 800;           // 모자람 비율 가산 폭
  var UNDER_CAP = 999;             // 모자람 최대 점수
  var PERFECT_SCORE = 1000;        // 완벽
  var OVER_PENALTY = 500;          // 탐/오버 최대 감점

  // 엔딩 기준
  var HIDDEN2_TRAY = 15;           // 쟁반 ≥ 15
  var HIDDEN1_EATEN = 11;          // 쟁반 0 이고 먹은 개수 ≥ 11
  var PERFECT_TRAY = 10;           // 쟁반 ≥ 10 이고 전부 완벽
  var SUCCESS_SCORE = 12000;       // 총점 ≥ 12000

  // 스파클링: 책상 위 스파클링 트레이에 옆으로 눕히면 아래를 향한 면(a 또는 b)이 한 번 묻는다.
  // 뒤집어서 반대 면을 대는 것을 번갈아 하며, 두 면이 각각 coatsPerSide 번(지금은 한 번씩) 묻어야 완성.
  var SPRINKLE = { coatsPerSide: 1 };

  // 반죽 기계: 게임을 시작하면 makeSeconds 동안 반죽을 만들어 batch 개를 쓸 수 있다.
  // 다 쓰면 빈 채로 기다리고, 그때 기계를 누르면 다시 makeSeconds 동안 만든다(만드는 동안은 못 뽑는다).
  var DOUGH = { batch: 6, makeSeconds: 2 };

  // 잡은 막대 흔들림(진자). 단위는 기준 화면 px, 초.
  var SWING = {
    gravity: 2200,       // 중력 가속도(px/s²). 클수록 빨리 매달리고 빨리 흔들린다
    damping: 2.4,        // 감쇠(1/s). 클수록 빨리 멈춘다
    maxSpin: 28,         // 회전 속도 상한(rad/s)
    maxAccel: 14000,     // 손 가속도 상한(px/s²). 세게 흔들어도 이 이상은 반영하지 않는다
    step: 1 / 240        // 적분 간격(초)
  };

  var STORAGE_KEY = 'kaguyasPepero.seenEndings';

  // 우선순위 순. 앞에 있을수록 먼저 고른다.
  var ENDING_IDS = ['hidden2', 'hidden1', 'perfect', 'success', 'fail'];
  var ENDING_TESTS = {
    hidden2: function (s) { return s.trayCount >= HIDDEN2_TRAY; },
    hidden1: function (s) { return s.trayCount === 0 && s.eatenCount >= HIDDEN1_EATEN; },
    perfect: function (s) { return s.trayCount >= PERFECT_TRAY && s.perfectCount === s.trayCount; },
    success: function (s) { return s.totalScore >= SUCCESS_SCORE; },
    fail: function (s) { return s.totalScore < SUCCESS_SCORE; }
  };
  // 처음부터 나오는 엔딩. 나머지는 UNLOCK_ENDING 을 본 뒤에 열린다.
  var BASE_ENDINGS = ['fail', 'success'];
  var UNLOCK_ENDING = 'success';

  // 판정 문구
  var LABELS = {
    bake: { under: '덜 구움', perfect: '완벽!', over: '탐' },
    choco: { under: '덜 묻음', perfect: '완벽!', over: '오버' }
  };

  // ───────────── 판정 ─────────────
  function judge(value, spec, labels) {
    var v = Number(value) || 0;
    if (v < 0) v = 0;
    if (v > spec.max) v = spec.max;
    var grade, score;
    if (v < spec.perfectStart) {
      grade = 'under';
      score = Math.min(UNDER_CAP, Math.round(UNDER_BASE + UNDER_RANGE * (v / spec.perfectStart)));
    } else if (v <= spec.perfectEnd) {
      grade = 'perfect';
      score = PERFECT_SCORE;
    } else {
      grade = 'over';
      var ratio = (v - spec.perfectEnd) / (spec.max - spec.perfectEnd);
      score = Math.max(-OVER_PENALTY, -Math.round(OVER_PENALTY * ratio));
    }
    return { grade: grade, score: score, label: labels[grade], value: v };
  }

  function judgeBake(seconds) { return judge(seconds, BAKE, LABELS.bake); }
  function judgeChoco(depth) { return judge(depth, CHOCO, LABELS.choco); }

  // 막대 하나의 점수. 쟁반에 올리는 순간 한 번 계산해 둔다.
  function scoreStick(bakeSeconds, depth) {
    var bake = judgeBake(bakeSeconds);
    var choco = judgeChoco(depth);
    return {
      bake: bake,
      choco: choco,
      total: bake.score + choco.score,
      perfect: bake.grade === 'perfect' && choco.grade === 'perfect'
    };
  }

  // 총점은 0 아래로 내려가지 않는다.
  function totalScore(scores) {
    var sum = 0;
    for (var i = 0; i < scores.length; i++) sum += scores[i];
    return Math.max(0, sum);
  }

  // traySticks: scoreStick 결과 배열, eatenCount: 먹은 개수
  function summarize(traySticks, eatenCount) {
    var scores = [];
    var perfect = 0;
    for (var i = 0; i < traySticks.length; i++) {
      scores.push(traySticks[i].total);
      if (traySticks[i].perfect) perfect++;
    }
    return {
      trayCount: traySticks.length,
      perfectCount: perfect,
      eatenCount: eatenCount || 0,
      totalScore: totalScore(scores)
    };
  }

  // ───────────── 막대 이동 ─────────────
  // stage: 'dough' | 'baked' | 'dipped' | 'sprinkled' (굽는 중인 막대는 오븐에서 집는 순간 baked)
  // target: 'oven' | 'choco' | 'sprinkle' | 'tray' | 'kaguya'
  // 구운 막대는 오븐에 다시 넣어 더 구울 수 있고, 담근 막대는 초콜릿에 다시 담가 더 묻힐 수 있다.
  // 쟁반에는 스파클링까지 묻힌(두 면 모두) 막대만 올라간다.
  var DROP_RULES = {
    dough: { oven: true },
    baked: { oven: true, choco: true, kaguya: true },
    dipped: { choco: true, sprinkle: true, kaguya: true },
    sprinkled: { tray: true, kaguya: true }
  };
  function canDrop(stage, target) {
    return !!(DROP_RULES[stage] && DROP_RULES[stage][target]);
  }

  // 막대 두 끝의 y(endAY, endBY) 중 수면(surfaceY) 아래에 잠긴 비율(%).
  // 기울어진 막대도 같은 식으로 계산한다(세로 투영 비율 = 막대 길이 비율).
  function dipDepth(endAY, endBY, surfaceY) {
    var lo = Math.max(endAY, endBY);
    var hi = Math.min(endAY, endBY);
    if (!(lo > surfaceY)) return 0;
    if (hi >= surfaceY) return CHOCO.max;
    return Math.min(CHOCO.max, ((lo - surfaceY) / (lo - hi)) * CHOCO.max);
  }

  function clampAbs(v, limit) {
    if (!(v === v)) return 0; // NaN
    return Math.max(-limit, Math.min(limit, v));
  }

  // 잡은 막대의 흔들림을 dt 초만큼 진행한다.
  // state: { angle(rad, 0 = 똑바로 선 모양, 화면 기준 시계 방향 +), spin(rad/s) }
  // grab: 막대 중심 기준 잡은 점의 막대 좌표 { q: 가로, s: 세로(+ 가 아래 끝 쪽) }
  // accel: 잡은 점(손)의 가속도 { x, y } (px/s²)
  // size: { length, width }
  // 중심보다 위를 잡으면 아래로 매달리고, 아래를 잡으면 뒤집히며, 손을 세게 흔들면 돈다.
  function swingStep(state, grab, accel, dt, size) {
    var angle = state.angle;
    var spin = state.spin;
    if (!(dt > 0)) return { angle: angle, spin: spin };
    var q = grab.q || 0;
    var sv = grab.s || 0;
    var ax = clampAbs(accel.x, SWING.maxAccel);
    var ay = clampAbs(accel.y, SWING.maxAccel);
    var inertia = (size.length * size.length + size.width * size.width) / 12 + q * q + sv * sv;
    var fx = -ax;
    var fy = SWING.gravity - ay;
    var remain = dt;
    while (remain > 1e-9) {
      var h = Math.min(SWING.step, remain);
      remain -= h;
      var c = Math.cos(angle);
      var sn = Math.sin(angle);
      // 잡은 점에서 무게중심까지 = -회전(q, s)
      var rx = -(q * c - sv * sn);
      var ry = -(q * sn + sv * c);
      var torque = rx * fy - ry * fx;
      spin = clampAbs(spin + (torque / inertia - SWING.damping * spin) * h, SWING.maxSpin);
      angle += spin * h;
    }
    return { angle: angle, spin: spin };
  }

  // ───────────── 담그기 ─────────────
  // 진짜로 위에서 아래로 담가야 묻는다. 수면 아래 높이에서 옆으로 밀고 들어오면
  // 통 벽에 막힌 것으로 보고(blocked) 묻지 않으며, 수면 위로 올렸다가 다시 내려야 한다.
  // 묻은 높이는 들어간 가장 깊은 깊이(max)이고, 조금 올려도 줄지 않는다.
  // 수면 위로 빼거나 통 옆으로 빠져나가는 순간 그 깊이로 확정된다(done, 이후 변하지 않음).
  // phase: 'out' | 'in' | 'blocked' | 'done'
  function dipStart() {
    return { phase: 'out', max: 0, event: null };
  }
  // sample: { tipY: 담기는 끝의 y, prevTipY: 직전 프레임의 y, surfaceY, overPot: 끝이 통 안쪽 x 범위인가,
  //           depth: 지금 잠긴 비율(%) }
  // 반환 event: null | 'enter'(담그기 시작) | 'blocked'(옆에서 막힘) | 'done'(빼서 확정)
  function dipStep(state, sample) {
    var below = sample.tipY > sample.surfaceY;
    var inside = below && sample.overPot;
    if (state.phase === 'done') return { phase: 'done', max: state.max, event: null };
    if (state.phase === 'in') {
      var stillIn = sample.overPot && sample.tipY > sample.surfaceY - DIP_EXIT_MARGIN;
      if (!stillIn) return { phase: 'done', max: state.max, event: 'done' };
      return { phase: 'in', max: Math.max(state.max, sample.depth || 0), event: null };
    }
    if (state.phase === 'blocked') {
      if (!inside) return { phase: 'out', max: 0, event: null };
      return { phase: 'blocked', max: 0, event: null };
    }
    if (inside) {
      if (sample.prevTipY <= sample.surfaceY) return { phase: 'in', max: sample.depth || 0, event: 'enter' };
      return { phase: 'blocked', max: 0, event: 'blocked' };
    }
    return { phase: 'out', max: 0, event: null };
  }

  // ───────────── 스파클링 ─────────────
  // state: { a: a 면이 묻은 횟수, b: b 면, last: 마지막으로 트레이에 댄 면(null | 'a' | 'b') }
  function sprinkleStart() {
    return { a: 0, b: 0, last: null };
  }
  // face 면을 아래로 해서 트레이에 눕혔다. 새 상태와 이번에 센 것인지(counted)를 돌려준다.
  // 뒤집지 않고 같은 면을 연달아 대면 세지 않는다. 이미 다 묻은 면은 더 세지 않지만 뒤집은 것으로는 친다.
  function sprinkleCoat(state, face) {
    var st = { a: state.a || 0, b: state.b || 0, last: state.last || null };
    if ((face !== 'a' && face !== 'b') || st.last === face) return { state: st, counted: false };
    st.last = face;
    if (st[face] >= SPRINKLE.coatsPerSide) return { state: st, counted: false };
    st[face]++;
    return { state: st, counted: true };
  }
  function sprinkleDone(state) {
    return !!state && state.a >= SPRINKLE.coatsPerSide && state.b >= SPRINKLE.coatsPerSide;
  }

  // ───────────── 작업대 쌓기 ─────────────
  // items: [{ x: 막대 가운데 x, layer: 층(0 = 바닥) }], 막대는 눕혀져 있고 길이는 length.
  // x 에 새 막대를 내려놓으면 겹치는 막대 중 가장 높은 층 바로 위에 얹힌다.
  function overlaps(a, b, length) {
    return Math.abs(a - b) < length - STACK_OVERLAP;
  }
  function stackLanding(items, x, length) {
    var layer = 0;
    for (var i = 0; i < items.length; i++) {
      if (overlaps(items[i].x, x, length)) layer = Math.max(layer, items[i].layer + 1);
    }
    return layer;
  }
  // 중간 막대를 빼낸 뒤 남은 막대들이 내려앉은 층(입력 순서 그대로)을 돌려준다.
  function settleStack(items, length) {
    var order = items.map(function (it, i) { return i; });
    order.sort(function (a, b) { return items[a].layer - items[b].layer || a - b; });
    var placed = [];
    var layers = new Array(items.length);
    for (var k = 0; k < order.length; k++) {
      var i = order[k];
      layers[i] = stackLanding(placed, items[i].x, length);
      placed.push({ x: items[i].x, layer: layers[i] });
    }
    return layers;
  }

  // ───────────── 반죽 기계 ─────────────
  function createMachine() {
    return { dough: 0, making: true, progress: 0 };
  }
  function tickMachine(m, dt) {
    if (!m.making || !(dt > 0)) return m;
    m.progress += dt / DOUGH.makeSeconds;
    if (m.progress >= 1) {
      m.making = false;
      m.progress = 0;
      m.dough = DOUGH.batch;
    }
    return m;
  }
  // 반죽 하나를 뽑는다. 뽑았으면 true. 다 써도 저절로 다시 만들지 않는다.
  function useDough(m) {
    if (m.making || m.dough <= 0) return false;
    m.dough--;
    return true;
  }
  // 다 쓴 기계를 눌렀을 때 다시 만들기 시작한다. 시작했으면 true.
  function startMaking(m) {
    if (m.making || m.dough > 0) return false;
    m.making = true;
    m.progress = 0;
    return true;
  }

  // ───────────── 엔딩 ─────────────
  function endingsMet(stats) {
    var met = [];
    for (var i = 0; i < ENDING_IDS.length; i++) {
      if (ENDING_TESTS[ENDING_IDS[i]](stats)) met.push(ENDING_IDS[i]);
    }
    return met;
  }

  function isEndingUnlocked(id, seen) {
    return BASE_ENDINGS.indexOf(id) >= 0 || (!!seen && seen.indexOf(UNLOCK_ENDING) >= 0);
  }

  // 무한 모드는 성공 엔딩을 본 뒤에 열린다.
  function isEndlessUnlocked(seen) {
    return !!seen && seen.indexOf(UNLOCK_ENDING) >= 0;
  }

  // 조건을 만족하고 열려 있는 엔딩 중 아직 안 본 것 가운데 우선순위가 가장 높은 것. 없으면 null.
  function selectEnding(stats, seen) {
    var met = endingsMet(stats);
    for (var i = 0; i < met.length; i++) {
      if (isEndingUnlocked(met[i], seen) && (!seen || seen.indexOf(met[i]) < 0)) return met[i];
    }
    return null;
  }

  // ───────────── 대사 파일 ─────────────
  // src/data/forEvent/kaguyasPepero/*.json 의 내용을 화면이 바로 쓸 수 있게 줄마다 풀어 준다.
  // 파일 형식은 docs/kaguyas-pepero-dialogue.md 참고.
  //  - 화자를 안 쓰면 narrator(나레이션), 장면·등장인물은 앞 줄 것을 이어 쓴다.
  //  - 표정이 있는 화자가 말하면 그 인물이 그 표정으로 (없으면 자기 자리에) 나온다.
  //  - cast 를 쓰면 그 줄의 등장인물·표정·자리를 직접 정한다([] 이면 모두 퇴장).
  //  - 없는 화자·표정·장면·자리는 경고(warnings)를 남기고 안전한 값으로 대신한다.
  var CAST_POSITIONS = ['left', 'center', 'right'];
  // 감정 연출(줄마다 그 인물에게 한 번). 움직임: shake 좌우 흔들림, bounce 위아래 통통, jump 펄쩍,
  // nod 끄덕, tremble 부들부들 / 파티클: tears 눈물, sweat 땀방울, hearts 하트, sparkle 반짝,
  // anger 분노 마크 / 말풍선: exclaim !, question ?, dots …
  var EMOTES = ['shake', 'bounce', 'jump', 'nod', 'tremble', 'tears', 'sweat', 'hearts', 'sparkle', 'anger', 'exclaim', 'question', 'dots'];
  // 화면 전체 효과: shake 화면 흔들림, flash 하얗게 번쩍
  var SCREEN_EFFECTS = ['shake', 'flash'];
  var DEFAULT_FACE = { x: 0.5, y: 0.22 };  // 표정 그림 칸 안에서 얼굴(파티클이 나오는 곳)의 비율 위치

  function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  function normalizeDialogue(data) {
    var warnings = [];
    data = isObject(data) ? data : {};
    var characters = isObject(data.characters) ? data.characters : {};
    var scenes = isObject(data.scenes) ? data.scenes : {};
    var sceneKeys = Object.keys(scenes);
    var rawLines = Array.isArray(data.lines) ? data.lines : [];

    function expressionOf(id, expr, where) {
      var keys = Object.keys(isObject(characters[id].expressions) ? characters[id].expressions : {});
      if (expr != null && keys.indexOf(expr) >= 0) return expr;
      if (expr != null) warnings.push(where + ': ' + id + ' 에 "' + expr + '" 표정이 없음');
      return keys.length ? keys[0] : null;
    }
    function effectList(value, allowed, where, field) {
      var list = Array.isArray(value) ? value : [value];
      var out = [];
      for (var e = 0; e < list.length; e++) {
        if (allowed.indexOf(list[e]) >= 0) { if (out.indexOf(list[e]) < 0) out.push(list[e]); }
        else warnings.push(where + ': ' + field + ' "' + list[e] + '" 는 없는 연출(' + allowed.join(', ') + ')');
      }
      return out;
    }
    function faceOf(id) {
      var f = isObject(characters[id].face) ? characters[id].face : {};
      function ratio(v, d) { return typeof v === 'number' && v === v ? Math.max(0, Math.min(1, v)) : d; }
      return { x: ratio(f.x, DEFAULT_FACE.x), y: ratio(f.y, DEFAULT_FACE.y) };
    }
    function positionOf(id, pos, where) {
      if (pos != null && CAST_POSITIONS.indexOf(pos) >= 0) return pos;
      if (pos != null) warnings.push(where + ': 자리 "' + pos + '" 는 left/center/right 중 하나여야 함');
      var own = characters[id].position;
      return CAST_POSITIONS.indexOf(own) >= 0 ? own : 'center';
    }

    var scene = sceneKeys.length ? sceneKeys[0] : null;
    var cast = [];
    var lines = [];
    for (var i = 0; i < rawLines.length; i++) {
      var where = (i + 1) + '번째 줄';
      var raw = rawLines[i];
      var line = typeof raw === 'string' ? { text: raw } : (isObject(raw) ? raw : {});

      if (line.scene != null) {
        if (sceneKeys.indexOf(line.scene) >= 0) scene = line.scene;
        else warnings.push(where + ': 장면 "' + line.scene + '" 이 scenes 에 없음');
      }

      var speaker = line.speaker == null ? 'narrator' : String(line.speaker);
      if (speaker !== 'narrator' && !isObject(characters[speaker])) {
        warnings.push(where + ': 화자 "' + speaker + '" 가 characters 에 없음');
        speaker = 'narrator';
      }
      var who = isObject(characters[speaker]) ? characters[speaker] : {};
      var lineEmotes = {}; // 이 줄에서만 보여 줄 감정 연출(다음 줄로 이어지지 않는다)

      if (Array.isArray(line.cast)) {
        cast = [];
        for (var k = 0; k < line.cast.length; k++) {
          var m = isObject(line.cast[k]) ? line.cast[k] : { id: line.cast[k] };
          if (!isObject(characters[m.id])) {
            warnings.push(where + ': 등장인물 "' + m.id + '" 가 characters 에 없음');
            continue;
          }
          var expr = m.id === speaker && m.expression == null ? line.expression : m.expression;
          cast.push({ id: m.id, expression: expressionOf(m.id, expr, where), position: positionOf(m.id, m.position, where) });
          var em = m.emote != null ? m.emote : (m.id === speaker ? line.emote : null);
          if (em != null) lineEmotes[m.id] = effectList(em, EMOTES, where, 'emote');
        }
      } else if (isObject(who.expressions)) {
        // 표정이 있는 화자가 말하면 그 인물을 무대에 올리거나 표정만 바꾼다
        var found = false;
        cast = cast.map(function (c) {
          if (c.id !== speaker) return c;
          found = true;
          return { id: c.id, expression: expressionOf(speaker, line.expression, where), position: c.position };
        });
        if (!found) cast.push({ id: speaker, expression: expressionOf(speaker, line.expression, where), position: positionOf(speaker, null, where) });
        if (line.emote != null) lineEmotes[speaker] = effectList(line.emote, EMOTES, where, 'emote');
      } else if (line.emote != null) {
        warnings.push(where + ': 그림이 없는 화자 "' + speaker + '" 에는 emote 를 쓸 수 없음(화면 효과는 screen)');
      }

      // 묘사와 대사는 한 화면에 같이 띄우지 않는다. 묘사가 있으면 이름표 없는 묘사 칸이 먼저 나오고,
      // 동작에 붙는 감정 연출·화면 효과도 그 칸에서 나온다. 대사 칸은 넘긴 뒤에 나온다.
      var description = line.description == null ? '' : String(line.description);
      var text = line.text == null ? '' : String(line.text);
      var screen = line.screen == null ? [] : effectList(line.screen, SCREEN_EFFECTS, where, 'screen');
      var beats = [];
      if (description) beats.push({ kind: 'description', text: description });
      if (text || !description) beats.push({ kind: 'dialogue', text: text });
      for (var b = 0; b < beats.length; b++) {
        var first = b === 0;
        var isDesc = beats[b].kind === 'description';
        lines.push({
          scene: scene,
          speaker: speaker,
          kind: beats[b].kind,
          name: !isDesc && typeof who.name === 'string' ? who.name : '',
          color: typeof who.color === 'string' ? who.color : null,
          text: beats[b].text,
          cast: cast.map(function (c) {
            return {
              id: c.id, expression: c.expression, position: c.position, speaking: c.id === speaker,
              emotes: (first && lineEmotes[c.id]) || [], face: faceOf(c.id)
            };
          }),
          screen: first ? screen : []
        });
      }
    }
    return {
      id: typeof data.id === 'string' ? data.id : '',
      title: data.title == null ? '' : String(data.title),
      scenes: scenes,
      characters: characters,
      lines: lines,
      warnings: warnings
    };
  }

  // ───────────── 저장값 ─────────────
  function parseSeen(raw) {
    if (typeof raw !== 'string') return [];
    var value;
    try { value = JSON.parse(raw); } catch (e) { return []; }
    if (!Array.isArray(value)) return [];
    var out = [];
    for (var i = 0; i < value.length; i++) {
      if (ENDING_IDS.indexOf(value[i]) >= 0 && out.indexOf(value[i]) < 0) out.push(value[i]);
    }
    return out;
  }

  function loadSeen(storage) {
    try {
      return storage ? parseSeen(storage.getItem(STORAGE_KEY)) : [];
    } catch (e) {
      return [];
    }
  }

  function saveSeen(storage, seen) {
    try {
      if (!storage) return false;
      storage.setItem(STORAGE_KEY, JSON.stringify(parseSeen(JSON.stringify(seen))));
      return true;
    } catch (e) {
      return false;
    }
  }

  // 경과 시간(초)을 화면 시계 문구로 바꾼다. 12:00 에서 시작해 CLOCK_STEP_MINUTES 단위로 올라간다.
  function gameClock(elapsed) {
    var steps = CLOCK_TOTAL_MINUTES / CLOCK_STEP_MINUTES;
    var step = Math.floor((elapsed / GAME_SECONDS) * steps);
    var minutes = Math.max(0, Math.min(steps, step)) * CLOCK_STEP_MINUTES;
    var hour = Math.floor(minutes / 60) || 12;
    return hour + ':' + ('0' + (minutes % 60)).slice(-2);
  }

  window.KaguyasPeperoRules = {
    GAME_SECONDS: GAME_SECONDS,
    gameClock: gameClock,
    BENCH_MAX_LAYERS: BENCH_MAX_LAYERS,
    DOUGH: DOUGH,
    OVEN_SLOTS: OVEN_SLOTS,
    ENDLESS_HEARTS: ENDLESS_HEARTS,
    BAKE: BAKE,
    CHOCO: CHOCO,
    SWING: SWING,
    CHOCO_DRAG: CHOCO_DRAG,
    SPRINKLE: SPRINKLE,
    sprinkleStart: sprinkleStart,
    sprinkleCoat: sprinkleCoat,
    sprinkleDone: sprinkleDone,
    STORAGE_KEY: STORAGE_KEY,
    ENDING_IDS: ENDING_IDS.slice(),
    judgeBake: judgeBake,
    judgeChoco: judgeChoco,
    scoreStick: scoreStick,
    totalScore: totalScore,
    summarize: summarize,
    canDrop: canDrop,
    dipDepth: dipDepth,
    swingStep: swingStep,
    dipStart: dipStart,
    dipStep: dipStep,
    stackLanding: stackLanding,
    settleStack: settleStack,
    createMachine: createMachine,
    tickMachine: tickMachine,
    useDough: useDough,
    startMaking: startMaking,
    endingsMet: endingsMet,
    isEndingUnlocked: isEndingUnlocked,
    isEndlessUnlocked: isEndlessUnlocked,
    selectEnding: selectEnding,
    normalizeDialogue: normalizeDialogue,
    EMOTES: EMOTES.slice(),
    SCREEN_EFFECTS: SCREEN_EFFECTS.slice(),
    parseSeen: parseSeen,
    loadSeen: loadSeen,
    saveSeen: saveSeen
  };
})();
