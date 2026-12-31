/**
 * 작품 평점·리뷰 API. src/_worker.js 가 /api/reviews/* 를 넘긴다.
 * 설계: docs/superpowers/specs/2026-12-31-work-reviews-design.md
 *
 * - GET  /api/reviews/snapshot  모든 작품의 평점(목록 카드와 정렬용). R2 에 구워 둔 파일 그대로
 * - POST /api/reviews/get       { id, personalCode?, before? } 작품 하나의 점수·내 평가·리뷰 목록
 * - POST /api/reviews/save      { id, personalCode, rating, body, spoiler } 등록과 수정
 * - POST /api/reviews/delete    { id, personalCode } 내 평가 삭제
 *
 * id 는 글 번호다. 시리즈의 한 화면 그 시리즈의 번호(첫 화)로 바꿔서 다룬다(workOf).
 * 별점은 로그인만 하면 남길 수 있고, 글은 프로필이 있어야 쓸 수 있다. 글이 없는 평가는
 * 숫자로만 세고 누가 남겼는지 공개하지 않는다.
 */
import { json, readBody, intParam } from './adminCommon.js';
import { userStoreKey, profileOwnerHash } from './accountKeys.js';
import { checkDeleted } from './accountDelete.js';
import { bannedWordIn } from './nickname.js';
import { profileIdForCodeOrNull } from './profileApi.js';
import { findProfanity } from './profanity.js';

const SNAPSHOT_KEY = 'reviews/snapshot.json';
const PERSONAL_CODE_RE = /^[A-Za-z0-9_-]{16,64}$/;
const PAGE_SIZE = 10;
const TEXT_MAX = 500; // src/js/components/reviews.js 의 TEXT_MAX 와 같아야 한다
const BODY_MAX_BYTES = 8192;
const COLUMNS = 'r.id, r.rating, r.body, r.spoiler, r.hidden, r.created_at, r.updated_at';
const PUBLIC = 'rating IS NOT NULL AND hidden = 0';

// ---- 작품 번호 ----

async function pageData(env, name) {
  const res = await env.ASSETS.fetch(new Request('https://assets.local/data/pageData/' + name + '.json'));
  if (!res.ok) throw new Error(name + ' catalog unavailable');
  return res.json();
}

// 정적 데이터는 배포 때만 바뀌고 배포하면 Worker 도 새로 뜨므로 한 번만 읽는다.
let seriesLoad = null;
let singlesLoad = null;

// 시리즈에 든 모든 글 번호 → { id: 첫 화 번호, name }
function seriesPosts(env) {
  seriesLoad ??= pageData(env, 'Series').then(list => {
    const map = new Map();
    for (const { name, posts } of list) for (const post of posts) map.set(post.id, { id: posts[0].id, name });
    return map;
  }).catch(e => { seriesLoad = null; throw e; });
  return seriesLoad;
}

// 문학과 명예관의 글 번호
function singlePosts(env) {
  singlesLoad ??= Promise.all([pageData(env, 'Novel'), pageData(env, 'HOF')])
    .then(lists => new Set(lists.flat().flatMap(item => item.posts.map(post => post.id))))
    .catch(e => { singlesLoad = null; throw e; });
  return singlesLoad;
}

// 글 번호가 가리키는 작품. series 는 시리즈일 때만 그 이름이다.
async function workOf(env, postId) {
  const series = (await seriesPosts(env)).get(postId);
  return series ? { id: series.id, series: series.name } : { id: postId, series: null };
}

// ---- 목록용 스냅샷 ----

// works: { 작품 번호: [인원, 점수 합, 리뷰 수] }, aliases: { 명예관 글 번호: 시리즈 번호 }.
// 저장·삭제·숨기기 직후와 매시 정각(src/_worker.js)에 부른다. 실패해도 다음 번에 다시 만든다.
export async function recordReviewSnapshot(env) {
  try {
    const rows = (await env.TAGS_DB.prepare(
      "SELECT work_id, COUNT(*) AS n, SUM(rating) AS points, SUM(body <> '') AS texts FROM reviews WHERE " + PUBLIC + ' GROUP BY work_id'
    ).all()).results || [];
    const works = {};
    for (const row of rows) works[row.work_id] = [row.n, row.points, row.texts];
    const aliases = {};
    const series = await seriesPosts(env);
    for (const { posts } of await pageData(env, 'HOF')) {
      const id = posts[0].id;
      if (series.has(id)) aliases[id] = series.get(id).id;
    }
    await env.FAVORITES_BUCKET.put(SNAPSHOT_KEY, JSON.stringify({ works, aliases }), {
      httpMetadata: { contentType: 'application/json' }
    });
  } catch (e) {
    console.error('review snapshot failed', e && e.message);
  }
}

async function handleSnapshot(env) {
  const object = await env.FAVORITES_BUCKET.get(SNAPSHOT_KEY);
  return new Response(object ? object.body : '{"works":{},"aliases":{}}', {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }
  });
}

// ---- 읽기 ----

function present(row) {
  return {
    id: row.id, rating: row.rating, body: row.body, spoiler: !!row.spoiler,
    at: row.created_at, edited: row.updated_at > row.created_at
  };
}

async function readWork(env, work, authorHash, before) {
  const db = env.TAGS_DB;
  // 프로필을 만들기 전에 쓴 활동은 그 프로필로 보이지 않는다(profile_links 와 같은 규칙).
  // 지웠다가 새로 만든 프로필에 옛 리뷰가 붙지 않게 한다.
  const [scores, own, listed] = await db.batch([
    db.prepare("SELECT rating, COUNT(*) AS n, SUM(body <> '') AS texts FROM reviews WHERE work_id = ? AND " + PUBLIC + ' GROUP BY rating').bind(work.id),
    db.prepare('SELECT ' + COLUMNS + ' FROM reviews r WHERE work_id = ? AND author_hash = ? AND rating IS NOT NULL').bind(work.id, authorHash),
    db.prepare(
      'SELECT ' + COLUMNS + ', p.profile_id, p.nickname, p.icon, p.color FROM reviews r ' +
      'LEFT JOIN profiles p ON p.owner_hash = r.author_hash AND p.created_at <= r.updated_at ' +
      "WHERE r.work_id = ? AND r.id < ? AND r.author_hash <> ? AND r.body <> '' AND r.rating IS NOT NULL AND r.hidden = 0 " +
      'ORDER BY r.id DESC LIMIT ?'
    ).bind(work.id, before, authorHash, PAGE_SIZE + 1)
  ]);
  const counts = [0, 0, 0, 0, 0]; // 1점부터
  let texts = 0;
  for (const row of scores.results) {
    counts[row.rating - 1] = row.n;
    texts += row.texts;
  }
  const items = listed.results.slice(0, PAGE_SIZE).map(row => ({
    ...present(row),
    profile: row.profile_id ? { id: row.profile_id, nickname: row.nickname, icon: row.icon, color: row.color } : null
  }));
  const mine = own.results[0];
  return {
    work, counts, texts, items,
    mine: mine ? { ...present(mine), hidden: !!mine.hidden } : null,
    nextBefore: listed.results.length > PAGE_SIZE ? items[items.length - 1].id : null
  };
}

async function handleGet(request, env) {
  if (!(await allowed(env.RL_LIB_LIST, request, 'review-get:'))) return json({ error: 'too many requests' }, 429);
  const body = await readBody(request);
  if (body instanceof Response) return body;
  const id = intParam(body.id);
  const code = body.personalCode;
  if (!id || (code != null && !validCode(code))) return json({ error: 'invalid payload shape' }, 400);
  return json(await readWork(env, await workOf(env, id), code ? await profileOwnerHash(code) : '',
    intParam(body.before) || Number.MAX_SAFE_INTEGER));
}

// ---- 쓰기 ----

function validCode(code) {
  return typeof code === 'string' && PERSONAL_CODE_RE.test(code);
}

async function allowed(limiter, request, prefix) {
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key: prefix + (request.headers.get('CF-Connecting-IP') || 'unknown') })).success;
  } catch (e) {
    return true;
  }
}

// 사람이 치지 않지만 화면을 망가뜨리거나 속일 수 있는 글자를 뺀다: 제어 문자, 글자 방향을
// 뒤집는 문자, 보이지 않는 문자, 과하게 쌓은 결합 문자. 태그나 코드는 글자로만 그리므로 그대로 둔다.
export function cleanReviewText(text) {
  return text.toWellFormed().normalize('NFC')
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n')
    .replace(/[\t\u2800\u3164\u115f\u1160\uffa0]/g, ' ')
    // 가족 이모지처럼 이모지 사이에 있는 연결 문자는 남긴다
    .replace(/(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d|\u200d(?!\p{Extended_Pictographic})/gu, '')
    .replace(/(?!\n)\p{Cc}|(?!\u200d)\p{Cf}/gu, '')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// 쓰기 요청의 공통 확인. { body, code, id } 나 오류 응답을 돌려준다.
async function readWrite(request, env) {
  if (!(await allowed(env.RL_TAG_WRITE, request, 'review:'))) return json({ error: 'too many requests' }, 429);
  const body = await readBody(request, BODY_MAX_BYTES);
  if (body instanceof Response) return body;
  const id = intParam(body.id);
  const code = body.personalCode;
  if (!id || !validCode(code)) return json({ error: 'invalid payload shape' }, 400);
  if (await checkDeleted(env, code)) return json({ error: 'account deleted' }, 410);
  if (!(await env.FAVORITES_BUCKET.head(await userStoreKey(code)))) return json({ error: 'account not found' }, 401);
  return { body, code, id };
}

async function finishWrite(env, ctx, work, authorHash) {
  ctx.waitUntil(recordReviewSnapshot(env));
  return json(await readWork(env, work, authorHash, Number.MAX_SAFE_INTEGER));
}

async function handleSave(request, env, ctx) {
  const input = await readWrite(request, env);
  if (input instanceof Response) return input;
  const { body, code, id } = input;
  const { rating } = body;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json({ error: 'invalid rating' }, 400);
  const text = cleanReviewText(typeof body.body === 'string' ? body.body : '');
  if (Array.from(text).length > TEXT_MAX) return json({ error: 'review too long' }, 400);
  if (text) {
    if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(text)) return json({ error: 'invalid payload shape' }, 400);
    const word = findProfanity(text);
    if (word) return json({ error: 'banned word', word }, 400);
    if (await bannedWordIn(env, [text])) return json({ error: 'banned word' }, 400);
    if (!(await profileIdForCodeOrNull(env, code))) return json({ error: 'profile required' }, 403);
  }
  const work = await workOf(env, id);
  if (!work.series && !(await singlePosts(env)).has(id)) return json({ error: 'unknown work' }, 404);

  const authorHash = await profileOwnerHash(code);
  const now = Date.now();
  // 숨긴 평가(hidden)는 고치거나 지우고 다시 써도 숨긴 채로 남는다.
  await env.TAGS_DB.prepare(
    'INSERT INTO reviews (work_id, author_hash, rating, body, spoiler, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(author_hash, work_id) DO UPDATE SET ' +
    'created_at = CASE WHEN rating IS NULL THEN excluded.created_at ELSE created_at END, ' +
    'rating = excluded.rating, body = excluded.body, spoiler = excluded.spoiler, updated_at = excluded.updated_at'
  ).bind(work.id, authorHash, rating, text, text && body.spoiler === true ? 1 : 0, now, now).run();
  return finishWrite(env, ctx, work, authorHash);
}

async function handleDelete(request, env, ctx) {
  const input = await readWrite(request, env);
  if (input instanceof Response) return input;
  const work = await workOf(env, input.id);
  const authorHash = await profileOwnerHash(input.code);
  const db = env.TAGS_DB;
  // 숨긴 평가는 행을 남겨, 지우고 다시 써서 숨김을 푸는 것을 막는다.
  await db.batch([
    db.prepare('DELETE FROM reviews WHERE author_hash = ? AND work_id = ? AND hidden = 0').bind(authorHash, work.id),
    db.prepare("UPDATE reviews SET rating = NULL, body = '', spoiler = 0 WHERE author_hash = ? AND work_id = ? AND hidden = 1").bind(authorHash, work.id)
  ]);
  return finishWrite(env, ctx, work, authorHash);
}

export function isReviewPath(pathname) {
  return pathname.indexOf('/api/reviews/') === 0;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if ((origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
      return json({ error: 'forbidden origin' }, 403);
    }
    try {
      switch (request.method + ' ' + url.pathname) {
        case 'GET /api/reviews/snapshot': return await handleSnapshot(env);
        case 'POST /api/reviews/get': return await handleGet(request, env);
        case 'POST /api/reviews/save': return await handleSave(request, env, ctx);
        case 'POST /api/reviews/delete': return await handleDelete(request, env, ctx);
        default: return json({ error: 'not found' }, 404);
      }
    } catch (e) {
      console.error('review api failed', e && e.message);
      return json({ error: 'reviews unavailable' }, 503);
    }
  }
};
