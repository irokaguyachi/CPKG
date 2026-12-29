/**
 * [꺼 둠 — 2026-12-29] 디시인사이드가 Cloudflare 에서 온 요청을 403 으로 막아 배포
 * 환경에서는 본문을 읽을 수 없다. _worker.js 의 /read·/api/post 연결과 설정창의 문학
 * 설정, 첫 접속 팝업을 떼어 냈고 리더 파일들은 남겨 두었다.
 *
 * 사이트 안 리더(/read)가 쓰는 본문 읽기 API — GET /api/post?id=<글 번호>
 * - 누를 때마다 디시인사이드에서 글 하나를 읽어 본문 영역 HTML 만 돌려준다.
 *   본문은 저장하지도 캐시하지도 않는다. 원문이 고쳐지거나 지워지면 바로 따라간다.
 * - 아무 주소나 대신 읽어 주는 프록시가 되지 않도록, 사이트 목록(Lookup.json)에
 *   있는 chokaguyahime 글만 읽는다.
 * - 돌려주는 HTML 은 믿을 수 없는 입력이다. 브라우저(src/js/components/postReader.js)는
 *   이것을 화면에 그대로 넣지 않고 글자와 이미지 주소만 뽑아 쓴다.
 * - 요청은 브라우저인 척하지 않고 리더라고 밝힌다. DC 가 막으면 오류를 돌려주고,
 *   화면은 원문 링크를 보여 준다.
 */
const GALLERY = 'chokaguyahime';
const USER_AGENT = 'Mozilla/5.0 (compatible; CPKG-Reader/1.0)';
const ALLOWED_HOSTS = ['m.dcinside.com', 'gall.dcinside.com'];
const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;
// 모바일 페이지와 PC 페이지의 본문 상자. 안쪽 상자부터 찾는다.
const BODY_CLASSES = ['write_div', 'thum-txtin', 'thum-txt'];

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}

// Lookup.json 은 1MB 가 넘어 파싱하지 않고 글자로만 찾는다. 배포마다 isolate 가
// 새로 뜨므로 한 번 읽은 내용을 그대로 들고 있어도 된다.
let lookupText = null;
async function isListedPost(env, origin, id) {
  if (lookupText === null) {
    const res = await env.ASSETS.fetch(new Request(origin + '/data/pageData/Lookup.json'));
    if (!res.ok) throw new Error('lookup ' + res.status);
    lookupText = await res.text();
  }
  return lookupText.includes('id=' + GALLERY + '&no=' + id + '"');
}

async function readTextLimited(response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error('post too large');
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  return text + decoder.decode();
}

// 리다이렉트는 직접 따라가며 매번 호스트를 확인한다.
async function fetchPost(id) {
  let url = 'https://m.dcinside.com/board/' + GALLERY + '/' + id;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html', 'Accept-Language': 'ko' },
      redirect: 'manual',
      signal
    });
    if (res.status < 300 || res.status >= 400) return res;
    const next = new URL(res.headers.get('Location') || '', url);
    if (next.protocol !== 'https:' || !ALLOWED_HOSTS.includes(next.hostname)) {
      throw new Error('unexpected redirect');
    }
    url = next.toString();
  }
  throw new Error('too many redirects');
}

// 본문 상자(<div class="...">)를 찾아 짝이 맞는 </div> 까지 잘라 낸다.
export function extractBody(html) {
  const clean = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, '');
  for (const name of BODY_CLASSES) {
    const open = new RegExp('<div\\b[^>]*\\bclass\\s*=\\s*(["\'])(?:[^"\']*\\s)?' + name + '(?:\\s[^"\']*)?\\1[^>]*>', 'i').exec(clean);
    if (!open) continue;
    const start = open.index + open[0].length;
    const tag = /<(\/?)div\b[^>]*>/gi;
    tag.lastIndex = start;
    let depth = 1;
    let match;
    while ((match = tag.exec(clean))) {
      depth += match[1] ? -1 : 1;
      if (depth === 0) return clean.slice(start, match.index).trim();
    }
  }
  return null;
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
    // 다른 사이트가 이 API 를 가져다 쓰지 못하게 한다.
    const site = request.headers.get('Sec-Fetch-Site');
    if (site && site !== 'same-origin') return json({ error: 'forbidden' }, 403);

    const url = new URL(request.url);
    const id = url.searchParams.get('id') || '';
    if (!/^[1-9]\d{0,9}$/.test(id)) return json({ error: 'bad_id' }, 400);

    if (env.RL_POST_READ) {
      const limit = await env.RL_POST_READ.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
      if (!limit.success) return json({ error: 'rate_limited' }, 429);
    }

    try {
      if (!(await isListedPost(env, url.origin, id))) return json({ error: 'not_listed' }, 404);
      const res = await fetchPost(id);
      if (res.status === 404 || res.status === 410) return json({ error: 'deleted' }, 404);
      if (!res.ok) {
        console.error('post read refused', id, res.status);
        return json({ error: 'upstream' }, 502);
      }
      const html = extractBody(await readTextLimited(res));
      if (!html) {
        console.error('post body not found', id);
        return json({ error: 'no_body' }, 502);
      }
      return json({ id: Number(id), html });
    } catch (error) {
      console.error('post read failed', id, error && error.message);
      return json({ error: 'upstream' }, 502);
    }
  }
};
