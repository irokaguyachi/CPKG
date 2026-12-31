// 작품 평점·리뷰(worker/reviewApi.js, adminReviews.js, accountDelete.js) 검증.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { root, load, hash, request, clock } = require('./helpers/workerHarness.cjs');
const { ALL_SCHEMAS, withClock, code } = require('./helpers/profileSetup.cjs');
const { setupDisplayAdmin } = require('./helpers/adminSetup.cjs');

const DATA = {
  Novel: [{ name: '단편', posts: [{ id: 10 }] }, { name: '명예관에도 있는 글', posts: [{ id: 11 }] }],
  HOF: [{ name: '명예관에도 있는 글', posts: [{ id: 11 }] }, { name: '연재 2화', posts: [{ id: 21 }] }],
  Series: [{ name: '연재', posts: [{ id: 20 }, { id: 21 }, { id: 22 }] }],
  Translation: [{ name: '번역', posts: [{ id: 30 }] }]
};

async function setup(schemas = [...ALL_SCHEMAS, 'review_schema.sql']) {
  const t = await setupDisplayAdmin(schemas);
  const assets = t.env.ASSETS.fetch;
  t.env.ASSETS = { fetch: async req => {
    const name = new URL(req.url).pathname.match(/pageData\/(\w+)\.json$/);
    return name && DATA[name[1]] ? Response.json(DATA[name[1]]) : assets(req);
  } };
  const reviews = (await load('worker/reviewApi.js')).default;
  const call = async (method, url, body, headers) => {
    const waits = [];
    const res = await reviews.fetch(request(method, '/api/reviews/' + url, body, headers), t.env, { waitUntil: p => waits.push(p) });
    await Promise.all(waits);
    return { status: res.status, body: JSON.parse(await res.text()) };
  };
  const save = (n, id, rating, body, more) => call('POST', 'save', { personalCode: code(n), id, rating, body, ...more });
  const get = (id, n, more) => call('POST', 'get', { id, ...(n ? { personalCode: code(n) } : {}), ...more });
  const snapshot = async () => (await call('GET', 'snapshot')).body;
  // 로그인할 수 있는 계정. nickname 을 주면 프로필도 만든다.
  const user = async (n, nickname) => { await t.account(code(n)); if (nickname) return t.makeProfile(code(n), nickname); };
  return Object.assign(t, { call, save, get, snapshot, user });
}

test('a logged-in reader can leave stars alone, and only the number is public', async () => {
  const { save, get, user } = await setup();
  await user(1);
  const saved = await save(1, 10, 4);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.counts, [0, 0, 0, 1, 0]);
  assert.equal(saved.body.texts, 0);
  assert.equal(saved.body.mine.rating, 4);
  const others = (await get(10)).body;
  assert.deepEqual(others.counts, [0, 0, 0, 1, 0]);
  assert.deepEqual([others.items, others.mine], [[], null]);
});

test('writing text needs a profile, and shows its nickname without the account', async () => {
  const { save, get, user, makeProfile } = await setup();
  await user(1);
  const refused = await save(1, 10, 5, '재미있어요');
  assert.deepEqual([refused.status, refused.body.error], [403, 'profile required']);
  const profileId = await makeProfile(code(1), '카구야');
  assert.equal((await save(1, 10, 5, ' 재미있어요\r\n\n\n\n최고 ', { spoiler: true })).status, 200);
  const { items } = (await get(10)).body;
  assert.equal(items.length, 1);
  assert.deepEqual({ ...items[0], id: 0, at: 0 }, {
    id: 0, rating: 5, body: '재미있어요\n\n최고', spoiler: true, at: 0, edited: false,
    profile: { id: profileId, nickname: '카구야', icon: 'fushi-nyam', color: 'rose' }
  });
  assert.ok(!JSON.stringify(items).includes(hash('profile:' + code(1))));
});

test('one review per person and work: saving again changes it', withClock(async () => {
  const { env, save, user, tick } = await setup();
  await user(1, '달');
  const first = (await save(1, 10, 2, '처음')).body.mine;
  tick();
  const second = (await save(1, 10, 5, '다시')).body;
  assert.deepEqual(second.counts, [0, 0, 0, 0, 1]);
  assert.deepEqual(second.mine, { ...first, rating: 5, body: '다시', edited: true });
  assert.equal(env.TAGS_DB.rows('SELECT * FROM reviews').length, 1);
}));

test('a series is rated as one work from any chapter, also through the hall of fame', async () => {
  const { save, get, user, snapshot } = await setup();
  for (const [n, id] of [[1, 20], [2, 21], [3, 22]]) { await user(n); assert.equal((await save(n, id, 5)).status, 200); }
  for (const id of [20, 21, 22]) {
    const { work, counts } = (await get(id)).body;
    assert.deepEqual([work, counts], [{ id: 20, series: '연재' }, [0, 0, 0, 0, 3]]);
  }
  assert.deepEqual(await snapshot(), { works: { 20: [3, 15, 0] }, aliases: { 21: 20 } });
});

test('translations and unknown posts cannot be rated', async () => {
  const { save, user, env } = await setup();
  await user(1);
  for (const id of [30, 999]) assert.equal((await save(1, id, 5)).status, 404, String(id));
  assert.equal(env.TAGS_DB.rows('SELECT * FROM reviews').length, 0);
});

test('the snapshot counts people, points and texts per work', async () => {
  const { save, user, snapshot } = await setup();
  assert.deepEqual(await snapshot(), { works: {}, aliases: {} });
  await user(1, '달'); await user(2);
  await save(1, 11, 5, '좋아요'); await save(2, 11, 2); await save(2, 10, 1);
  assert.deepEqual((await snapshot()).works, { 10: [1, 1, 0], 11: [2, 7, 1] });
});

test('bad input is refused before anything is stored', async () => {
  const { save, call, user, env } = await setup();
  await user(1, '달');
  for (const rating of [0, 6, 4.5, '5', null, undefined]) assert.equal((await save(1, 10, rating)).status, 400, String(rating));
  assert.equal((await save(1, 10, 5, '가'.repeat(501))).body.error, 'review too long');
  assert.equal((await save(1, 10, 5, '가'.repeat(500))).status, 200);
  assert.equal((await save(1, 'x', 5)).status, 400);
  assert.equal((await save(9, 10, 5)).status, 401); // 없는 계정
  assert.equal((await call('POST', 'save', { id: 10, rating: 5 })).status, 400);
  assert.equal((await save(1, 10, 5, '훔치기', {})).status, 200);
  assert.equal((await call('POST', 'save', { id: 10, rating: 1, personalCode: code(1) }, { Origin: 'https://evil.test' })).status, 403);
  env.RL_TAG_WRITE = { limit: async () => ({ success: false }) };
  assert.equal((await save(1, 10, 1)).status, 429);
  assert.equal(env.TAGS_DB.rows('SELECT rating FROM reviews')[0].rating, 5);
});

test('code stays text, and invisible or reversing characters are removed', async () => {
  const { save, user } = await setup();
  await user(1, '달');
  const { body } = (await save(1, 10, 5, "<script>alert(1)</script>'; DROP TABLE reviews;--\u202e\u200b\u0000 끝")).body.mine;
  assert.equal(body, "<script>alert(1)</script>'; DROP TABLE reviews;-- 끝");
  assert.equal((await save(1, 10, 5, '👨‍👩‍👧 e' + '\u0301'.repeat(30))).body.mine.body, '👨‍👩‍👧 ' + ('e' + '\u0301'.repeat(30)).normalize('NFC').slice(0, 3));
});

test('swearing and the admin word list are refused, plot talk is not', async () => {
  const { save, user, env } = await setup();
  await user(1, '달');
  env.TAGS_DB.db.exec("INSERT INTO banned_nicknames VALUES ('광고문의', 0)");
  const swear = await save(1, 10, 5, '진짜 시1발 뭐임');
  assert.deepEqual([swear.status, swear.body.error, swear.body.word], [400, 'banned word', '시1발']);
  assert.equal((await save(1, 10, 5, '광고문의 주세요')).body.error, 'banned word');
  for (const text of ['주인공이 자살해서 너무 슬펐어요', '야치요가 죽여버린 장면이 충격', '이런 글은 처음 써보지만 최고', '이로하가 목매달아 죽는 결말',
    '새끼손가락 거는 장면이 좋다', '다시 발매해 주세요', '3년 동안 이년 동안 기다린 보람', '시발점이 된 사건', '갈수록 몰입돼서 밤새 읽음 ㅋㅋㅋㅋ ㅠㅠ']) {
    const res = await save(1, 10, 5, text);
    assert.equal(res.status, 200, text + ' → ' + res.body.word);
  }
});

test('others are listed newest first, ten at a time, without my own', async () => {
  const { save, get, user } = await setup();
  for (let n = 1; n <= 13; n++) { await user(n, '독자' + n); await save(n, 10, 3, '리뷰 ' + n); }
  const first = (await get(10, 13)).body;
  assert.equal(first.mine.body, '리뷰 13');
  assert.deepEqual(first.items.map(i => i.body), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map(n => '리뷰 ' + n));
  const rest = (await get(10, 13, { before: first.nextBefore })).body;
  assert.deepEqual([rest.items.map(i => i.body), rest.nextBefore], [['리뷰 2', '리뷰 1'], null]);
});

test('deleting removes it from the score', async () => {
  const { save, call, user, snapshot, env } = await setup();
  await user(1, '달');
  await save(1, 10, 5, '좋아요');
  const gone = await call('POST', 'delete', { id: 10, personalCode: code(1) });
  assert.deepEqual([gone.body.counts, gone.body.mine], [[0, 0, 0, 0, 0], null]);
  assert.deepEqual((await snapshot()).works, {});
  assert.equal(env.TAGS_DB.rows('SELECT * FROM reviews').length, 0);
});

test('an admin hides a review for good, and can bring it back', async () => {
  const { save, get, call, user, api, snapshot, env } = await setup();
  await user(1, '달'); await user(2, '별');
  await save(1, 10, 1, '나쁜 글'); await save(2, 10, 5);
  const listed = (await api('GET', 'reviews')).body.items;
  assert.deepEqual(listed.map(i => [i.workId, i.nickname, i.body]), [[10, '달', '나쁜 글']]);
  const { id } = listed[0];
  assert.equal((await api('POST', 'reviews/hide', { id })).status, 200);
  const seen = (await get(10)).body;
  assert.deepEqual([seen.items, seen.counts], [[], [0, 0, 0, 0, 1]]);
  assert.equal((await get(10, 1)).body.mine.hidden, true);
  // 고치거나 지우고 다시 써도 숨긴 채로 남는다
  await save(1, 10, 1, '고친 글');
  assert.equal((await call('POST', 'delete', { id: 10, personalCode: code(1) })).body.mine, null);
  assert.equal((await save(1, 10, 1, '또 쓴 글')).body.mine.hidden, true);
  assert.deepEqual((await get(10)).body.items, []);
  assert.deepEqual((await snapshot()).works, { 10: [1, 5, 0] });
  assert.equal((await api('GET', 'reviews?hidden=1')).body.items.length, 1);
  await api('POST', 'reviews/unhide', { id });
  assert.deepEqual((await get(10)).body.items.map(i => i.body), ['또 쓴 글']);
  assert.equal((await api('POST', 'reviews/hide', { id: 999 })).status, 404);
  assert.deepEqual(env.TAGS_DB.rows("SELECT action FROM admin_actions WHERE action LIKE 'review.%' ORDER BY id").map(r => r.action), ['review.hide', 'review.unhide']);
});

test('deleting only the profile leaves the review without a name', withClock(async () => {
  const { save, get, send, user, makeProfile, tick } = await setup();
  await user(1, '달');
  await save(1, 10, 5, '좋아요');
  tick();
  await send('POST', '/profile/delete', { personalCode: code(1) });
  assert.equal((await get(10)).body.items[0].profile, null);
  await makeProfile(code(1), '새이름');
  assert.equal((await get(10)).body.items[0].profile, null);
}));

test('deleting the account deletes its reviews, by the user or by an admin', async () => {
  const { save, send, user, api, env } = await setup();
  await user(1, '달'); const id = await user(2, '별'); await user(3, '해');
  for (const n of [1, 2, 3]) await save(n, 10, 5, '리뷰');
  assert.equal((await send('POST', '/user/delete', { personalCode: code(1) })).status, 200);
  assert.equal((await api('POST', 'profiles/delete-account', { id })).status, 200);
  assert.deepEqual(env.TAGS_DB.rows('SELECT author_hash FROM reviews').map(r => r.author_hash), [hash('profile:' + code(3))]);
  assert.equal((await save(2, 10, 5)).status, 410);
});

test('without the table only reviews are unavailable', async () => {
  const { save, get, call, send, user } = await setup(ALL_SCHEMAS);
  await user(1, '달');
  assert.equal((await get(10)).status, 503);
  assert.equal((await save(1, 10, 5)).status, 503);
  assert.equal((await call('GET', 'snapshot')).status, 200);
  assert.equal((await send('POST', '/user/delete', { personalCode: code(1) })).status, 200);
});

test('the text limit matches between the page and the server', () => {
  const read = file => fs.readFileSync(path.join(root, file), 'utf8').match(/TEXT_MAX = (\d+)/)[1];
  assert.equal(read('worker/reviewApi.js'), read('src/js/components/reviews.js'));
});

test('every page that shows ratings loads the script before its users, and the styles', () => {
  for (const page of ['novelPage', 'seriesPage', 'HOFPage', 'readPage']) {
    const html = fs.readFileSync(path.join(root, 'src/page', page + '.html'), 'utf8');
    const at = name => html.indexOf('/js/' + name + '.js"');
    assert.ok(html.includes('css/components/reviews.css'), page);
    assert.ok(at('components/reviews') > at('components/profileCard'), page);
    assert.ok(at('components/reviews') < at('components/postDetailSeries') && at('components/reviews') < at('pages/' + page), page);
  }
});

test('sorting puts trusted scores first and unrated works last, in their old order', async () => {
  const works = { 1: [1, 5, 0], 2: [20, 96, 3], 3: [4, 8, 4] };
  const window = {
    I18n: { t: s => s }, document: { querySelectorAll: () => [] },
    fetch: async () => ({ ok: true, json: async () => ({ works, aliases: { 40: 2 } }) })
  };
  new Function('window', 'document', 'fetch', fs.readFileSync(path.join(root, 'src/js/components/reviews.js'), 'utf8'))(window, window.document, window.fetch);
  await window.Reviews.load();
  const order = mode => window.Reviews.sort([9, 3, 1, 8, 40], mode, id => id);
  assert.deepEqual(order('score'), [40, 1, 3, 9, 8]);
  assert.deepEqual(order('count'), [40, 3, 1, 9, 8]);
  assert.deepEqual(order('texts'), [3, 40, 1, 9, 8]);
  assert.deepEqual(order(''), [9, 3, 1, 8, 40]);
});
