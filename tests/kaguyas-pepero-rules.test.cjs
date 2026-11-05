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
  assert.equal(R.GAME_SECONDS, 120);
});

test('굽기 판정 경계값', () => {
  assert.equal(R.judgeBake(4.99).grade, 'under');
  assert.equal(R.judgeBake(5).grade, 'perfect');
  assert.equal(R.judgeBake(6.5).grade, 'perfect');
  assert.equal(R.judgeBake(6.51).grade, 'over');
  assert.equal(R.judgeBake(10).grade, 'over');
});

test('초콜릿 판정 경계값', () => {
  assert.equal(R.judgeChoco(44.9).grade, 'under');
  assert.equal(R.judgeChoco(45).grade, 'perfect');
  assert.equal(R.judgeChoco(60).grade, 'perfect');
  assert.equal(R.judgeChoco(60.1).grade, 'over');
  assert.equal(R.judgeChoco(100).grade, 'over');
});

test('모자람 점수: 200 + 800×비율, 반올림, 최대 999', () => {
  assert.equal(R.judgeBake(0).score, 200);
  assert.equal(R.judgeBake(2.5).score, 600);
  assert.equal(R.judgeBake(4.99).score, 998);
  assert.equal(R.judgeChoco(0).score, 200);
  assert.equal(R.judgeChoco(44.9).score, 998);
  // 999 상한: 완벽 시작값 바로 아래에서도 1000 이 되지 않는다.
  assert.equal(R.judgeBake(4.9999).score, 999);
  assert.equal(R.judgeChoco(44.9999).score, 999);
  assert.equal(R.judgeBake(-3).score, 200);
});

test('완벽 점수는 +1000', () => {
  assert.equal(R.judgeBake(5).score, 1000);
  assert.equal(R.judgeBake(6).score, 1000);
  assert.equal(R.judgeChoco(52).score, 1000);
});

test('탐/오버 점수: 초과 비율만큼 감점, 최소 -500', () => {
  assert.equal(R.judgeBake(10).score, -500);
  assert.equal(R.judgeBake(25).score, -500);
  assert.equal(R.judgeBake(8.25).score, -250);
  assert.equal(R.judgeChoco(100).score, -500);
  assert.equal(R.judgeChoco(150).score, -500);
  assert.equal(R.judgeChoco(80).score, -250);
  assert.equal(R.judgeChoco(60.1).score, -1);
});

test('막대 점수는 굽기 + 초콜릿이고 최대 2000, 둘 다 완벽이면 완벽 막대', () => {
  const best = R.scoreStick(6, 50);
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
  const s = R.summarize([trayStick(6, 50), trayStick(6, 30), trayStick(10, 100)], 4);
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

test('경계 개수: 쟁반 19/20, 먹은 개수 10/11, 완벽 쟁반 9/10', () => {
  assert.equal(R.endingsMet(stats({ trayCount: 19 })).includes('hidden2'), false);
  assert.equal(R.endingsMet(stats({ trayCount: 20 })).includes('hidden2'), true);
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
  assert.equal(R.selectEnding(all, []), 'hidden2');
  // 10개 완벽: perfect > success
  assert.equal(R.selectEnding(stats({ trayCount: 10, perfectCount: 10, totalScore: 20000 }), []), 'perfect');
  // 쟁반 0, 11개 먹음: hidden1 > fail
  assert.equal(R.selectEnding(stats({ eatenCount: 11 }), []), 'hidden1');
  assert.equal(R.selectEnding(stats({ totalScore: 12000 }), []), 'success');
  assert.equal(R.selectEnding(stats({ totalScore: 100 }), []), 'fail');
});

test('이미 본 엔딩은 건너뛰고, 남은 것이 없으면 null', () => {
  const all = stats({ trayCount: 20, perfectCount: 20, totalScore: 40000 });
  assert.equal(R.selectEnding(all, ['hidden2']), 'perfect');
  assert.equal(R.selectEnding(all, ['hidden2', 'perfect']), 'success');
  assert.equal(R.selectEnding(all, ['hidden2', 'perfect', 'success']), null);
  assert.equal(R.selectEnding(stats({ totalScore: 0 }), ['fail']), null);
  // fail 을 봤어도 success 조건이면 success
  assert.equal(R.selectEnding(stats({ totalScore: 13000 }), ['fail']), 'success');
});

test('망친 막대를 카구야에게 먹여도 perfect 는 유지된다', () => {
  const tray = [];
  for (let i = 0; i < 10; i++) tray.push(trayStick(6, 50));
  // 탄 막대 여러 개를 먹였다 — 먹은 막대는 쟁반에 없으므로 판정에 들어가지 않는다.
  const s = R.summarize(tray, 5);
  assert.equal(s.perfectCount, 10);
  assert.equal(R.selectEnding(s, []), 'perfect');
});

test('canDrop: 단계별로 놓을 수 있는 곳', () => {
  assert.equal(R.canDrop('dough', 'oven'), true);
  assert.equal(R.canDrop('dough', 'kaguya'), false);
  assert.equal(R.canDrop('dough', 'choco'), false);
  assert.equal(R.canDrop('dough', 'tray'), false);
  assert.equal(R.canDrop('baked', 'choco'), true);
  assert.equal(R.canDrop('baked', 'kaguya'), true);
  assert.equal(R.canDrop('baked', 'tray'), false);
  assert.equal(R.canDrop('baked', 'oven'), false);
  assert.equal(R.canDrop('dipped', 'choco'), false);
  assert.equal(R.canDrop('dipped', 'tray'), true);
  assert.equal(R.canDrop('dipped', 'kaguya'), true);
});

test('dipDepth: 수면 아래로 들어간 비율(0~100)', () => {
  assert.equal(R.dipDepth(100, 84, 124), 0);
  assert.equal(R.dipDepth(124, 84, 124), 0);
  assert.equal(R.dipDepth(166, 84, 124), 50);
  assert.equal(R.dipDepth(208, 84, 124), 100);
  assert.equal(R.dipDepth(400, 84, 124), 100);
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
