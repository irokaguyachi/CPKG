// 관리 페이지 리뷰 탭(worker/review_schema.sql).
//   GET  /reviews?before=&hidden=1  최신순 50개(글이 있거나 숨긴 것). hidden=1 이면 숨긴 것만
//   POST /reviews/hide    {id}      숨기기. 목록과 점수에서 빠지고 작성자가 다시 써도 숨긴 채로 남는다
//   POST /reviews/unhide  {id}      되돌리기
import { json, readBody, intParam, logAction } from './adminCommon.js';
import { recordReviewSnapshot } from './reviewApi.js';

const PAGE_SIZE = 50;

async function handleList(request, env, ctx, session, url) {
  const before = intParam(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
  const filter = url.searchParams.get('hidden') === '1' ? 'r.hidden = 1' : "(r.body <> '' OR r.hidden = 1)";
  const rows = (await env.TAGS_DB.prepare(
    'SELECT r.id, r.work_id, r.rating, r.body, r.spoiler, r.hidden, r.updated_at, r.author_hash, p.nickname ' +
    'FROM reviews r LEFT JOIN profiles p ON p.owner_hash = r.author_hash ' +
    'WHERE r.id < ? AND ' + filter + ' ORDER BY r.id DESC LIMIT ?'
  ).bind(before, PAGE_SIZE + 1).all()).results || [];
  const items = rows.slice(0, PAGE_SIZE).map(r => ({
    id: r.id, workId: r.work_id, rating: r.rating, body: r.body, spoiler: !!r.spoiler, hidden: !!r.hidden,
    at: r.updated_at, nickname: r.nickname, author: r.author_hash.slice(0, 8)
  }));
  return json({ items, nextBefore: rows.length > PAGE_SIZE ? items[items.length - 1].id : null });
}

function setHidden(hidden) {
  return async function (request, env, ctx, session) {
    const body = await readBody(request);
    if (body instanceof Response) return body;
    const id = intParam(body.id);
    if (!id) return json({ error: 'invalid payload shape' }, 400);
    const row = await env.TAGS_DB.prepare('SELECT * FROM reviews WHERE id = ?').bind(id).first();
    if (!row) return json({ error: 'not found' }, 404);
    await env.TAGS_DB.batch([
      env.TAGS_DB.prepare('UPDATE reviews SET hidden = ? WHERE id = ?').bind(hidden ? 1 : 0, id),
      // 숨긴 뒤 작성자가 지운 평가는 되돌리면 빈 행만 남으므로 함께 지운다
      env.TAGS_DB.prepare('DELETE FROM reviews WHERE id = ? AND hidden = 0 AND rating IS NULL').bind(id),
      logAction(env, session.actor, hidden ? 'review.hide' : 'review.unhide', row.work_id, { before: row })
    ]);
    ctx.waitUntil(recordReviewSnapshot(env));
    return json({ ok: true });
  };
}

export const reviewRoutes = {
  'GET /reviews': handleList,
  'POST /reviews/hide': setHidden(true),
  'POST /reviews/unhide': setHidden(false)
};
