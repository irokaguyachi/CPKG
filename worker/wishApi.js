/**
 * 위시트리(/wishtree, src/js/pages/wishTreePage.js) API. src/_worker.js 가 /api/wishes* 를 넘긴다.
 *
 * - GET  /api/wishes?before=<id>  최신순 한 그루 분량(PAGE_SIZE), 이 브라우저가 단 소원(mine),
 *                                 전체 소원 수(total — 트리 장식이 이 수에 맞춰 늘어난다)
 * - POST /api/wishes              { nickname, text | drawing, angle, height, personalCode? } 로그인 없이 소원 등록
 *                                 drawing 이 있으면 그림 소원이고 text 는 비운다
 *                                 paper 는 종이 색('#rrggbb', 없어도 된다)
 * - POST /api/wishes/edit         { nickname, text, paper?, personalCode? } 내 글 소원 고치기. 한 번만.
 *                                 그림 소원은 한번 달면 고칠 수 없다
 * - POST /api/wishes/paper        { paper } 내 소원 종이 색 바꾸기. 몇 번이든
 * - POST /api/wishes/me           { personalCode } → { admin } 삭제 버튼을 보여 줄지
 * - POST /api/wishes/delete       { id, personalCode } 관리자 계정만
 *
 * 소원은 브라우저마다 하나다. 등록할 때 무작위 쿠키(cpkg_wish)를 주고 그 해시를 소원과
 * 함께 저장한다. 고치기와 색 바꾸기도 이 쿠키로 자기 소원만 찾는다. 관리자가 지운 소원의 주인은 다시 달 수 있다.
 *
 * 삭제 권한은 관리 페이지와 같은 시크릿 ADMIN_USER_HASHES 로 판단한다. 화면의 버튼은
 * 보기용일 뿐이고, 지울 때마다 서버가 개인 코드를 다시 확인한다.
 */
import { json, readBody, intParam, logAction } from './adminCommon.js';
import { adminActorForCode, readCookie } from './adminApi.js';
import { cleanNickname, bannedWordIn, RESERVED_NICKNAME_RE } from './nickname.js';
import { nicknameKey, profileIdByNicknameKey, profileIdForCodeOrNull } from './profileApi.js';

// 한 그루에 거는 포스트잇 수. src/js/components/wishTreeScene.js 의 SLOT_COUNT 와 같아야 한다.
const PAGE_SIZE = 99;
const TEXT_MAX = 70;
const NICKNAME_MAX = 12;
const OWNER_COOKIE = 'cpkg_wish';
const OWNER_RE = /^[0-9a-f]{32}$/;
const OWNER_MAX_AGE_S = 400 * 86400; // 브라우저가 허용하는 최대 기간
const COLUMNS = 'id, nickname, text, angle, height, created_at, drawing, paper, edited_at';
const PAPER_RE = /^#[0-9a-f]{6}$/;
// 그림 한도. src/js/components/wishDrawing.js 와 같아야 한다.
const DRAWING_WIDTH = 1000;
const DRAWING_HEIGHT = 860;
const DRAWING_LENGTH_MAX = 12000; // JSON 글자 수
const DRAWING_STROKES_MAX = 400;
const PEN_MIN = 4;
const PEN_MAX = 90;
const BODY_MAX_BYTES = 16384;

function hex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

async function ownerHash(token) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('wish:' + token))));
}

// 이 브라우저의 쿠키 값. 없거나 형식이 틀리면 빈 문자열.
function ownerToken(request) {
  const token = readCookie(request, OWNER_COOKIE);
  return OWNER_RE.test(token) ? token : '';
}

async function allowed(limiter, request, prefix) {
  if (!limiter) return true;
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    return (await limiter.limit({ key: prefix + ip })).success;
  } catch (e) {
    return true;
  }
}

// 그림을 선 하나, 점 하나까지 확인해 저장할 JSON 으로 바꾼다. 틀린 곳이 있으면 null.
function cleanDrawing(value) {
  if (!Array.isArray(value) || !value.length || value.length > DRAWING_STROKES_MAX) return null;
  let inked = false;
  for (const stroke of value) {
    if (!Array.isArray(stroke) || stroke.length !== 3) return null;
    const [color, width, points] = stroke;
    if (typeof color !== 'string' || (color && !/^#[0-9a-f]{6}$/.test(color))) return null;
    if (!Number.isInteger(width) || width < PEN_MIN || width > PEN_MAX) return null;
    if (!Array.isArray(points) || points.length < 2 || points.length % 2) return null;
    let x = 0, y = 0;
    for (let i = 0; i < points.length; i += 2) {
      if (!Number.isInteger(points[i]) || !Number.isInteger(points[i + 1])) return null;
      x += points[i];
      y += points[i + 1];
      if (x < 0 || x > DRAWING_WIDTH || y < 0 || y > DRAWING_HEIGHT) return null;
    }
    if (color) inked = true;
  }
  const saved = JSON.stringify(value);
  return inked && saved.length <= DRAWING_LENGTH_MAX ? saved : null;
}

// 그림은 저장된 JSON 문자열 그대로 내려보낸다. 한 쪽이 1MB 를 넘을 수 있어 여기서 풀지 않고 화면이 푼다.
function toItem(row) {
  return {
    id: row.id, nickname: row.nickname, text: row.text, angle: row.angle, height: row.height, at: row.created_at,
    drawing: row.drawing || null, paper: row.paper || null, edited: !!row.edited_at
  };
}

async function handleList(request, env, url) {
  const before = intParam(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
  // 한 줄 더 읽어서 더 오래된 소원이 남았는지 확인한다.
  const rows = (await env.TAGS_DB.prepare(
    'SELECT ' + COLUMNS + ' FROM wishes WHERE id < ? ORDER BY id DESC LIMIT ?'
  ).bind(before, PAGE_SIZE + 1).all()).results || [];
  const items = rows.slice(0, PAGE_SIZE).map(toItem);
  const total = (await env.TAGS_DB.prepare('SELECT COUNT(*) AS n FROM wishes').first()).n;
  const token = ownerToken(request);
  const mine = token && await wishByOwner(env, await ownerHash(token));
  return json({
    items,
    nextBefore: rows.length > PAGE_SIZE ? items[items.length - 1].id : null,
    mine: mine ? toItem(mine) : null,
    total
  });
}

// 등록과 수정이 함께 쓰는 내용 검사. { nickname, text, drawing, paper } 나 오류 응답을 돌려준다.
async function readContent(env, body) {
  const nickname = cleanNickname(body.nickname, NICKNAME_MAX);
  if (!nickname || RESERVED_NICKNAME_RE.test(nickname)) return json({ error: 'invalid nickname' }, 400);
  // cleanNickname 은 "정리한 뒤 1~max 자" 검사라 본문에도 그대로 쓴다. 줄바꿈은 제어
  // 문자로 지워져 앞뒤 단어가 붙어 버리므로 먼저 띄어쓰기로 바꾼다.
  const drawing = body.drawing ? cleanDrawing(body.drawing) : null;
  if (body.drawing && !drawing) return json({ error: 'invalid drawing' }, 400);
  const text = drawing ? '' : cleanNickname(typeof body.text === 'string' ? body.text.replace(/[\r\n\t]+/g, ' ') : body.text, TEXT_MAX);
  if (!text && !drawing) return json({ error: 'invalid text' }, 400);
  const paper = body.paper === undefined || body.paper === null ? null : body.paper;
  if (paper !== null && !(typeof paper === 'string' && PAPER_RE.test(paper))) return json({ error: 'invalid paper' }, 400);
  if (await bannedWordIn(env, drawing ? [nickname] : [nickname, text])) return json({ error: 'banned word' }, 400);
  // 프로필 닉네임은 그 프로필 주인만 쓸 수 있다(로그인한 본인은 개인 코드로 확인한다).
  const ownerId = await profileIdByNicknameKey(env, nicknameKey(nickname));
  if (ownerId && (typeof body.personalCode !== 'string' ||
      (await profileIdForCodeOrNull(env, body.personalCode)) !== ownerId)) {
    return json({ error: 'nickname taken' }, 409);
  }
  return { nickname, text, drawing, paper };
}

async function handleCreate(request, env) {
  if (!(await allowed(env.RL_WISH, request, ''))) return json({ error: 'too many requests' }, 429);
  const body = await readBody(request, BODY_MAX_BYTES);
  if (body instanceof Response) return body;
  const { angle, height } = body;
  if (!Number.isFinite(angle) || angle < 0 || angle >= Math.PI * 2 || !Number.isFinite(height) || height < 0 || height > 1) {
    return json({ error: 'invalid place' }, 400);
  }
  const content = await readContent(env, body);
  if (content instanceof Response) return content;
  const { nickname, text, drawing, paper } = content;

  const now = Date.now();
  const token = ownerToken(request) || hex(crypto.getRandomValues(new Uint8Array(16)));
  // 같은 쿠키로 동시에 두 번 보내도 UNIQUE 가 하나만 통과시킨다.
  const saved = await env.TAGS_DB.prepare(
    'INSERT INTO wishes (nickname, text, angle, height, owner_hash, created_at, drawing, paper) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(owner_hash) DO NOTHING'
  ).bind(nickname, text, angle, height, await ownerHash(token), now, drawing, paper).run();
  if (!saved.meta.changes) return json({ error: 'already hung' }, 409);
  const response = json({ item: toItem({ id: saved.meta.last_row_id, nickname, text, angle, height, created_at: now, drawing, paper }) }, 201);
  response.headers.set('Set-Cookie', OWNER_COOKIE + '=' + token + '; Path=/api/wishes; Max-Age=' + OWNER_MAX_AGE_S +
    '; HttpOnly; Secure; SameSite=Strict');
  return response;
}

function wishByOwner(env, owner) {
  return env.TAGS_DB.prepare('SELECT ' + COLUMNS + ' FROM wishes WHERE owner_hash = ?').bind(owner).first();
}

async function handleEdit(request, env) {
  if (!(await allowed(env.RL_WISH, request, ''))) return json({ error: 'too many requests' }, 429);
  const body = await readBody(request);
  if (body instanceof Response) return body;
  const token = ownerToken(request);
  if (!token) return json({ error: 'not found' }, 404);
  if (body.drawing) return json({ error: 'invalid text' }, 400);
  const content = await readContent(env, body);
  if (content instanceof Response) return content;
  const owner = await ownerHash(token);
  // 동시에 두 번 보내도 edited_at 조건이 하나만 통과시킨다. 색을 안 보내면 쓰던 색을 둔다.
  const saved = await env.TAGS_DB.prepare(
    'UPDATE wishes SET nickname = ?, text = ?, paper = COALESCE(?, paper), edited_at = ? ' +
    'WHERE owner_hash = ? AND edited_at IS NULL AND drawing IS NULL'
  ).bind(content.nickname, content.text, content.paper, Date.now(), owner).run();
  const row = await wishByOwner(env, owner);
  if (!row) return json({ error: 'not found' }, 404);
  if (!saved.meta.changes) return json({ error: row.drawing ? 'drawing is final' : 'already edited' }, 409);
  return json({ item: toItem(row) });
}

async function handlePaper(request, env) {
  if (!(await allowed(env.RL_LIB_LIST, request, 'wish-paper:'))) return json({ error: 'too many requests' }, 429);
  const body = await readBody(request);
  if (body instanceof Response) return body;
  if (typeof body.paper !== 'string' || !PAPER_RE.test(body.paper)) return json({ error: 'invalid paper' }, 400);
  const token = ownerToken(request);
  if (!token) return json({ error: 'not found' }, 404);
  const owner = await ownerHash(token);
  await env.TAGS_DB.prepare('UPDATE wishes SET paper = ? WHERE owner_hash = ?').bind(body.paper, owner).run();
  const row = await wishByOwner(env, owner);
  return row ? json({ item: toItem(row) }) : json({ error: 'not found' }, 404);
}

async function handleMe(request, env) {
  if (!(await allowed(env.RL_LIB_LIST, request, 'wish:'))) return json({ error: 'too many requests' }, 429);
  const body = await readBody(request);
  if (body instanceof Response) return body;
  return json({ admin: !!(await adminActorForCode(env, body.personalCode)) });
}

async function handleDelete(request, env) {
  if (!(await allowed(env.RL_LIB_LIST, request, 'wish:'))) return json({ error: 'too many requests' }, 429);
  const body = await readBody(request);
  if (body instanceof Response) return body;
  const actor = await adminActorForCode(env, body.personalCode);
  if (!actor) return json({ error: 'forbidden' }, 403);
  const id = intParam(body.id);
  if (!id) return json({ error: 'invalid id' }, 400);
  const row = await env.TAGS_DB.prepare('SELECT * FROM wishes WHERE id = ?').bind(id).first();
  if (!row) return json({ error: 'not found' }, 404);
  await env.TAGS_DB.batch([
    env.TAGS_DB.prepare('DELETE FROM wishes WHERE id = ?').bind(id),
    logAction(env, actor, 'wish.delete', id, row)
  ]);
  return json({ ok: true });
}

export function isWishPath(pathname) {
  return pathname === '/api/wishes' || pathname.indexOf('/api/wishes/') === 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if ((origin && origin !== url.origin) || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
      return json({ error: 'forbidden origin' }, 403);
    }
    try {
      switch (request.method + ' ' + url.pathname) {
        case 'GET /api/wishes': return await handleList(request, env, url);
        case 'POST /api/wishes': return await handleCreate(request, env);
        case 'POST /api/wishes/edit': return await handleEdit(request, env);
        case 'POST /api/wishes/paper': return await handlePaper(request, env);
        case 'POST /api/wishes/me': return await handleMe(request, env);
        case 'POST /api/wishes/delete': return await handleDelete(request, env);
        default: return json({ error: 'not found' }, 404);
      }
    } catch (e) {
      console.error('wish api failed', e && e.message);
      return json({ error: 'wishes unavailable' }, 503);
    }
  }
};
