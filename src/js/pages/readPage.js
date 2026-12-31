/**
 * 문학 리더 페이지 (/read?id=<글 번호>)
 * - 제목·태그·이전/다음 화는 사이트 데이터(Lookup.json)에서, 본문은 열 때마다
 *   /api/post(worker/postReader.js)로 DC 원문에서 읽는다.
 * - 시리즈에 든 글은 끝에 가까워지면 다음 화를 바로 아래에 이어 붙인다. 화면
 *   아래 바(#pr-bar)는 지금 읽는 화수와 이전/다음 화 화살표를 보여 주고, 주소도
 *   지금 읽는 화를 따라간다.
 * - 개추와 댓글은 DC 로그인이 필요해 이 페이지에서 대신 보내지 않는다. 글 끝의
 *   버튼으로 원문을 연다.
 */
(function (global) {
  var t = global.I18n.t;
  var SOURCE_BASE = 'https://gall.dcinside.com/mgallery/board/view/?id=chokaguyahime&no=';
  // 시리즈를 먼저 찾아야 시리즈에 든 글에서 이전/다음 화가 이어진다.
  var TYPES = ['series', 'official', 'novel', 'hof', 'translation'];
  var ERROR_TEXT = {
    deleted: t('원문이 삭제되었거나 찾을 수 없어요.'),
    not_listed: t('사이트 목록에 없는 글이에요.'),
    bad_id: t('사이트 목록에 없는 글이에요.'),
    rate_limited: t('글을 너무 빠르게 열고 있어요. 잠시 후 다시 시도해주세요.')
  };

  var PRELOAD_PX = 600; // 글 끝이 이만큼 남으면 다음 화를 불러온다

  // 시리즈 읽기 상태. loaded 는 화면에 본문이 있는 화들이다: { index, top }
  // (top 은 그 화가 시작되는 요소). posts 가 null 이면 시리즈가 아니다.
  var reading = { lookup: null, name: '', posts: null, current: 0, firstIndex: 0, loaded: [], busy: false, siteTitle: '', rated: false };

  function $(id) { return document.getElementById(id); }

  function findWork(lookup, id) {
    var found = null;
    var tags = [];
    TYPES.forEach(function (type) {
      var group = lookup[type] || {};
      Object.keys(group).forEach(function (key) {
        var posts = group[key].posts || [];
        for (var i = 0; i < posts.length; i++) {
          if (posts[i].id !== id || posts[i].link !== SOURCE_BASE + id) continue;
          if (!found) found = { work: group[key], index: i };
          // 같은 글이 여러 목록에 있으면 한 곳에만 후방주의 태그가 있어도 가린다.
          tags = tags.concat(group[key].tags || []);
          return;
        }
      });
    });
    if (found) found.tags = tags;
    return found;
  }

  function showStatus(text, buttonText, onClick, target) {
    var box = target || $('pr-status');
    box.replaceChildren();
    box.hidden = !text;
    if (!text) return;
    var p = document.createElement('p');
    p.textContent = text;
    box.appendChild(p);
    if (buttonText) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pr-btn';
      btn.textContent = buttonText;
      btn.addEventListener('click', onClick);
      box.appendChild(btn);
    }
  }

  // 다른 갤러리 글이 섞인 묶음은 리더로 열 수 있는 화만 잇는다.
  function readableAt(index) {
    var p = reading.posts && reading.posts[index];
    return p && p.link === SOURCE_BASE + p.id ? p : null;
  }

  function seriesLine(index) {
    return reading.name + ' · ' + (index + 1) + ' / ' + reading.posts.length;
  }

  function setArrow(linkId, index) {
    var a = $(linkId);
    var post = readableAt(index);
    if (post) {
      a.href = '/read?id=' + post.id;
      a.title = post.title;
      a.removeAttribute('aria-disabled');
    } else {
      a.removeAttribute('href');
      a.removeAttribute('title');
      a.setAttribute('aria-disabled', 'true');
    }
  }

  function updateBar() {
    $('pr-episode').textContent = t('{episode}화', { episode: reading.current + 1 });
    setArrow('pr-prev', reading.current - 1);
    setArrow('pr-next', reading.current + 1);
  }

  // 읽는 화가 바뀌면 바와 주소, 탭 제목을 맞춘다. 뒤로 가기가 화마다 쌓이지
  // 않도록 주소는 바꿔치기한다.
  function setCurrent(index) {
    if (index === reading.current) return;
    reading.current = index;
    var post = reading.posts[index];
    updateBar();
    // 이어 붙인 화에서 새로고침하면 그 화만 다시 열리므로 옛 스크롤 위치는 맞지 않는다.
    global.history.scrollRestoration = index === reading.firstIndex ? 'auto' : 'manual';
    global.history.replaceState(global.history.state, '', '/read?id=' + post.id);
    document.title = post.title + ' • ' + reading.siteTitle;
  }

  function onScroll() {
    var loaded = reading.loaded;
    if (!loaded.length) return;
    var last = loaded[loaded.length - 1];
    var current = loaded[0];
    var root = document.documentElement;
    loaded.forEach(function (entry) {
      if (entry.top.getBoundingClientRect().top <= global.innerHeight / 2) current = entry;
    });
    // 마지막 화가 짧으면 화면 절반까지 못 올라오므로 맨 아래에서는 마지막 화로 본다.
    if (global.scrollY > 0 && global.scrollY + global.innerHeight >= root.scrollHeight - 2) current = last;
    setCurrent(current.index);
    // 마지막으로 붙인 화를 읽고 있을 때만 그다음 화를 불러온다. 그림이 뜨기 전에는
    // 본문이 짧아서, 이 조건이 없으면 여러 화를 한꺼번에 불러오게 된다.
    if (current === last && $('pr-end').getBoundingClientRect().top <= global.innerHeight + PRELOAD_PX) loadNext(last.index + 1);
  }

  function setupSeries() {
    updateBar();
    $('pr-bar').hidden = false;
    var waiting = false;
    function schedule() {
      if (waiting) return;
      waiting = true;
      global.requestAnimationFrame(function () { waiting = false; onScroll(); });
    }
    global.addEventListener('scroll', schedule, { passive: true });
    global.addEventListener('resize', schedule);
    [['pr-prev', -1], ['pr-next', 1]].forEach(function (pair) {
      $(pair[0]).addEventListener('click', function (e) {
        // 새 탭으로 여는 클릭은 그대로 둔다
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        var index = reading.current + pair[1];
        var entry = reading.loaded.filter(function (item) { return item.index === index; })[0];
        if (!entry) return; // 화면에 없는 화는 링크로 이동한다
        e.preventDefault();
        entry.top.scrollIntoView();
      });
    });
  }

  function applySettings() {
    var s = global.ReaderSettings.get();
    document.querySelectorAll('.pr-content').forEach(function (node) {
      node.style.fontSize = s.fontSize + 'px';
      node.style.fontWeight = s.fontWeight;
      node.style.textAlign = s.align;
    });
  }

  function setupPanel() {
    var btn = $('pr-settings-btn');
    var panel = $('pr-settings-panel');
    global.ReaderSettings.renderControls(panel);
    function toggle(open) {
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    }
    btn.addEventListener('click', function () { toggle(panel.hidden); });
    document.addEventListener('click', function (e) {
      if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) toggle(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.hidden) { toggle(false); btn.focus(); }
    });
  }

  // 본문을 받아 content 에 그린다. 실패하면 status 에 이유와 다시 시도 버튼을 띄운다.
  function fetchInto(id, content, status, onDone) {
    showStatus(t('본문을 불러오는 중이에요...'), null, null, status);
    return fetch('/api/post?id=' + id)
      .then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) throw { code: data.error };
          return data;
        });
      })
      .then(function (data) {
        var blocks = global.PostReader.parse(data.html);
        if (!blocks.length) throw { code: 'no_body' };
        global.PostReader.render(content, blocks, SOURCE_BASE + id);
        showStatus('', null, null, status);
        content.hidden = false;
        applySettings();
        onDone();
      })
      .catch(function (error) {
        var known = error && ERROR_TEXT[error.code];
        showStatus(known || t('본문을 불러오지 못했어요. 디시인사이드에서 읽어 주세요.'), t('다시 시도'), function () { fetchInto(id, content, status, onDone); }, status);
      });
  }

  function loadBody(id) {
    return fetchInto(id, $('pr-content'), $('pr-status'), function () {
      $('pr-end').hidden = false;
      if (reading.rated) global.Reviews.mount($('pr-reviews'), { id: id });
      if (!reading.posts) return;
      reading.loaded.push({ index: reading.current, top: document.querySelector('.pr-head') });
      onScroll();
    });
  }

  function element(tag, className, text) {
    var node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // 다음 화를 글 끝에 이어 붙인다. 실패하면 busy 를 풀지 않아, 다시 시도 버튼을
  // 누르기 전에는 스크롤만으로 요청이 되풀이되지 않는다.
  function loadNext(index) {
    var post = readableAt(index);
    if (reading.busy || !post) return;
    var work = findWork(reading.lookup, post.id);
    if (work && global.ContentSettings.isBlocked(work.tags)) return;
    reading.busy = true;

    var section = element('section', 'pr-episode');
    var head = element('div', 'pr-head');
    var status = element('div', 'pr-status');
    var content = element('article', 'pr-content');
    status.setAttribute('role', 'status');
    content.hidden = true;
    head.appendChild(element('p', 'pr-series', seriesLine(index)));
    head.appendChild(element('h2', 'pr-title', post.title));
    section.append(head, status, content);

    // 글 끝 버튼은 마지막 화의 것이 되므로, 앞 화의 버튼은 그 화 끝에 남긴다.
    var react = $('pr-react').cloneNode(true);
    react.removeAttribute('id');
    var reactRow = element('div', 'pr-episode-end');
    reactRow.appendChild(react);
    $('pr-more').append(reactRow, section);
    $('pr-react').href = SOURCE_BASE + post.id;

    fetchInto(post.id, content, status, function () {
      reading.loaded.push({ index: index, top: section });
      reading.busy = false;
    });
  }

  // 단편은 상세 팝업 없이 바로 열리므로 태그 투표를 글 끝에 둔다.
  function showTags(lookup, id) {
    var novels = lookup.novel || {};
    Object.keys(novels).some(function (key) {
      var post = (novels[key].posts || [])[0];
      if (!post || post.id !== id) return false;
      $('pr-tags').appendChild(global.PostDetailSeries.renderTagsGroup(novels[key].tags, id));
      return true;
    });
  }

  // 평점은 문학·시리즈·명예관에만 있다. 시리즈의 어느 화든 시리즈 하나의 평점이 나온다.
  function isRated(lookup, id) {
    return Object.keys(global.Reviews.TYPES).some(function (type) {
      var group = lookup[type] || {};
      return Object.keys(group).some(function (key) {
        return (group[key].posts || []).some(function (post) { return post.id === id; });
      });
    });
  }

  function start(id, lookup, found) {
    reading.rated = isRated(lookup, id);
    if (found) {
      var posts = found.work.posts;
      var post = posts[found.index];
      $('pr-title').textContent = post.title;
      reading.siteTitle = document.title;
      document.title = post.title + ' • ' + reading.siteTitle;
      if (posts.length > 1) {
        reading.lookup = lookup;
        reading.name = found.work.name;
        reading.posts = posts;
        reading.current = reading.firstIndex = found.index;
        $('pr-series').textContent = seriesLine(found.index);
        setupSeries();
      }
      if (global.ContentSettings.isBlocked(found.tags)) {
        showStatus(t('후방주의 태그가 붙은 문학이에요') + '. ' + t('설정에서 표시를 켜야 볼 수 있어요.'), t('설정 열기'), function () {
          global.SettingsModal.open('general');
        });
        global.addEventListener('chokaguya:content-settings-change', function unlock() {
          if (global.ContentSettings.isBlocked(found.tags)) return;
          global.removeEventListener('chokaguya:content-settings-change', unlock);
          loadBody(id);
        });
        return null;
      }
    }
    return loadBody(id);
  }

  global.addEventListener('DOMContentLoaded', function () {
    var raw = new URLSearchParams(global.location.search).get('id') || '';
    setupPanel();
    global.addEventListener(global.ReaderSettings.EVENT, applySettings);

    if (!/^[1-9]\d{0,9}$/.test(raw)) {
      $('pr-source').hidden = true;
      showStatus(ERROR_TEXT.bad_id);
      return;
    }
    var id = Number(raw);
    $('pr-source').href = SOURCE_BASE + id;
    $('pr-react').href = SOURCE_BASE + id;

    var ready = global.fetchJsonCached('../data/pageData/Lookup.json').then(function (lookup) {
      showTags(lookup, id);
      return start(id, lookup, findWork(lookup, id));
    }, function () {
      // 태그를 확인할 수 없으면 후방주의 글인지 알 수 없으므로 본문을 열지 않는다.
      showStatus(t('글 정보를 불러오지 못했어요. 새로고침해 주세요.'));
    });
    global.registerLoadingTask(ready);
  });
})(window);
