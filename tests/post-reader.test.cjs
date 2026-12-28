const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { load } = require('./helpers/workerHarness.cjs');
const root = path.resolve(__dirname, '..');

const LOOKUP = JSON.stringify({ novel: { 11: { posts: [{ id: 11, link: 'https://gall.dcinside.com/mgallery/board/view/?id=chokaguyahime&no=11' }] } } });

async function setup(upstream) {
  const calls = [];
  const mod = await load('worker/postReader.js', {
    AbortSignal,
    fetch: async (url, init) => { calls.push({ url, init }); return upstream(url); }
  });
  const env = { ASSETS: { fetch: async () => new Response(LOOKUP) } };
  const get = (query, headers) => mod.default.fetch(new Request('https://site.test/api/post' + query, { headers }), env);
  return { mod, env, calls, get };
}
const page = body => new Response('<html><body>' + body + '</body></html>');

test('returns only the post body, with nested divs intact and scripts removed', async () => {
  const { get, calls } = await setup(() => page(
    '<div class="menu">목록</div><div class="a write_div b"><div>하나<div>둘</div></div><script>"</div>"</script>셋</div><div>댓글</div>'));
  const res = await get('?id=11');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal((await res.json()).html, '<div>하나<div>둘</div></div>셋');
  assert.equal(calls.length, 1);
});

test('refuses bad ids, unlisted posts and cross-site callers without contacting upstream', async () => {
  const { get, calls } = await setup(() => page(''));
  assert.equal((await get('?id=../x')).status, 400);
  assert.equal((await get('?id=1')).status, 404);
  assert.equal((await get('?id=11', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal(calls.length, 0);
});

test('rate limit stops the request before upstream', async () => {
  const { get, env, calls } = await setup(() => page(''));
  env.RL_POST_READ = { limit: async () => ({ success: false }) };
  assert.equal((await get('?id=11')).status, 429);
  assert.equal(calls.length, 0);
});

test('reports deleted, blocked, unreadable and off-site responses as errors', async () => {
  const cases = [
    [() => new Response('', { status: 404 }), 404, 'deleted'],
    [() => new Response('', { status: 403 }), 502, 'upstream'],
    [() => page('<p>안내</p>'), 502, 'no_body'],
    [() => new Response(null, { status: 302, headers: { Location: 'https://evil.test/' } }), 502, 'upstream']
  ];
  for (const [upstream, status, error] of cases) {
    const { get, calls } = await setup(upstream);
    const res = await get('?id=11');
    assert.equal(res.status, status);
    assert.equal((await res.json()).error, error);
    assert.equal(calls.length, 1);
  }
});

// 브라우저 쪽 변환기: DOM 대신 필요한 속성만 가진 가짜 노드로 확인한다.
const text = value => ({ nodeType: 3, nodeValue: value });
const el = (name, attrs, ...children) => ({
  nodeType: 1, nodeName: name, childNodes: children, getAttribute: key => (attrs || {})[key] || null
});
function reader() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src/js/components/postReader.js'), 'utf8'), { window, URL });
  return { toBlocks: node => JSON.parse(JSON.stringify(window.PostReader.toBlocks(node))), safeImageUrl: window.PostReader.safeImageUrl };
}

test('blocks keep line breaks and blank lines, and drop scripts and the app signature', () => {
  const blocks = reader().toBlocks(el('BODY', null,
    el('P', null, text('첫 '), el('SPAN', null, text('줄'))),
    el('P', null, el('BR')),
    el('P', null, text('\u00a0')),
    el('DIV', null, text('둘째'), el('BR'), text('셋째')),
    el('SCRIPT', null, text('alert(1)')),
    el('P', null, text('- dc official App'))));
  assert.deepEqual(blocks, [
    { type: 'line', parts: ['첫 줄'], gap: 0 },
    { type: 'line', parts: ['둘째'], gap: 2 },
    { type: 'line', parts: ['셋째'], gap: 0 }
  ]);
});

test('images only come from the gallery image servers', () => {
  const { toBlocks, safeImageUrl } = reader();
  assert.equal(safeImageUrl('javascript:alert(1)'), null);
  assert.equal(safeImageUrl('x'), null);
  assert.equal(safeImageUrl('//dcimg1.dcinside.com/a.png'), 'https://dcimg1.dcinside.com/a.png');
  assert.equal(safeImageUrl('https://dcinside.com.evil.test/a.png'), null);
  const blocks = toBlocks(el('BODY', null,
    el('IMG', { src: 'https://nstatic.dcinside.com/blank.gif', 'data-original': 'http://dcimg1.dcinside.com/a.php?id=1' }),
    el('IMG', { src: 'https://evil.test/a.png' })));
  assert.deepEqual(blocks, [
    { type: 'img', src: 'https://dcimg1.dcinside.com/a.php?id=1', gap: 0 },
    { type: 'embed', gap: 0 }
  ]);
});

test('dccons stay inside the text line, and photos and clips keep their place', () => {
  const con = 'https://dcimg5.dcinside.com/dccon.php?no=1';
  const blocks = reader().toBlocks(el('BODY', null,
    el('P', null, text('안녕 '), el('IMG', { class: 'written_dccon', src: con }),
      el('VIDEO', { class: 'written_dccon', 'data-src': con + '2' }), text(' 😀👨‍👩‍👧 끝')),
    el('P', null, text('앞'), el('IMG', { src: 'https://dcimg1.dcinside.com/a' }), text('뒤')),
    el('VIDEO', null, el('SOURCE', { src: 'https://dcimg1.dcinside.com/b' }))));
  assert.deepEqual(blocks, [
    { type: 'line', parts: ['안녕 ', { src: con, video: false }, { src: con + '2', video: true }, ' 😀👨‍👩‍👧 끝'], gap: 0 },
    { type: 'line', parts: ['앞'], gap: 0 },
    { type: 'img', src: 'https://dcimg1.dcinside.com/a', gap: 0 },
    { type: 'line', parts: ['뒤'], gap: 0 },
    { type: 'video', src: 'https://dcimg1.dcinside.com/b', gap: 0 }
  ]);
});

test('author formatting is kept, but only from an allow list', () => {
  const { toBlocks } = reader();
  const line = node => toBlocks(el('BODY', null, el('P', null, node)))[0];
  const style = css => line(el('SPAN', { style: css }, text('글'))).parts[0].style;

  assert.deepEqual(style('font-size:24pt; color:#FF0000'), { color: '#ff0000', size: 2 });
  assert.deepEqual(style('font-size:500px'), { size: 2.5 });
  assert.deepEqual(style('background-color: yellow; font-weight:700; text-decoration: underline line-through; font-style: italic'),
    { background: 'yellow', bold: true, italic: true, underline: true, strike: true });
  assert.deepEqual(line(el('FONT', { color: 'blue', size: '5' }, text('글'))).parts[0].style, { color: 'blue', size: 1.5 });
  // 기본색과 같은 검정, 위험하거나 모르는 값은 서식 없는 글자가 된다
  for (const css of ['color: rgb(0, 0, 0)', 'color:url(https://evil.test/a)', 'color:var(--x)', 'position:fixed;top:0', 'font-size:16px']) {
    assert.equal(line(el('SPAN', { style: css }, text('글'))).parts[0], '글', css);
  }
  // 안쪽 서식이 바깥 서식에 더해지고, 굵게는 다시 풀 수 있다
  assert.deepEqual(line(el('B', null, text('가'), el('SPAN', { style: 'color:red' }, text('나')), el('SPAN', { style: 'font-weight:normal' }, text('다')))).parts,
    [{ text: '가', style: { bold: true } }, { text: '나', style: { color: 'red', bold: true } }, '다']);
});

test('author alignment stays on its own line and styled blank lines are still gaps', () => {
  const blocks = reader().toBlocks(el('BODY', null,
    el('P', { style: 'text-align:center' }, text('제목')),
    el('P', null, el('SPAN', { style: 'color:red' }, text('\u00a0'))),
    el('P', null, text('본문'))));
  assert.deepEqual(blocks, [
    { type: 'line', parts: ['제목'], align: 'center', gap: 0 },
    { type: 'line', parts: ['본문'], gap: 1 }
  ]);
});
