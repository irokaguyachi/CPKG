const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { root, load, D1, hash, allow, request } = require('./helpers/workerHarness.cjs');

const ADMIN_CODE = 'admin_personal_code_0001';
const USER_CODE = 'normal_personal_code_002';
const SCHEMAS = ['wish_schema.sql', 'admin_schema.sql', 'profile_schema.sql'];

async function setup(schemas = SCHEMAS) {
  const api = (await load('worker/wishApi.js')).default;
  const env = { TAGS_DB: new D1(schemas), RL_WISH: allow, RL_LIB_LIST: allow, ADMIN_USER_HASHES: hash('user-v2:' + ADMIN_CODE) };
  const send = async (method, url, body, headers) => {
    if (method === 'POST' && url === '') body = { angle: 1, height: 0.5, ...body };
    const res = await api.fetch(request(method, '/api/wishes' + url, body, headers), env);
    return { status: res.status, cookie: (res.headers.get('Set-Cookie') || '').split(';')[0], body: JSON.parse(await res.text()) };
  };
  const rows = sql => env.TAGS_DB.db.prepare(sql).all();
  return { env, send, rows };
}

test('anyone can hang a wish without logging in and everyone sees it', async () => {
  const { send } = await setup();
  const made = await send('POST', '', { nickname: ' 토끼 ', text: '올해는\n매일  쓰기' });
  assert.equal(made.status, 201);
  assert.equal(made.body.item.nickname, '토끼');
  assert.equal(made.body.item.text, '올해는 매일 쓰기');
  const list = await send('GET', '');
  assert.deepEqual(list.body, { items: [made.body.item], nextBefore: null, mine: null, total: 1 });
});

test('text is limited to 70 characters and nickname to 12, counted as people count them', async () => {
  const { send } = await setup();
  assert.equal((await send('POST', '', { nickname: '가'.repeat(12), text: '가'.repeat(70) })).status, 201);
  assert.equal((await send('POST', '', { nickname: '달', text: '🎄'.repeat(70) })).status, 201);
  for (const [nickname, text] of [['달', '가'.repeat(71)], ['달', '   '], ['달', 5], ['', '소원'], ['가'.repeat(13), '소원'], ['유저abcdef', '소원']]) {
    assert.equal((await send('POST', '', { nickname, text })).status, 400, nickname + '/' + text);
  }
});

test('only the admin account can delete, and the deletion is logged', async () => {
  const { send, rows } = await setup();
  const id = (await send('POST', '', { nickname: '달', text: '소원' })).body.item.id;
  for (const personalCode of [undefined, USER_CODE, '', 7]) {
    assert.equal((await send('POST', '/delete', { id, personalCode })).status, 403);
    assert.equal((await send('POST', '/me', { personalCode })).body.admin, false);
  }
  assert.equal(rows('SELECT * FROM wishes').length, 1);
  assert.equal((await send('POST', '/me', { personalCode: ADMIN_CODE })).body.admin, true);
  assert.equal((await send('POST', '/delete', { id, personalCode: ADMIN_CODE })).status, 200);
  assert.equal(rows('SELECT * FROM wishes').length, 0);
  const log = rows('SELECT * FROM admin_actions')[0];
  assert.equal(log.action, 'wish.delete');
  assert.equal(JSON.parse(log.detail).text, '소원');
  assert.equal((await send('POST', '/delete', { id, personalCode: ADMIN_CODE })).status, 404);
});

test('no configured admin means nobody can delete', async () => {
  const { env, send } = await setup();
  const id = (await send('POST', '', { nickname: '달', text: '소원' })).body.item.id;
  delete env.ADMIN_USER_HASHES;
  assert.equal((await send('POST', '/delete', { id, personalCode: ADMIN_CODE })).status, 403);
});

test('a profile nickname can only be used by its owner', async () => {
  const { env, send } = await setup();
  env.TAGS_DB.db.prepare("INSERT INTO profiles VALUES ('p1', ?, '히이다요', '히이다요', 'i', 'c', '', 0, 0, 0)").run(hash('profile:' + USER_CODE));
  assert.equal((await send('POST', '', { nickname: '히이다요', text: '사칭' })).status, 409);
  assert.equal((await send('POST', '', { nickname: '히이다요', text: '사칭', personalCode: ADMIN_CODE })).status, 409);
  assert.equal((await send('POST', '', { nickname: '히이다요', text: '본인', personalCode: USER_CODE })).status, 201);
});

test('banned words, rate limit, and cross-site posts are refused', async () => {
  const { env, send } = await setup();
  env.TAGS_DB.db.exec("INSERT INTO banned_nicknames VALUES ('나쁜말', 0)");
  assert.equal((await send('POST', '', { nickname: '달', text: '이건 나쁜말 이야' })).status, 400);
  assert.equal((await send('POST', '', { nickname: '달', text: '소원' }, { Origin: 'https://evil.test' })).status, 403);
  env.RL_WISH = { limit: async () => ({ success: false }) };
  assert.equal((await send('POST', '', { nickname: '달', text: '소원' })).status, 429);
});

test('older wishes are paged one tree at a time', async () => {
  const { env, send } = await setup();
  for (let i = 1; i <= 130; i++) env.TAGS_DB.db.prepare('INSERT INTO wishes (nickname, text, angle, height, owner_hash, created_at) VALUES (?, ?, 0, 0, ?, ?)').run('달', '소원' + i, 'o' + i, i);
  const first = (await send('GET', '')).body;
  assert.equal(first.items.length, 99);
  assert.equal(first.items[0].id, 130);
  assert.equal(first.total, 130);
  assert.equal(first.nextBefore, 32);
  const second = (await send('GET', '?before=' + first.nextBefore)).body;
  assert.equal(second.items.length, 31);
  assert.equal(second.nextBefore, null);
  assert.equal(second.total, 130);
});

test('a missing table answers 503 instead of crashing', async () => {
  const { send } = await setup([]);
  assert.equal((await send('GET', '')).status, 503);
});

test('server page size matches the number of places on the tree', () => {
  const api = fs.readFileSync(path.join(root, 'worker/wishApi.js'), 'utf8').match(/PAGE_SIZE = (\d+)/)[1];
  const scene = fs.readFileSync(path.join(root, 'src/js/components/wishTreeScene.js'), 'utf8').match(/SLOT_COUNT = (\d+)/)[1];
  assert.equal(api, scene);
});

test('each browser cookie hangs one wish, and can again after the admin deletes it', async () => {
  const { send, rows } = await setup();
  const first = await send('POST', '', { nickname: '달', text: '하나' });
  assert.match(first.cookie, /^cpkg_wish=[0-9a-f]{32}$/);
  const mine = { Cookie: first.cookie };
  const second = await send('POST', '', { nickname: '별', text: '둘' }, mine);
  assert.equal(second.status, 409);
  assert.equal(second.body.error, 'already hung');
  assert.equal(rows('SELECT * FROM wishes').length, 1);
  assert.equal((await send('GET', '', undefined, mine)).body.mine.text, '하나');
  assert.equal((await send('POST', '', { nickname: '별', text: '다른 브라우저' })).status, 201);
  // 쿠키 값과 해시는 누구에게도 내려가지 않는다
  assert.doesNotMatch(JSON.stringify((await send('GET', '')).body), /owner|hash/);
  await send('POST', '/delete', { id: first.body.item.id, personalCode: ADMIN_CODE });
  assert.equal((await send('GET', '', undefined, mine)).body.mine, null);
  assert.equal((await send('POST', '', { nickname: '달', text: '다시' }, mine)).status, 201);
});

test('the chosen place is stored and nonsense places are refused', async () => {
  const { send } = await setup();
  assert.equal((await send('POST', '', { nickname: '달', text: '자리', angle: 2.5, height: 0.25 })).status, 201);
  const item = (await send('GET', '')).body.items[0];
  assert.deepEqual([item.angle, item.height], [2.5, 0.25]);
  for (const place of [{ angle: -1 }, { angle: 7 }, { angle: '1' }, { angle: null }, { height: 1.2 }, { height: -0.1 }]) {
    assert.equal((await send('POST', '', { nickname: '달', text: '자리', ...place })).status, 400, JSON.stringify(place));
  }
});
