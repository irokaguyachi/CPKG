const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const RULES_FILE = path.join(root, 'src/js/pages/kaguyasPeperoRules.js');

// 규칙 파일은 브라우저용 일반 스크립트라, 가짜 window 위에서 실행해 꺼낸다.
function loadRules() {
  const window = {};
  const context = vm.createContext({ window, Math, JSON, Object, Array, Number, String });
  vm.runInContext(fs.readFileSync(RULES_FILE, 'utf8'), context, { filename: RULES_FILE });
  return { R: window.KaguyasPeperoRules, window };
}

const { R, window } = loadRules();
// vm 안에서 만든 배열은 프로토타입이 달라 deepEqual 전에 이쪽 배열로 옮긴다.
const list = value => Array.from(value);

// 쟁반 막대 하나. 굽기·초콜릿 값으로 실제 점수를 계산해 둔다.
function trayStick(bake, depth) {
  return R.scoreStick(bake, depth);
}

function stats(overrides) {
  return Object.assign({ trayCount: 0, perfectCount: 0, eatenCount: 0, totalScore: 0 }, overrides);
}

test('규칙 파일은 window.KaguyasPeperoRules 하나만 노출한다', () => {
  assert.deepEqual(Object.keys(window), ['KaguyasPeperoRules']);
  assert.equal(typeof R.judgeBake, 'function');
  assert.equal(R.GAME_SECONDS, 168);
});

test('gameClock: 12시에서 시작해 15분 단위(5.25초마다)로 올라간다', () => {
  assert.equal(R.gameClock(0), '12:00');
  assert.equal(R.gameClock(5.24), '12:00', '칸을 다 채우기 전에는 그대로');
  assert.equal(R.gameClock(5.25), '12:15');
  assert.equal(R.gameClock(15.75), '12:45');
  assert.equal(R.gameClock(21), '1:00', '12시 다음은 1시');
  assert.equal(R.gameClock(162.75), '7:45');
});

test('gameClock: 끝나는 순간 8:00 이고 범위를 벗어나도 12:00~8:00 안에 머문다', () => {
  assert.equal(R.gameClock(R.GAME_SECONDS), '8:00');
  assert.equal(R.gameClock(999), '8:00');
  assert.equal(R.gameClock(-1), '12:00');
});

test('굽기 판정 경계값', () => {
  assert.equal(R.judgeBake(4.99).grade, 'under');
  assert.equal(R.judgeBake(5).grade, 'perfect');
  assert.equal(R.judgeBake(6.5).grade, 'perfect');
  assert.equal(R.judgeBake(6.51).grade, 'over');
  assert.equal(R.judgeBake(10).grade, 'over');
});

test('초콜릿 판정 경계값', () => {
  // 완벽 구간은 70% 언저리(63~77)
  assert.equal(R.judgeChoco(62.9).grade, 'under');
  assert.equal(R.judgeChoco(63).grade, 'perfect');
  assert.equal(R.judgeChoco(70).grade, 'perfect');
  assert.equal(R.judgeChoco(77).grade, 'perfect');
  assert.equal(R.judgeChoco(77.1).grade, 'over');
  assert.equal(R.judgeChoco(100).grade, 'over');
});

test('모자람 점수: 200 + 800×비율, 반올림, 최대 999', () => {
  assert.equal(R.judgeBake(0).score, 200);
  assert.equal(R.judgeBake(2.5).score, 600);
  assert.equal(R.judgeBake(4.99).score, 998);
  assert.equal(R.judgeChoco(0).score, 200);
  assert.equal(R.judgeChoco(31.5).score, 600);
  assert.equal(R.judgeChoco(62.8).score, 997);
  // 999 상한: 완벽 시작값 바로 아래에서도 1000 이 되지 않는다.
  assert.equal(R.judgeBake(4.9999).score, 999);
  assert.equal(R.judgeChoco(62.9999).score, 999);
  assert.equal(R.judgeBake(-3).score, 200);
});

test('완벽 점수는 +1000', () => {
  assert.equal(R.judgeBake(5).score, 1000);
  assert.equal(R.judgeBake(6).score, 1000);
  assert.equal(R.judgeChoco(70).score, 1000);
});

test('탐/오버 점수: 초과 비율만큼 감점, 최소 -500', () => {
  assert.equal(R.judgeBake(10).score, -500);
  assert.equal(R.judgeBake(25).score, -500);
  assert.equal(R.judgeBake(8.25).score, -250);
  assert.equal(R.judgeChoco(100).score, -500);
  assert.equal(R.judgeChoco(150).score, -500);
  assert.equal(R.judgeChoco(88.5).score, -250);
  assert.equal(R.judgeChoco(77.1).score, -2);
});

test('막대 점수는 굽기 + 초콜릿이고 최대 2000, 둘 다 완벽이면 완벽 막대', () => {
  const best = R.scoreStick(6, 70);
  assert.equal(best.total, 2000);
  assert.equal(best.perfect, true);
  const worst = R.scoreStick(10, 100);
  assert.equal(worst.total, -1000);
  assert.equal(worst.perfect, false);
  const half = R.scoreStick(6, 30);
  assert.equal(half.perfect, false);
  assert.equal(half.total, 1000 + R.judgeChoco(30).score);
});

test('총점은 0 아래로 내려가지 않는다', () => {
  assert.equal(R.totalScore([]), 0);
  assert.equal(R.totalScore([-500, -1000]), 0);
  assert.equal(R.totalScore([2000, -500]), 1500);
  assert.equal(R.totalScore([300, -1000, 200]), 0);
});

test('summarize 는 쟁반 막대와 먹은 개수로 결과를 만든다', () => {
  const s = R.summarize([trayStick(6, 70), trayStick(6, 30), trayStick(10, 100)], 4);
  assert.equal(s.trayCount, 3);
  assert.equal(s.perfectCount, 1);
  assert.equal(s.eatenCount, 4);
  assert.equal(s.totalScore, R.totalScore([2000, 1000 + R.judgeChoco(30).score, -1000]));
});

test('엔딩 5종 조건', () => {
  assert.equal(R.endingsMet(stats({ trayCount: 20, totalScore: 0 })).includes('hidden2'), true);
  assert.equal(R.endingsMet(stats({ trayCount: 0, eatenCount: 11 })).includes('hidden1'), true);
  assert.equal(R.endingsMet(stats({ trayCount: 10, perfectCount: 10, totalScore: 20000 })).includes('perfect'), true);
  assert.equal(R.endingsMet(stats({ totalScore: 12000 })).includes('success'), true);
  assert.deepEqual(list(R.endingsMet(stats({ totalScore: 11999 }))), ['fail']);
});

test('경계 개수: 쟁반 14/15, 먹은 개수 10/11, 완벽 쟁반 9/10', () => {
  assert.equal(R.endingsMet(stats({ trayCount: 14 })).includes('hidden2'), false);
  assert.equal(R.endingsMet(stats({ trayCount: 15 })).includes('hidden2'), true);
  assert.equal(R.endingsMet(stats({ eatenCount: 10 })).includes('hidden1'), false);
  assert.equal(R.endingsMet(stats({ eatenCount: 11 })).includes('hidden1'), true);
  // 쟁반에 하나라도 있으면 hidden1 아님
  assert.equal(R.endingsMet(stats({ trayCount: 1, eatenCount: 30 })).includes('hidden1'), false);
  assert.equal(R.endingsMet(stats({ trayCount: 9, perfectCount: 9, totalScore: 18000 })).includes('perfect'), false);
  assert.equal(R.endingsMet(stats({ trayCount: 10, perfectCount: 10, totalScore: 20000 })).includes('perfect'), true);
  assert.equal(R.endingsMet(stats({ trayCount: 10, perfectCount: 9, totalScore: 19000 })).includes('perfect'), false);
});

test('조건이 겹치면 우선순위가 높은 엔딩을 고른다', () => {
  // 20개 전부 완벽: hidden2 > perfect > success
  const all = stats({ trayCount: 20, perfectCount: 20, totalScore: 40000 });
  assert.deepEqual(list(R.endingsMet(all)), ['hidden2', 'perfect', 'success']);
  assert.equal(R.selectEnding(all, ['success']), 'hidden2');
  // 10개 완벽: perfect 가 먼저
  assert.equal(R.selectEnding(stats({ trayCount: 10, perfectCount: 10, totalScore: 20000 }), ['success']), 'perfect');
  // 쟁반 0, 11개 먹음: hidden1 > fail
  assert.equal(R.selectEnding(stats({ eatenCount: 11 }), ['success']), 'hidden1');
  assert.equal(R.selectEnding(stats({ totalScore: 12000 }), []), 'success');
  assert.equal(R.selectEnding(stats({ totalScore: 100 }), []), 'fail');
});

test('이미 본 엔딩은 건너뛰고, 남은 것이 없으면 null', () => {
  const all = stats({ trayCount: 20, perfectCount: 20, totalScore: 40000 });
  assert.equal(R.selectEnding(all, ['success', 'hidden2']), 'perfect');
  assert.equal(R.selectEnding(all, ['success', 'hidden2', 'perfect']), null);
  assert.equal(R.selectEnding(stats({ totalScore: 0 }), ['fail']), null);
  // fail 을 봤어도 success 조건이면 success
  assert.equal(R.selectEnding(stats({ totalScore: 13000 }), ['fail']), 'success');
});

test('성공 엔딩을 보기 전에는 실패·성공 엔딩만 나온다', () => {
  // 완벽·히든 조건을 채워도 점수에 따라 성공 또는 실패로 간다
  const all = stats({ trayCount: 20, perfectCount: 20, totalScore: 40000 });
  assert.equal(R.selectEnding(all, []), 'success');
  assert.equal(R.selectEnding(stats({ trayCount: 10, perfectCount: 10, totalScore: 20000 }), []), 'success');
  assert.equal(R.selectEnding(stats({ eatenCount: 11 }), []), 'fail');
  assert.equal(R.selectEnding(stats({ trayCount: 20, totalScore: 0 }), []), 'fail');
  // 저장값이 없어도 같다
  assert.equal(R.selectEnding(stats({ eatenCount: 11 }), null), 'fail');
  // 실패 엔딩만 봐서는 열리지 않는다
  assert.equal(R.selectEnding(stats({ eatenCount: 11 }), ['fail']), null);
  // 추가 엔딩 하나를 이미 봤어도 성공 전이면 나머지는 잠겨 있다
  assert.equal(R.selectEnding(all, ['hidden1']), 'success');
});

test('성공 엔딩을 본 뒤에는 추가 엔딩이 열린다', () => {
  assert.equal(R.selectEnding(stats({ eatenCount: 11 }), ['fail', 'success']), 'hidden1');
  assert.equal(R.selectEnding(stats({ trayCount: 20, totalScore: 0 }), ['success']), 'hidden2');
  assert.equal(R.selectEnding(stats({ trayCount: 10, perfectCount: 10, totalScore: 20000 }), ['success']), 'perfect');
  // 추가 엔딩 조건이 아니면 평소처럼 실패, 다 본 조건이면 null
  assert.equal(R.selectEnding(stats({ totalScore: 100 }), ['success']), 'fail');
  assert.equal(R.selectEnding(stats({ totalScore: 13000 }), ['success']), null);
});

test('isEndingUnlocked: 실패·성공은 언제나, 나머지는 성공 엔딩을 본 뒤에', () => {
  ['fail', 'success'].forEach((id) => {
    assert.equal(R.isEndingUnlocked(id, []), true);
    assert.equal(R.isEndingUnlocked(id, null), true);
  });
  ['perfect', 'hidden1', 'hidden2'].forEach((id) => {
    assert.equal(R.isEndingUnlocked(id, []), false);
    assert.equal(R.isEndingUnlocked(id, null), false);
    assert.equal(R.isEndingUnlocked(id, ['fail']), false);
    assert.equal(R.isEndingUnlocked(id, ['success']), true);
  });
});

test('isEndlessUnlocked: 무한 모드는 성공 엔딩을 본 뒤에 열린다', () => {
  assert.equal(R.isEndlessUnlocked(null), false);
  assert.equal(R.isEndlessUnlocked([]), false);
  assert.equal(R.isEndlessUnlocked(['fail']), false);
  assert.equal(R.isEndlessUnlocked(['fail', 'success']), true);
});

test('망친 막대를 카구야에게 먹여도 perfect 는 유지된다', () => {
  const tray = [];
  for (let i = 0; i < 10; i++) tray.push(trayStick(6, 70));
  // 탄 막대 여러 개를 먹였다 — 먹은 막대는 쟁반에 없으므로 판정에 들어가지 않는다.
  const s = R.summarize(tray, 5);
  assert.equal(s.perfectCount, 10);
  assert.equal(R.selectEnding(s, ['success']), 'perfect');
});

test('canDrop: 단계별로 놓을 수 있는 곳', () => {
  assert.equal(R.canDrop('dough', 'oven'), true);
  assert.equal(R.canDrop('dough', 'kaguya'), false);
  assert.equal(R.canDrop('dough', 'choco'), false);
  assert.equal(R.canDrop('dough', 'tray'), false);
  assert.equal(R.canDrop('baked', 'choco'), true);
  assert.equal(R.canDrop('baked', 'kaguya'), true);
  assert.equal(R.canDrop('baked', 'tray'), false);
  assert.equal(R.canDrop('baked', 'oven'), true); // 다시 넣어 더 굽기
  assert.equal(R.canDrop('dipped', 'choco'), true); // 다시 담가 더 묻히기
  assert.equal(R.canDrop('dipped', 'oven'), false);
  assert.equal(R.canDrop('dipped', 'tray'), false); // 스파클링을 묻혀야 완성
  assert.equal(R.canDrop('dipped', 'kaguya'), true);
  assert.equal(R.canDrop('sprinkled', 'tray'), true);
  assert.equal(R.canDrop('sprinkled', 'kaguya'), true);
  assert.equal(R.canDrop('sprinkled', 'choco'), false);
  assert.equal(R.canDrop('sprinkled', 'oven'), false);
});

test('canDrop: 스파클링 트레이에는 초콜릿만 묻힌 막대만 눕힌다', () => {
  assert.equal(R.canDrop('dipped', 'sprinkle'), true);
  assert.equal(R.canDrop('baked', 'sprinkle'), false);
  assert.equal(R.canDrop('dough', 'sprinkle'), false);
  assert.equal(R.canDrop('sprinkled', 'sprinkle'), false);
});

test('스파클링: 눕혀서 한 면, 뒤집어서 반대 면을 번갈아 각 면마다 정해진 횟수 묻혀야 완성', () => {
  const n = R.SPRINKLE.coatsPerSide;
  assert.equal(n, 2);
  let st = R.sprinkleStart();
  assert.equal(R.sprinkleDone(st), false);
  let r = R.sprinkleCoat(st, 'a');
  assert.equal(r.counted, true);
  st = r.state;
  assert.equal(st.a, 1);
  // 뒤집지 않고 같은 면을 또 대면 세지 않는다
  r = R.sprinkleCoat(st, 'a');
  assert.equal(r.counted, false);
  assert.equal(r.state.a, 1);
  // a, b, a, b 로 번갈아 대면 완성
  st = R.sprinkleCoat(st, 'b').state;
  st = R.sprinkleCoat(st, 'a').state;
  assert.equal(R.sprinkleDone(st), false);
  st = R.sprinkleCoat(st, 'b').state;
  assert.equal(st.a, 2);
  assert.equal(st.b, 2);
  assert.equal(R.sprinkleDone(st), true);
});

test('스파클링: 다 묻은 면은 더 세지 않지만, 대면 뒤집은 것으로 쳐서 반대 면을 셀 수 있다', () => {
  // a 2번, b 1번에서 마지막이 b
  let st = { a: 2, b: 1, last: 'b' };
  let r = R.sprinkleCoat(st, 'a');
  assert.equal(r.counted, false);
  assert.equal(r.state.a, 2);
  r = R.sprinkleCoat(r.state, 'b');
  assert.equal(r.counted, true);
  assert.equal(R.sprinkleDone(r.state), true);
  // 원래 상태는 바꾸지 않는다
  assert.equal(st.b, 1);
  // 없는 면 이름은 무시
  assert.equal(R.sprinkleCoat(R.sprinkleStart(), 'x').counted, false);
});

test('dipDepth: 막대 두 끝의 y 로 수면 아래 비율(0~100)을 구한다', () => {
  // 세로 막대(길이 84), 수면 124
  assert.equal(R.dipDepth(16, 100, 124), 0);
  assert.equal(R.dipDepth(40, 124, 124), 0);
  assert.equal(R.dipDepth(82, 166, 124), 50);
  assert.equal(R.dipDepth(124, 208, 124), 100);
  assert.equal(R.dipDepth(300, 384, 124), 100);
  // 끝의 순서는 상관없다(뒤집혀 잡혀도 같은 깊이)
  assert.equal(R.dipDepth(166, 82, 124), 50);
  // 기울어진 막대: 세로 길이 기준 비율
  assert.equal(R.dipDepth(104, 144, 124), 50);
  // 수평 막대: 수면 위면 0, 아래면 100
  assert.equal(R.dipDepth(120, 120, 124), 0);
  assert.equal(R.dipDepth(130, 130, 124), 100);
});

// 잡은 채로 time 초 동안 accel 을 주며 흔든다.
function swing(grab, seconds, accelAt, start) {
  let state = start || { angle: 0, spin: 0 };
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    state = R.swingStep(state, grab, accelAt ? accelAt(t) : { x: 0, y: 0 }, dt, { length: 84, width: 10 });
  }
  return state;
}

test('swingStep: 중심보다 위를 잡으면 아래로 매달려 제자리로 돌아온다', () => {
  const s = swing({ q: 0, s: -40 }, 6, null, { angle: 0.8, spin: 0 });
  assert.ok(Math.abs(s.angle) < 0.05, 'settles near 0: ' + s.angle);
});

test('swingStep: 중심보다 아래를 잡으면 뒤집혀 반대로 매달린다', () => {
  const s = swing({ q: 0, s: 40 }, 6, null, { angle: 0.05, spin: 0 });
  assert.ok(Math.abs(Math.abs(s.angle) - Math.PI) < 0.1, 'flips to π: ' + s.angle);
});

test('swingStep: 정중앙을 잡으면 중력으로는 돌지 않는다', () => {
  const s = swing({ q: 0, s: 0 }, 2, null, { angle: 0.7, spin: 0 });
  assert.ok(Math.abs(s.angle - 0.7) < 1e-9);
});

test('swingStep: 오른쪽으로 가속하면 아래 끝이 뒤로(왼쪽으로) 처진다', () => {
  const s = swing({ q: 0, s: -40 }, 0.1, () => ({ x: 3000, y: 0 }));
  // 각도가 양수면 막대 아래 끝이 왼쪽으로 간다
  assert.ok(s.angle > 0.05, 'lags behind: ' + s.angle);
});

test('swingStep: 세게 흔들면 크게 돌고, 회전 속도는 상한을 넘지 않는다', () => {
  let maxAngle = 0;
  let maxSpin = 0;
  let state = { angle: 0, spin: 0 };
  for (let i = 0; i < 240; i++) {
    const t = i / 60;
    const ax = Math.sin(t * 2 * Math.PI * 3) > 0 ? 1e6 : -1e6; // 상한을 크게 넘는 가속
    state = R.swingStep(state, { q: 0, s: -40 }, { x: ax, y: 0 }, 1 / 60, { length: 84, width: 10 });
    maxAngle = Math.max(maxAngle, Math.abs(state.angle));
    maxSpin = Math.max(maxSpin, Math.abs(state.spin));
  }
  assert.ok(maxAngle > Math.PI / 2, 'swings wide: ' + maxAngle);
  assert.ok(maxSpin <= R.SWING.maxSpin + 1e-9, 'spin capped: ' + maxSpin);
  assert.ok(Number.isFinite(state.angle) && Number.isFinite(state.spin));
});

test('swingStep: 시간이 0 이면 그대로', () => {
  const s = R.swingStep({ angle: 1, spin: 2 }, { q: 0, s: -40 }, { x: 0, y: 0 }, 0, { length: 84, width: 10 });
  assert.equal(s.angle, 1);
  assert.equal(s.spin, 2);
});

test('본 엔딩 저장값: 정상, 손상, 저장 차단', () => {
  const store = {};
  const ok = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  assert.equal(R.STORAGE_KEY, 'kaguyasPepero.seenEndings');
  assert.deepEqual(list(R.loadSeen(ok)), []);
  assert.equal(R.saveSeen(ok, ['fail', 'success']), true);
  assert.equal(store[R.STORAGE_KEY], '["fail","success"]');
  assert.deepEqual(list(R.loadSeen(ok)), ['fail', 'success']);

  // 깨진 JSON, 배열이 아닌 값, 모르는 ID·중복은 걸러진다.
  store[R.STORAGE_KEY] = '{oops';
  assert.deepEqual(list(R.loadSeen(ok)), []);
  store[R.STORAGE_KEY] = '{"a":1}';
  assert.deepEqual(list(R.loadSeen(ok)), []);
  store[R.STORAGE_KEY] = '"fail"';
  assert.deepEqual(list(R.loadSeen(ok)), []);
  store[R.STORAGE_KEY] = '["fail", 3, null, "nope", "fail", "hidden1"]';
  assert.deepEqual(list(R.loadSeen(ok)), ['fail', 'hidden1']);

  // 저장소 자체가 없거나 접근이 막혀도 오류 없이 첫 방문처럼 동작한다.
  const blocked = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('QuotaExceededError'); }
  };
  assert.deepEqual(list(R.loadSeen(blocked)), []);
  assert.equal(R.saveSeen(blocked, ['fail']), false);
  assert.deepEqual(list(R.loadSeen(null)), []);
  assert.equal(R.saveSeen(null, ['fail']), false);
  assert.deepEqual(list(R.parseSeen(undefined)), []);
});

test('stackLanding: 겹치는 막대 중 가장 높은 층 바로 위에 놓인다', () => {
  assert.equal(R.stackLanding([], 100, 84), 0);
  // 겹치지 않으면 바닥
  assert.equal(R.stackLanding([{ x: 0, layer: 0 }], 100, 84), 0);
  // 겹치면 그 위
  assert.equal(R.stackLanding([{ x: 60, layer: 0 }], 100, 84), 1);
  assert.equal(R.stackLanding([{ x: 60, layer: 0 }, { x: 120, layer: 3 }, { x: 300, layer: 9 }], 100, 84), 4);
});

test('settleStack: 아래 막대를 빼면 위 막대가 내려앉는다', () => {
  // 세 개를 같은 자리에 쌓은 뒤 가운데(1층)를 뺀 상황
  const items = [{ x: 100, layer: 0 }, { x: 100, layer: 2 }];
  assert.deepEqual(list(R.settleStack(items, 84)), [0, 1]);
  // 옆으로 비켜 있던 막대는 바닥으로
  assert.deepEqual(list(R.settleStack([{ x: 100, layer: 0 }, { x: 300, layer: 1 }], 84)), [0, 0]);
  // 계단처럼 걸친 막대
  assert.deepEqual(list(R.settleStack([{ x: 0, layer: 0 }, { x: 60, layer: 1 }, { x: 120, layer: 2 }], 84)), [0, 1, 2]);
  assert.deepEqual(list(R.settleStack([{ x: 60, layer: 1 }, { x: 120, layer: 2 }], 84)), [0, 1]);
});

test('반죽 기계: 처음 2초 동안 만들고, 다 쓰면 클릭해야 다시 만든다', () => {
  const m = R.createMachine();
  assert.equal(m.making, true);
  assert.equal(R.useDough(m), false, '만드는 중에는 못 쓴다');
  R.tickMachine(m, R.DOUGH.makeSeconds - 0.01);
  assert.equal(m.making, true);
  assert.equal(m.dough, 0);
  R.tickMachine(m, 0.02);
  assert.equal(m.making, false);
  assert.equal(m.dough, R.DOUGH.batch);
  assert.equal(R.startMaking(m), false, '남아 있으면 다시 만들지 않는다');
  for (let i = 0; i < R.DOUGH.batch; i++) assert.equal(R.useDough(m), true);
  // 다 쓰면 저절로 차지 않고 빈 채로 기다린다
  assert.equal(m.dough, 0);
  assert.equal(m.making, false);
  R.tickMachine(m, 10);
  assert.equal(m.dough, 0, '시간이 지나도 저절로 차지 않는다');
  assert.equal(R.useDough(m), false);
  // 빈 기계를 누르면 그때부터 만든다
  assert.equal(R.startMaking(m), true);
  assert.equal(m.making, true);
  assert.equal(m.progress, 0);
  assert.equal(R.startMaking(m), false, '만드는 중에 또 누르면 무시');
  R.tickMachine(m, R.DOUGH.makeSeconds / 2);
  assert.ok(Math.abs(m.progress - 0.5) < 1e-9);
  R.tickMachine(m, R.DOUGH.makeSeconds / 2);
  assert.equal(m.dough, R.DOUGH.batch);
  // 시간이 0 이거나 음수면 변하지 않는다
  R.tickMachine(m, -5);
  assert.equal(m.dough, R.DOUGH.batch);
});

test('작업대 한 더미에 쌓을 수 있는 반죽 수에는 최대값이 있다', () => {
  assert.ok(Number.isInteger(R.BENCH_MAX_LAYERS) && R.BENCH_MAX_LAYERS > 0);
  // 같은 자리에 최대값만큼 쌓이면 다음 막대는 그 위(최대 층)에 올라가려 한다 → 페이지가 막는다
  const items = [];
  for (let i = 0; i < R.BENCH_MAX_LAYERS; i++) items.push({ x: 76, layer: R.stackLanding(items, 76, 84) });
  assert.equal(items[items.length - 1].layer, R.BENCH_MAX_LAYERS - 1);
  assert.equal(R.stackLanding(items, 76, 84), R.BENCH_MAX_LAYERS);
});

// 담그기 진행: tipY 는 담기는 쪽 끝의 y, 수면은 262
function dipRun(samples) {
  let state = R.dipStart();
  const events = [];
  let prev = samples[0].tipY;
  for (const s of samples) {
    state = R.dipStep(state, Object.assign({ prevTipY: prev, surfaceY: 262 }, s));
    events.push(state.event);
    prev = s.tipY;
  }
  return { state, events };
}

test('dipStep: 위에서 아래로 담가야 초콜릿이 묻는다', () => {
  const r = dipRun([
    { tipY: 240, overPot: true, depth: 0 },
    { tipY: 280, overPot: true, depth: 20 },
    { tipY: 320, overPot: true, depth: 70 }
  ]);
  assert.deepEqual(r.events, [null, 'enter', null]);
  assert.equal(r.state.phase, 'in');
  assert.equal(r.state.max, 70);
});

test('dipStep: 수면 아래에서 옆으로 밀고 들어오면 막히고 묻지 않는다', () => {
  const r = dipRun([
    { tipY: 300, overPot: false, depth: 0 },
    { tipY: 300, overPot: true, depth: 45 },
    { tipY: 310, overPot: true, depth: 55 }
  ]);
  assert.deepEqual(r.events, [null, 'blocked', null]);
  assert.equal(r.state.phase, 'blocked');
  assert.equal(r.state.max, 0);
  // 수면 위로 올렸다가 다시 내려야 담긴다
  let s = R.dipStep(r.state, { tipY: 250, prevTipY: 310, surfaceY: 262, overPot: true, depth: 0 });
  assert.equal(s.phase, 'out');
  s = R.dipStep(s, { tipY: 290, prevTipY: 250, surfaceY: 262, overPot: true, depth: 30 });
  assert.equal(s.event, 'enter');
  assert.equal(s.max, 30);
});

test('dipStep: 들어간 가장 깊은 깊이가 유지되고, 빼면 그 깊이로 확정된다', () => {
  const r = dipRun([
    { tipY: 250, overPot: true, depth: 0 },
    { tipY: 330, overPot: true, depth: 80 },
    { tipY: 300, overPot: true, depth: 45 },   // 조금 올려도 묻은 높이는 그대로
    { tipY: 255, overPot: true, depth: 0 }     // 수면 위로 빼면 확정
  ]);
  assert.deepEqual(r.events, [null, 'enter', null, 'done']);
  assert.equal(r.state.phase, 'done');
  assert.equal(r.state.max, 80);
  // 확정된 뒤에는 다시 담가도 바뀌지 않는다
  const again = R.dipStep(r.state, { tipY: 340, prevTipY: 255, surfaceY: 262, overPot: true, depth: 95 });
  assert.equal(again.max, 80);
  assert.equal(again.event, null);
});

test('dipStep: 담근 채 통 옆으로 빠져나가도 확정된다', () => {
  const r = dipRun([
    { tipY: 250, overPot: true, depth: 0 },
    { tipY: 310, overPot: true, depth: 60 },
    { tipY: 310, overPot: false, depth: 0 }
  ]);
  assert.equal(r.events[2], 'done');
  assert.equal(r.state.max, 60);
});

test('dipStep: 담근 끝이 수면 근처에서 살짝 출렁여도 확정되지 않는다', () => {
  const r = dipRun([
    { tipY: 250, overPot: true, depth: 0 },
    { tipY: 300, overPot: true, depth: 50 },
    { tipY: 261, overPot: true, depth: 0 },   // 수면 1px 위: 아직 담근 중
    { tipY: 310, overPot: true, depth: 60 }
  ]);
  assert.deepEqual(r.events, [null, 'enter', null, null]);
  assert.equal(r.state.phase, 'in');
  assert.equal(r.state.max, 60);
});

// ───────────── 대사 파일 ─────────────
// vm 안에서 만든 배열·객체를 이쪽 것으로 옮겨서 비교한다.
const normalize = value => JSON.parse(JSON.stringify(R.normalizeDialogue(value)));
const CAST = {
  narrator: { name: '' },
  kaguya: { name: '카구야', color: '#ff6f9c', position: 'center', expressions: { 기본: null, 웃음: 'a.png', 놀람: null } },
  other: { name: '누군가', position: 'right', expressions: { 기본: null } }
};

test('normalizeDialogue: 화자·표정·묘사·장면을 줄마다 풀어 준다', () => {
  const d = normalize({
    id: 'intro', title: '제목',
    scenes: { 첫장면: null, 둘째: 'b.png' },
    characters: CAST,
    lines: [
      { speaker: 'narrator', description: '묘사만 있는 줄' },
      { speaker: 'kaguya', expression: '웃음', text: '안녕' },
      { speaker: 'kaguya', text: '표정 생략', scene: '둘째' },
      { speaker: 'other', text: '둘이 같이' },
      '문자열 한 줄'
    ]
  });
  assert.equal(d.title, '제목');
  assert.equal(d.warnings.length, 0, d.warnings.join('\n'));
  const L = d.lines;
  assert.equal(L.length, 5);
  // 1줄: 나레이션, 아무도 안 나옴, 첫 장면
  assert.equal(L[0].speaker, 'narrator');
  assert.equal(L[0].name, '');
  assert.equal(L[0].kind, 'description');
  assert.equal(L[0].text, '묘사만 있는 줄');
  assert.equal(L[0].scene, '첫장면');
  assert.equal(L[0].cast.length, 0);
  // 2줄: 카구야가 웃는 표정으로 자기 자리(center)에 나오며 말함
  assert.deepEqual(L[1].cast.map(c => [c.id, c.expression, c.position, c.speaking]), [['kaguya', '웃음', 'center', true]]);
  assert.equal(L[1].name, '카구야');
  assert.equal(L[1].color, '#ff6f9c');
  // 3줄: 표정을 안 쓰면 첫 표정(기본), 장면 교체
  assert.equal(L[2].cast[0].expression, '기본');
  assert.equal(L[2].scene, '둘째');
  // 4줄: 다른 인물이 들어오면 카구야는 남아 있고 말하지 않는 쪽이 된다, 장면은 이어짐
  assert.deepEqual(L[3].cast.map(c => [c.id, c.speaking]), [['kaguya', false], ['other', true]]);
  assert.equal(L[3].scene, '둘째');
  // 5줄: 문자열은 나레이션 대사, 등장인물은 그대로
  assert.equal(L[4].text, '문자열 한 줄');
  assert.equal(L[4].speaker, 'narrator');
  assert.equal(L[4].cast.length, 2);
});

test('normalizeDialogue: 묘사와 대사가 같이 있으면 묘사 칸 → 대사 칸으로 따로 나온다', () => {
  const d = normalize({
    scenes: { s: null, t: null },
    characters: CAST,
    lines: [
      { speaker: 'kaguya', expression: '놀람', emote: ['jump', 'exclaim'], screen: 'shake', scene: 't',
        description: '휙 돌아본다.', text: '에엑?!' },
      { speaker: 'kaguya', text: '대사만' }
    ]
  });
  assert.deepEqual(d.warnings, []);
  const L = d.lines;
  assert.equal(L.length, 3);
  // 묘사 칸: 이름표 없음, 인물은 이미 그 표정으로 서 있고, 연출·화면 효과가 여기서 나온다
  assert.deepEqual([L[0].kind, L[0].text, L[0].name, L[0].scene], ['description', '휙 돌아본다.', '', 't']);
  assert.deepEqual(L[0].cast.map(c => [c.id, c.expression, c.speaking, c.emotes]), [['kaguya', '놀람', true, ['jump', 'exclaim']]]);
  assert.deepEqual(L[0].screen, ['shake']);
  // 대사 칸: 이름표가 붙고, 연출은 되풀이하지 않는다
  assert.deepEqual([L[1].kind, L[1].text, L[1].name, L[1].scene], ['dialogue', '에엑?!', '카구야', 't']);
  assert.deepEqual(L[1].cast.map(c => [c.expression, c.emotes]), [['놀람', []]]);
  assert.deepEqual(L[1].screen, []);
  // 묘사 없는 줄은 한 칸
  assert.deepEqual([L[2].kind, L[2].text], ['dialogue', '대사만']);
});

test('normalizeDialogue: cast 로 등장인물·표정·자리를 직접 정한다', () => {
  const d = normalize({
    scenes: { s: null },
    characters: CAST,
    lines: [
      { speaker: 'kaguya', text: 'a', cast: [{ id: 'kaguya', expression: '놀람', position: 'left' }, { id: 'other', position: 'right' }] },
      { speaker: 'narrator', text: '퇴장', cast: [] }
    ]
  });
  assert.equal(d.warnings.length, 0, d.warnings.join('\n'));
  assert.deepEqual(d.lines[0].cast.map(c => [c.id, c.expression, c.position, c.speaking]),
    [['kaguya', '놀람', 'left', true], ['other', '기본', 'right', false]]);
  assert.equal(d.lines[1].cast.length, 0);
});

test('normalizeDialogue: 없는 화자·표정·장면은 경고하고 안전하게 대신한다', () => {
  const d = normalize({
    scenes: { s: null },
    characters: CAST,
    lines: [
      { speaker: 'ghost', text: '누구' },
      { speaker: 'kaguya', expression: '화남', text: '없는 표정' },
      { scene: '없는장면', text: '없는 장면' },
      { speaker: 'kaguya', text: 'x', cast: [{ id: 'nobody' }, { id: 'kaguya', position: 'top' }] }
    ]
  });
  assert.equal(d.lines[0].speaker, 'narrator');
  assert.equal(d.lines[1].cast[0].expression, '기본');
  assert.equal(d.lines[2].scene, 's');
  assert.deepEqual(d.lines[3].cast.map(c => [c.id, c.position]), [['kaguya', 'center']]);
  assert.equal(d.warnings.length, 5, d.warnings.join('\n'));
  // 아예 깨진 값도 오류 없이 빈 대본이 된다
  for (const bad of [null, 'x', 3, [], { lines: 'no' }]) {
    const e = normalize(bad);
    assert.equal(e.lines.length, 0);
  }
});

test('대사 파일: 인트로·엔딩 3종·히든 엔딩 2종이 모두 있고 경고 없이 읽힌다', () => {
  const dir = path.join(root, 'src/data/forEvent/kaguyasPepero');
  const files = {
    story: 'intro.json',
    success: 'endings/success.json', perfect: 'endings/perfect.json', fail: 'endings/fail.json',
    hidden1: 'hidden/hidden1.json', hidden2: 'hidden/hidden2.json'
  };
  // 엔딩 ID 는 규칙의 엔딩 목록과 같아야 한다
  assert.deepEqual(Object.keys(files).filter(k => k !== 'story').sort(), list(R.ENDING_IDS).sort());
  // 페이지가 같은 경로를 읽는지
  const page = fs.readFileSync(path.join(root, 'src/js/pages/kaguyasPeperoPage.js'), 'utf8');
  for (const [id, rel] of Object.entries(files)) {
    const json = JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
    assert.equal(json.id, id, rel);
    const d = normalize(json);
    assert.deepEqual(list(d.warnings), [], rel + ': ' + d.warnings.join('\n'));
    assert.ok(d.lines.length > 0, rel + ' has lines');
    assert.ok(d.title, rel + ' has title');
    assert.ok(page.includes("'../data/forEvent/kaguyasPepero/" + rel + "'"), 'page loads ' + rel);
  }
});

test('normalizeDialogue: 감정 연출(emote)은 화자에게, cast 로 다른 인물에게도 준다', () => {
  const d = normalize({
    scenes: { s: null },
    characters: CAST,
    lines: [
      { speaker: 'kaguya', expression: '웃음', emote: 'bounce', text: 'a' },
      { speaker: 'kaguya', emote: ['tears', 'shake'], text: 'b' },
      { speaker: 'kaguya', text: 'c' },  // 다음 줄로 이어지지 않는다
      { speaker: 'kaguya', text: 'd', cast: [{ id: 'kaguya', emote: 'jump' }, { id: 'other', emote: ['sweat'] }] },
      { speaker: 'narrator', text: 'e', screen: ['shake', 'flash'] }
    ]
  });
  assert.deepEqual(d.warnings, []);
  assert.deepEqual(d.lines[0].cast[0].emotes, ['bounce']);
  assert.deepEqual(d.lines[1].cast[0].emotes, ['tears', 'shake']);
  assert.deepEqual(d.lines[2].cast[0].emotes, []);
  assert.deepEqual(d.lines[3].cast.map(c => [c.id, c.emotes]), [['kaguya', ['jump']], ['other', ['sweat']]]);
  assert.deepEqual(d.lines[4].screen, ['shake', 'flash']);
  assert.deepEqual(d.lines[0].screen, []);
  // 나레이션 줄에서는 서 있는 인물의 연출도 비워진다
  assert.deepEqual(d.lines[4].cast.map(c => c.emotes), [[], []]);
});

test('normalizeDialogue: 모르는 연출 이름은 경고하고 빼며, 그림 없는 화자의 emote 는 경고', () => {
  const d = normalize({
    scenes: { s: null },
    characters: CAST,
    lines: [
      { speaker: 'kaguya', emote: ['bounce', 'dance'], text: 'a' },
      { speaker: 'narrator', emote: 'tears', text: 'b' },
      { speaker: 'kaguya', screen: 'boom', text: 'c' }
    ]
  });
  assert.deepEqual(d.lines[0].cast[0].emotes, ['bounce']);
  assert.deepEqual(d.lines[2].screen, []);
  assert.equal(d.warnings.length, 3, d.warnings.join('\n'));
  assert.ok(R.EMOTES.includes('tears') && R.EMOTES.includes('hearts'));
  assert.deepEqual(list(R.SCREEN_EFFECTS), ['shake', 'flash']);
});

test('normalizeDialogue: 인물의 얼굴 위치(face)를 0~1 비율로 풀어 준다', () => {
  const d = normalize({
    characters: {
      a: { name: 'A', expressions: { 기본: null }, face: { x: 0.4, y: 0.3 } },
      b: { name: 'B', expressions: { 기본: null } },
      c: { name: 'C', expressions: { 기본: null }, face: { x: 2, y: 'x' } }
    },
    lines: [{ speaker: 'a', text: '1', cast: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }]
  });
  assert.deepEqual(d.lines[0].cast.map(c => c.face), [{ x: 0.4, y: 0.3 }, { x: 0.5, y: 0.22 }, { x: 1, y: 0.22 }]);
});
