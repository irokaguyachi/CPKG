const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const root = path.resolve(__dirname, '..');

// 서버 시계. 테스트가 clock.now 를 옮겨서 "그만큼 플레이한 것"처럼 만든다.
const clock = { now: Date.parse('2026-11-11T12:00:00+09:00') };
class FakeDate extends Date {
  constructor(...args) { super(...(args.length ? args : [clock.now])); }
  static now() { return clock.now; }
}

async function load(file) {
  const context = vm.createContext({
    crypto: webcrypto, Request, Response, Headers, URL, TextEncoder, TextDecoder, ReadableStream, console,
    Date: FakeDate, btoa, atob
  });
  const modules = new Map();
  async function moduleFor(filename) {
    filename = path.resolve(filename);
    if (modules.has(filename)) return modules.get(filename);
    const module = new vm.SourceTextModule(fs.readFileSync(filename, 'utf8'), { context, identifier: filename });
    modules.set(filename, module);
    await module.link((specifier, parent) => moduleFor(path.resolve(path.dirname(parent.identifier), specifier)));
    return module;
  }
  const module = await moduleFor(path.join(root, file));
  await module.evaluate();
  return module.namespace;
}

// 실제 SQLite 위에 D1 API 중 쓰는 부분(prepare/bind/first/run/all/batch)만 흉내 낸다.
class D1 {
  constructor(schemas) {
    this.db = new DatabaseSync(':memory:');
    for (const schema of schemas) this.db.exec(fs.readFileSync(path.join(root, schema), 'utf8'));
  }
  prepare(sql) { return new Statement(this.db, sql, []); }
  async batch(statements) {
    this.db.exec('BEGIN');
    try {
      const results = statements.map(s => s.exec());
      this.db.exec('COMMIT');
      return results;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
}
class Statement {
  constructor(db, sql, args) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Statement(this.db, this.sql, args); }
  exec() {
    const stmt = this.db.prepare(this.sql);
    if (/^\s*SELECT/i.test(this.sql)) return { results: stmt.all(...this.args).map(r => ({ ...r })), meta: {} };
    return { results: [], meta: { changes: Number(stmt.run(...this.args).changes) } };
  }
  async first() { return this.exec().results[0] || null; }
  async run() { return this.exec(); }
  async all() { return this.exec(); }
}

const allow = { limit: async () => ({ success: true }) };
const post = (url, body) => new Request('https://example.test' + url, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' },
  body: JSON.stringify(body)
});
const player = n => 'player_example_' + String(n).padStart(4, '0');
const NORMAL_MS = 120000; // 일반 모드 제한 시간. kaguyasPeperoRules.js 의 GAME_SECONDS
const READY_MS = 1200;    // 시작 요청 뒤 "준비…" 시간

async function setup(schemas = ['worker/game_schema.sql', 'worker/pepero_schema.sql']) {
  const backend = (await load('worker/favoritesShareWorker.js')).default;
  const env = { TAGS_DB: new D1(schemas), RL_GAME: allow, RL_GAME_SUBMIT: allow, GAME_TOKEN_SECRET: 'test-secret' };
  const call = async (url, body) => {
    const res = await backend.fetch(post(url, body), env);
    return { status: res.status, body: await res.json() };
  };
  // 시작 → (elapsedMs 가 흐름) → 종료
  const finish = async (playerId, mode, score, { playedMs = NORMAL_MS, elapsedMs = playedMs + READY_MS } = {}) => {
    const start = await call('/pepero/start', { playerId, mode });
    assert.equal(start.status, 201, JSON.stringify(start.body));
    clock.now += elapsedMs;
    return call('/pepero/end', { playerId, runToken: start.body.runToken, score, playedMs });
  };
  const play = async (playerId, mode, score, nickname, opts) => {
    const end = await finish(playerId, mode, score, opts);
    assert.equal(end.status, 200, JSON.stringify(end.body));
    return call('/pepero/submit', { playerId, resultToken: end.body.resultToken, nickname });
  };
  return { env, call, finish, play };
}

test('normal and endless records are ranked on separate boards', async () => {
  const { play, call } = await setup();
  assert.equal((await play(player(1), 'normal', 12000, '카구야')).status, 200);
  assert.equal((await play(player(2), 'normal', 15000, '야치요')).status, 200);
  const res = await play(player(1), 'endless', 7, '카구야', { playedMs: 120000 });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.normal.map(r => [r.rank, r.nickname, r.score]), [[1, '야치요', 15000], [2, '카구야', 12000]]);
  assert.deepEqual(res.body.endless.map(r => [r.rank, r.nickname, r.score]), [[1, '카구야', 7]]);
  assert.deepEqual(res.body.me, { normal: { rank: 2, score: 12000 }, endless: { rank: 1, score: 7 } });

  const anonymous = await call('/pepero/ranking', {});
  assert.equal(anonymous.status, 200);
  assert.equal(anonymous.body.me, null);
  assert.equal(anonymous.body.normal.length, 2);
  const other = await call('/pepero/ranking', { playerId: player(2) });
  assert.deepEqual(other.body.me, { normal: { rank: 1, score: 15000 }, endless: null });
});

test('only the top ten are listed but my rank is still reported', async () => {
  const { env, call } = await setup();
  const insert = env.TAGS_DB.db.prepare("INSERT INTO pepero_scores VALUES ('normal', ?, ?, ?, 1)");
  const hash = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('spacegame:' + player(99)))).toString('hex');
  for (let i = 0; i < 12; i++) insert.run('hash' + i, '이름' + i, 5000 + i);
  insert.run(hash, '꼴찌', 1);
  const res = await call('/pepero/ranking', { playerId: player(99) });
  assert.equal(res.body.normal.length, 10);
  assert.deepEqual(res.body.me.normal, { rank: 13, score: 1 });
});

test('start and end write nothing to D1', async () => {
  const { env, finish } = await setup();
  assert.equal((await finish(player(1), 'normal', 1000)).status, 200);
  const count = table => env.TAGS_DB.db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n;
  assert.equal(count('game_runs'), 0);
  assert.equal(count('pepero_scores'), 0);
});

test('only the best record is kept and the earlier one wins a tie', async () => {
  const { play } = await setup();
  await play(player(1), 'normal', 9000, '처음 이름');
  await play(player(2), 'normal', 9000, '나중 사람');
  const lower = await play(player(1), 'normal', 3000, '새 이름');
  assert.deepEqual(lower.body.normal.map(r => [r.rank, r.nickname, r.score]), [[1, '새 이름', 9000], [2, '나중 사람', 9000]]);
  const higher = await play(player(2), 'normal', 9001, '나중 사람');
  assert.deepEqual(higher.body.normal.map(r => [r.nickname, r.score]), [['나중 사람', 9001], ['새 이름', 9000]]);
});

test('a new nickname replaces the old one in both modes', async () => {
  const { play } = await setup();
  await play(player(1), 'normal', 9000, '처음 이름');
  const res = await play(player(1), 'endless', 3, '새 이름', { playedMs: 60000 });
  assert.equal(res.body.normal[0].nickname, '새 이름');
  assert.equal(res.body.endless[0].nickname, '새 이름');
});

test('a normal run must take the whole time limit', async () => {
  const { finish } = await setup();
  // 제한 시간보다 한참 빨리 끝났다
  assert.equal((await finish(player(1), 'normal', 9000, { elapsedMs: 60000 })).body.error, 'invalid run');
  // 클라이언트가 플레이 시간을 줄여 말해도 일반 모드는 제한 시간으로 잰다
  assert.equal((await finish(player(1), 'normal', 9000, { playedMs: 1000, elapsedMs: 60000 })).body.error, 'invalid run');
  // 네트워크 지연 몫으로 3초는 봐준다
  assert.equal((await finish(player(1), 'normal', 9000, { elapsedMs: NORMAL_MS - 3000 })).status, 200);
  assert.equal((await finish(player(1), 'normal', 9000, { elapsedMs: NORMAL_MS - 3001 })).body.error, 'invalid run');
});

test('paused runs can still be ranked, but not after 24 hours', async () => {
  const { finish } = await setup();
  // 일시정지로 실제 경과 시간이 플레이 시간보다 훨씬 길어도 등록할 수 있다
  assert.equal((await finish(player(1), 'endless', 1, { playedMs: 30000, elapsedMs: 600000 })).status, 200);
  assert.equal((await finish(player(1), 'normal', 1000, { elapsedMs: NORMAL_MS * 10 })).status, 200);
  // 일시정지를 몇 시간 해도 24시간 안에 끝내면 등록할 수 있다
  assert.equal((await finish(player(1), 'endless', 1, { playedMs: 60000, elapsedMs: 24 * 3600000 })).status, 200);
  // 24시간 지난 판은 끝낼 수 없다
  assert.equal((await finish(player(1), 'endless', 1, { playedMs: 60000, elapsedMs: 24 * 3600000 + 1 })).body.error, 'invalid run');
});

test('records impossible in the played time are rejected', async () => {
  const { finish } = await setup();
  // 오븐 3칸이 5초마다 비므로 120초에는 72개까지, 막대 하나는 2000점까지다
  assert.equal((await finish(player(1), 'normal', 144000)).status, 200);
  assert.equal((await finish(player(1), 'normal', 144001)).body.error, 'invalid run');
  // 무한 모드는 완벽한 막대만 세므로 60초에 36개까지다
  assert.equal((await finish(player(1), 'endless', 36, { playedMs: 60000 })).status, 200);
  assert.equal((await finish(player(1), 'endless', 37, { playedMs: 60000 })).body.error, 'invalid run');
});

test('a result is submitted once even if the run is ended twice', async () => {
  const { call } = await setup();
  const playerId = player(1);
  const start = await call('/pepero/start', { playerId, mode: 'endless' });
  clock.now += 12000;
  const a = await call('/pepero/end', { playerId, runToken: start.body.runToken, score: 2, playedMs: 10000 });
  const b = await call('/pepero/end', { playerId, runToken: start.body.runToken, score: 1, playedMs: 10000 });
  assert.equal((await call('/pepero/submit', { playerId, resultToken: a.body.resultToken, nickname: 'a' })).status, 200);
  assert.equal((await call('/pepero/submit', { playerId, resultToken: a.body.resultToken, nickname: 'a' })).body.error, 'invalid run');
  assert.equal((await call('/pepero/submit', { playerId, resultToken: b.body.resultToken, nickname: 'a' })).body.error, 'invalid run');
});

test('tokens only work for their own player, step and game', async () => {
  const { call } = await setup();
  const start = await call('/pepero/start', { playerId: player(1), mode: 'endless' });
  clock.now += 12000;
  let res = await call('/pepero/end', { playerId: player(2), runToken: start.body.runToken, score: 1, playedMs: 10000 });
  assert.equal(res.body.error, 'invalid run');
  // run 토큰을 result 토큰처럼 쓸 수 없다
  res = await call('/pepero/submit', { playerId: player(1), resultToken: start.body.runToken, nickname: 'a' });
  assert.equal(res.body.error, 'invalid run');
  // 우주 미니게임 토큰은 빼빼로 기록으로 쓸 수 없다
  const space = await call('/game/start', { playerId: player(1) });
  clock.now += 12000;
  res = await call('/pepero/end', { playerId: player(1), runToken: space.body.runToken, score: 1, playedMs: 10000 });
  assert.equal(res.body.error, 'invalid run');
  const [body, sig] = start.body.runToken.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), m: 'normal' })).toString('base64url');
  res = await call('/pepero/end', { playerId: player(1), runToken: forged + '.' + sig, score: 1, playedMs: 10000 });
  assert.equal(res.body.error, 'invalid run');
});

test('malformed requests are rejected', async () => {
  const { call, finish } = await setup();
  assert.equal((await call('/pepero/start', { playerId: 'short', mode: 'normal' })).status, 400);
  assert.equal((await call('/pepero/start', { playerId: player(1), mode: 'hard' })).status, 400);
  assert.equal((await call('/pepero/start', { playerId: player(1) })).status, 400);
  for (const score of [0, -1, 1.5, '100']) {
    assert.equal((await finish(player(1), 'normal', score)).status, 400, String(score));
  }
  assert.equal((await finish(player(1), 'endless', 1, { playedMs: 0, elapsedMs: 5000 })).status, 400);
  assert.equal((await call('/pepero/ranking', { playerId: 'short' })).status, 400);
});

test('nicknames are cleaned and unique across both modes', async () => {
  const { play } = await setup();
  assert.equal((await play(player(1), 'normal', 1000, '  카​구   야 ')).body.normal[0].nickname, '카구 야');
  const taken = await play(player(2), 'endless', 1, '카구 야', { playedMs: 10000 });
  assert.equal(taken.status, 409);
  assert.equal(taken.body.error, 'nickname taken');
  assert.equal((await play(player(3), 'normal', 2000, 'ABCDEFGHIJKLM')).body.error, 'invalid nickname');
  assert.equal((await play(player(3), 'normal', 2000, '​ ')).body.error, 'invalid nickname');
});

test('a taken nickname does not use up the run', async () => {
  const { call, finish, play } = await setup();
  await play(player(1), 'normal', 1000, '카구야');
  const end = await finish(player(2), 'normal', 2000);
  const send = nickname => call('/pepero/submit', { playerId: player(2), resultToken: end.body.resultToken, nickname });
  assert.equal((await send('카구야')).status, 409);
  assert.equal((await send('야치요')).status, 200);
});

test('players banned from the space game ranking cannot submit', async () => {
  const { env, play } = await setup();
  env.TAGS_DB.db.exec('CREATE TABLE game_bans (player_hash TEXT PRIMARY KEY)');
  const hash = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('spacegame:' + player(1)))).toString('hex');
  env.TAGS_DB.db.prepare('INSERT INTO game_bans VALUES (?)').run(hash);
  assert.equal((await play(player(1), 'normal', 1000, '카구야')).body.error, 'invalid nickname');
  assert.equal(env.TAGS_DB.db.prepare('SELECT COUNT(*) AS n FROM pepero_scores').get().n, 0);
});

test('the API closes cleanly without a secret or before the schema is applied', async () => {
  const closed = await setup();
  delete closed.env.GAME_TOKEN_SECRET;
  assert.equal((await closed.call('/pepero/start', { playerId: player(1), mode: 'normal' })).status, 503);
  const noSchema = await setup(['worker/game_schema.sql']);
  assert.equal((await noSchema.call('/pepero/ranking', {})).status, 503);
  const end = await noSchema.finish(player(1), 'normal', 1000);
  assert.equal(end.status, 200);
  const res = await noSchema.call('/pepero/submit', { playerId: player(1), resultToken: end.body.resultToken, nickname: 'a' });
  assert.equal(res.status, 503);
  // 스키마를 적용하면 같은 판을 그대로 등록할 수 있어야 한다
  noSchema.env.TAGS_DB.db.exec(fs.readFileSync(path.join(root, 'worker/pepero_schema.sql'), 'utf8'));
  const retry = await noSchema.call('/pepero/submit', { playerId: player(1), resultToken: end.body.resultToken, nickname: 'a' });
  assert.equal(retry.status, 200);
});

test('the site worker routes every ranking path to the API', () => {
  const source = fs.readFileSync(path.join(root, 'src/_worker.js'), 'utf8');
  const exact = source.match(/API_EXACT_PATHS = \[([^\]]*)\]/)[1];
  for (const name of ['/pepero/ranking', '/pepero/start', '/pepero/end', '/pepero/submit']) {
    assert.ok(exact.includes("'" + name + "'"), name);
  }
});

test('the server time limit matches the game rules', () => {
  const rules = fs.readFileSync(path.join(root, 'src/js/pages/kaguyasPeperoRules.js'), 'utf8');
  assert.equal(Number(rules.match(/GAME_SECONDS = (\d+)/)[1]) * 1000, NORMAL_MS);
});

// ---- 화면 코드(kaguyasPeperoRanking.js)를 실제 서버 코드에 물려서 돌린다 ----
function fakeElement(id) {
  const el = {
    id, hidden: false, disabled: false, value: '', textContent: '', className: '', children: [], listeners: {},
    classList: {
      names: new Set(),
      add(n) { this.names.add(n); },
      contains(n) { return this.names.has(n); },
      toggle(n, on) { if (on) this.names.add(n); else this.names.delete(n); }
    },
    addEventListener(type, fn) { (el.listeners[type] = el.listeners[type] || []).push(fn); },
    fire(type) { (el.listeners[type] || []).forEach(fn => fn({ preventDefault() {} })); },
    appendChild(child) { el.children.push(child); return child; },
    setAttribute() {},
    get text() { return el.children.length ? el.children.map(c => c.text).join(' ') : el.textContent; }
  };
  return new Proxy(el, {
    set(target, key, value) {
      if (key === 'textContent' && value === '') target.children.length = 0;
      target[key] = value;
      return true;
    }
  });
}

async function setupClient() {
  const server = await setup();
  const backend = (await load('worker/favoritesShareWorker.js')).default;
  let pending = 0;
  const elements = {};
  const store = new Map();
  const state = { offline: false };
  const window = {
    localStorage: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, value)
    }
  };
  const context = vm.createContext({
    window,
    crypto: webcrypto,
    document: {
      getElementById: id => (elements[id] = elements[id] || fakeElement(id)),
      createElement: tag => fakeElement(tag)
    },
    fetch: async (url, init) => {
      if (state.offline) throw new Error('offline');
      pending++;
      return backend.fetch(new Request('https://example.test' + url, {
        ...init, headers: { ...init.headers, 'CF-Connecting-IP': '192.0.2.1' }
      }), server.env).finally(() => { pending--; });
    }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'src/js/pages/kaguyasPeperoRanking.js'), 'utf8'), context);
  // 서버 응답이 모두 끝난 뒤에도 화면이 그 결과를 처리할 틈을 준다.
  const settle = async () => {
    for (let quiet = 0; quiet < 30; quiet = pending ? 0 : quiet + 1) await new Promise(r => setImmediate(r));
  };
  const ranking = window.KaguyasPeperoRanking;
  const playRun = async (mode, score, playedMs = NORMAL_MS) => {
    ranking.startRun(mode);
    await settle();
    clock.now += playedMs + READY_MS;
    ranking.endRun(mode, score, playedMs);
    await settle();
  };
  const register = async nickname => {
    elements['rank-name'].value = nickname;
    elements['rank-entry'].fire('submit');
    await settle();
  };
  return { ...server, ranking, elements, store, state, settle, playRun, register };
}

test('the result screen registers a run and reports the rank', async () => {
  const { elements, store, playRun, register } = await setupClient();
  await playRun('normal', 12000);
  assert.equal(elements['rank-entry'].hidden, false);
  await register('  카구야  ');
  assert.equal(elements['rank-entry'].hidden, true);
  assert.equal(elements['rank-msg'].hidden, false);
  assert.match(elements['rank-msg'].textContent, /일반 모드 1위/);
  assert.match(elements['rank-msg'].textContent, /12,000점/);
  assert.equal(store.get('chokaguya_space_nickname'), '카구야');
});

test('the saved nickname is filled in for the next run', async () => {
  const { elements, playRun, register } = await setupClient();
  await playRun('normal', 1000);
  await register('카구야');
  elements['rank-name'].value = '';
  await playRun('endless', 3, 30000);
  assert.equal(elements['rank-name'].value, '카구야');
  assert.equal(elements['rank-entry'].hidden, false);
  assert.equal(elements['rank-msg'].hidden, true);
});

test('a run without a record offers no registration', async () => {
  const { elements, playRun } = await setupClient();
  await playRun('normal', 0);
  assert.equal(elements['rank-entry'].hidden, true);
  assert.equal(elements['rank-msg'].hidden, true);
});

test('a rejected run hides the form and says why', async () => {
  const { ranking, elements, settle } = await setupClient();
  ranking.startRun('endless');
  await settle();
  clock.now += 10000;
  ranking.endRun('endless', 100000, 10000); // 10초에 낼 수 없는 기록
  await settle();
  assert.equal(elements['rank-entry'].hidden, true);
  assert.match(elements['rank-msg'].textContent, /등록할 수 없어요/);
});

test('a server failure at the start of a run is reported at the end', async () => {
  const { ranking, elements, state, settle } = await setupClient();
  state.offline = true;
  ranking.startRun('normal');
  await settle();
  state.offline = false;
  ranking.endRun('normal', 1000, NORMAL_MS);
  await settle();
  assert.equal(elements['rank-entry'].hidden, true);
  assert.match(elements['rank-msg'].textContent, /연결하지 못했어요/);
});

test('a taken nickname can be corrected on the same run', async () => {
  const { elements, playRun, register, call } = await setupClient();
  const other = await call('/pepero/start', { playerId: player(9), mode: 'normal' });
  clock.now += NORMAL_MS;
  const end = await call('/pepero/end', { playerId: player(9), runToken: other.body.runToken, score: 500 });
  await call('/pepero/submit', { playerId: player(9), resultToken: end.body.resultToken, nickname: '야치요' });
  await playRun('normal', 1000);
  await register('야치요');
  assert.equal(elements['rank-entry'].hidden, false);
  assert.match(elements['rank-msg'].textContent, /이미 쓰이고/);
  await register('카구야');
  assert.equal(elements['rank-entry'].hidden, true);
  assert.match(elements['rank-msg'].textContent, /일반 모드 1위/);
});

test('an empty or too long nickname is not sent', async () => {
  const { elements, playRun, register } = await setupClient();
  await playRun('normal', 1000);
  await register('   ');
  assert.match(elements['rank-msg'].textContent, /1~12자/);
  await register('열세글자가넘어가는긴닉네임이다');
  assert.match(elements['rank-msg'].textContent, /1~12자/);
  assert.equal(elements['rank-entry'].hidden, false);
  await register('카구야');
  assert.equal(elements['rank-entry'].hidden, true);
});

test('the board shows each mode with its own unit and my position', async () => {
  const { ranking, elements, playRun, register, settle } = await setupClient();
  await playRun('normal', 12000);
  await register('카구야');
  await playRun('endless', 7, 60000);
  await register('카구야');
  ranking.openBoard();
  assert.match(elements['rank-status'].textContent, /불러오는 중/);
  await settle();
  assert.equal(elements['rank-status'].hidden, true);
  assert.match(elements['rank-list'].text, /카구야/);
  assert.match(elements['rank-list'].text, /12,000점/);
  assert.equal(elements['rank-list'].children[0].classList.contains('is-me'), true);
  elements['rank-tab-endless'].fire('click');
  assert.match(elements['rank-list'].text, /7개/);
  assert.equal(elements['rank-tab-endless'].classList.contains('is-active'), true);
  assert.equal(elements['rank-tab-normal'].classList.contains('is-active'), false);
});

test('my rank outside the top ten is shown below the board', async () => {
  const { env, ranking, elements, store, settle } = await setupClient();
  const insert = env.TAGS_DB.db.prepare("INSERT INTO pepero_scores VALUES ('normal', ?, ?, ?, 1)");
  store.set('chokaguya_space_player', player(50));
  store.set('chokaguya_space_nickname', '카구야');
  const hash = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode('spacegame:' + player(50)))).toString('hex');
  for (let i = 0; i < 12; i++) insert.run('hash' + i, '이름' + i, 5000 + i);
  insert.run(hash, '카구야', 1);
  ranking.openBoard();
  await settle();
  assert.equal(elements['rank-list'].children.length, 10);
  assert.equal(elements['rank-me'].hidden, false);
  assert.match(elements['rank-me'].textContent, /13\..*카구야.*1점/);
});

test('an empty board and a failed load each say so', async () => {
  const { ranking, elements, state, settle } = await setupClient();
  ranking.openBoard();
  await settle();
  assert.match(elements['rank-status'].textContent, /아직 기록이 없어요/);
  state.offline = true;
  ranking.openBoard();
  await settle();
  assert.equal(elements['rank-status'].hidden, false);
  assert.match(elements['rank-status'].textContent, /불러오지 못했어요/);
});
