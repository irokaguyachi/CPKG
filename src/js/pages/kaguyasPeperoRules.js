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
  var WORKBENCH_SLOTS = 6;         // 작업대 칸 수
  var OVEN_SLOTS = 3;              // 오븐 칸 수

  // 굽기(초). 게이지는 BAKE.max 에서 멈춘다(꺼내지 않으면 최대 탐 상태).
  var BAKE = { perfectStart: 5, perfectEnd: 6.5, max: 10 };
  // 초콜릿 깊이(%).
  var CHOCO = { perfectStart: 45, perfectEnd: 60, max: 100 };

  // 점수
  var UNDER_BASE = 200;            // 모자람 최소 점수
  var UNDER_RANGE = 800;           // 모자람 비율 가산 폭
  var UNDER_CAP = 999;             // 모자람 최대 점수
  var PERFECT_SCORE = 1000;        // 완벽
  var OVER_PENALTY = 500;          // 탐/오버 최대 감점

  // 엔딩 기준
  var HIDDEN2_TRAY = 20;           // 쟁반 ≥ 20
  var HIDDEN1_EATEN = 11;          // 쟁반 0 이고 먹은 개수 ≥ 11
  var PERFECT_TRAY = 10;           // 쟁반 ≥ 10 이고 전부 완벽
  var SUCCESS_SCORE = 12000;       // 총점 ≥ 12000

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
  // stage: 'dough' | 'baked' | 'dipped' (굽는 중인 막대는 오븐에서 집는 순간 baked)
  // target: 'oven' | 'choco' | 'tray' | 'kaguya'
  var DROP_RULES = {
    dough: { oven: true },
    baked: { choco: true, kaguya: true },
    dipped: { tray: true, kaguya: true }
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

  // ───────────── 엔딩 ─────────────
  function endingsMet(stats) {
    var met = [];
    for (var i = 0; i < ENDING_IDS.length; i++) {
      if (ENDING_TESTS[ENDING_IDS[i]](stats)) met.push(ENDING_IDS[i]);
    }
    return met;
  }

  // 조건을 만족한 엔딩 중 아직 안 본 것 가운데 우선순위가 가장 높은 것. 없으면 null.
  function selectEnding(stats, seen) {
    var met = endingsMet(stats);
    for (var i = 0; i < met.length; i++) {
      if (!seen || seen.indexOf(met[i]) < 0) return met[i];
    }
    return null;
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

  window.KaguyasPeperoRules = {
    GAME_SECONDS: GAME_SECONDS,
    WORKBENCH_SLOTS: WORKBENCH_SLOTS,
    OVEN_SLOTS: OVEN_SLOTS,
    BAKE: BAKE,
    CHOCO: CHOCO,
    SWING: SWING,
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
    endingsMet: endingsMet,
    selectEnding: selectEnding,
    parseSeen: parseSeen,
    loadSeen: loadSeen,
    saveSeen: saveSeen
  };
})();
