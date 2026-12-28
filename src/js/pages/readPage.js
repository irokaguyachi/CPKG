/**
 * 문학 리더 페이지 (/read?id=<글 번호>)
 * - 제목·태그·이전/다음 화는 사이트 데이터(Lookup.json)에서, 본문은 열 때마다
 *   /api/post(worker/postReader.js)로 DC 원문에서 읽는다.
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

  function showStatus(text, buttonText, onClick) {
    var box = $('pr-status');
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

  function setNav(linkId, post) {
    var a = $(linkId);
    a.hidden = !post;
    if (!post) return;
    a.href = '/read?id=' + post.id;
    a.title = post.title;
  }

  function applySettings() {
    var s = global.ReaderSettings.get();
    $('pr-content').style.fontSize = s.fontSize + 'px';
    $('pr-content').style.fontWeight = s.fontWeight;
    $('pr-content').style.textAlign = s.align;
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

  function loadBody(id) {
    showStatus(t('본문을 불러오는 중이에요...'));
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
        global.PostReader.render($('pr-content'), blocks, SOURCE_BASE + id);
        showStatus('');
        $('pr-content').hidden = false;
        $('pr-end').hidden = false;
        applySettings();
      })
      .catch(function (error) {
        var known = error && ERROR_TEXT[error.code];
        showStatus(known || t('본문을 불러오지 못했어요. 디시인사이드에서 읽어 주세요.'), t('다시 시도'), function () { loadBody(id); });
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

  function start(id, found) {
    if (found) {
      var posts = found.work.posts;
      var post = posts[found.index];
      $('pr-title').textContent = post.title;
      document.title = post.title + ' • ' + document.title;
      if (posts.length > 1) {
        $('pr-series').textContent = found.work.name + ' · ' + (found.index + 1) + ' / ' + posts.length;
        // 다른 갤러리 글이 섞인 묶음은 리더로 열 수 있는 화만 잇는다.
        var near = function (step) {
          var p = posts[found.index + step];
          return p && p.link === SOURCE_BASE + p.id ? p : null;
        };
        setNav('pr-prev', near(-1));
        setNav('pr-next', near(1));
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
      return start(id, findWork(lookup, id));
    }, function () {
      // 태그를 확인할 수 없으면 후방주의 글인지 알 수 없으므로 본문을 열지 않는다.
      showStatus(t('글 정보를 불러오지 못했어요. 새로고침해 주세요.'));
    });
    global.registerLoadingTask(ready);
  });
})(window);
