/**
 * 작품 평점·리뷰 (문학·시리즈·명예관). 서버는 worker/reviewApi.js.
 * - createChip({ id, name }): 카드에 다는 "★ 4.6 (12)" 버튼. 누르면 평점 창이 열린다.
 * - open({ id, name }): 평점 창.  mount(host, { id }): 같은 내용을 페이지 안에 그린다(readPage.js).
 * - sort(items, mode, idOf): 목록 정렬. 평점이 없는 작품은 원래 순서로 뒤에 남는다.
 * - load(): 모든 작품의 평점(/api/reviews/snapshot)을 받아 화면의 버튼을 칠한다.
 *
 * id 는 글 번호다(시리즈는 첫 화). 시리즈의 한 화를 넘겨도 서버가 시리즈 평점으로 답한다.
 * 리뷰는 남이 쓴 글이므로 textContent 로만 넣고 링크로 만들지 않는다.
 */
(function (global) {
  var t = global.I18n.t;
  var API = '/api/reviews/';
  var TEXT_MAX = 500; // worker/reviewApi.js 의 TEXT_MAX 와 같아야 한다
  // "평점 높은 순"에서 모든 작품에 전체 평균 점수를 이만큼 준 것으로 친다. 한 명이 준
  // 5점이 여러 명이 준 4.8점보다 앞서지 않게 한다.
  var PRIOR_VOTES = 3;
  var TYPES = { novel: true, series: true, hof: true };
  var STAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.2l3 6.3 6.9.9-5.1 4.8 1.3 6.9L12 17.7l-6.1 3.4 1.3-6.9L2.1 9.4 9 8.5z"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(className, text, onClick) {
    var btn = el('button', className, text);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    return btn;
  }

  function personalCode() {
    var lib = global.BookmarkLibrary;
    return lib && lib.isLoggedIn() ? lib.getPersonalCode() : null;
  }

  // ---- 모든 작품의 평점 ----
  // works: { 작품 번호: [인원, 점수 합, 리뷰 수] }, aliases: { 글 번호: 시리즈 번호 }
  var snapshot = { works: {}, aliases: {} };
  var loading = null;

  function load() {
    loading = loading || fetch(API + 'snapshot')
      .then(function (r) {
        if (!r.ok) throw new Error('snapshot ' + r.status);
        return r.json();
      })
      .then(function (data) {
        snapshot = { works: data.works || {}, aliases: data.aliases || {} };
        paintChips();
      })
      .catch(function () { loading = null; }); // 평점은 부가 정보라 목록을 막지 않는다
    return loading;
  }

  function stats(id) {
    var row = snapshot.works[snapshot.aliases[id] || id];
    return row && row[0] ? { n: row[0], average: row[1] / row[0], texts: row[2] } : null;
  }

  // 방금 받은 작품 하나의 점수를 목록에도 반영한다.
  function remember(id, data) {
    var n = 0;
    var points = 0;
    data.counts.forEach(function (count, i) { n += count; points += count * (i + 1); });
    snapshot.works[data.work.id] = [n, points, data.texts];
    if (id !== data.work.id) snapshot.aliases[id] = data.work.id;
    paintChips();
  }

  function sort(items, mode, idOf) {
    var all = Object.keys(snapshot.works).map(function (id) { return snapshot.works[id]; });
    var people = all.reduce(function (sum, row) { return sum + row[0]; }, 0);
    var mean = people ? all.reduce(function (sum, row) { return sum + row[1]; }, 0) / people : 0;
    var measure = {
      score: function (s) { return (mean * PRIOR_VOTES + s.average * s.n) / (PRIOR_VOTES + s.n); },
      count: function (s) { return s.n; },
      texts: function (s) { return s.texts; }
    }[mode];
    if (!measure) return items;
    return items
      .map(function (item, i) {
        var s = stats(idOf(item));
        return { item: item, i: i, n: s ? s.n : 0, value: s ? measure(s) : -1 };
      })
      .sort(function (a, b) { return b.value - a.value || b.n - a.n || a.i - b.i; })
      .map(function (row) { return row.item; });
  }

  // ---- 카드의 평점 버튼 ----
  function paintChip(chip) {
    var s = stats(Number(chip.dataset.reviewId));
    chip.classList.toggle('is-empty', !s);
    chip.innerHTML = STAR;
    chip.appendChild(el('span', null, s ? s.average.toFixed(1) : t('평가')));
    if (s) chip.appendChild(el('span', 'review-chip-count', '(' + s.n + ')'));
    chip.setAttribute('aria-label', s
      ? t('평점 {score}점, {n}명. 평점과 리뷰 보기', { score: s.average.toFixed(1), n: s.n })
      : t('아직 평점이 없어요. 평가하기'));
  }

  function paintChips() {
    document.querySelectorAll('.review-chip').forEach(paintChip);
  }

  function createChip(work) {
    var chip = button('review-chip', null, function (e) {
      e.stopPropagation(); // 카드가 글을 여는 것을 막는다
      open(work);
    });
    chip.dataset.reviewId = work.id;
    chip.setAttribute('aria-haspopup', 'dialog');
    paintChip(chip);
    return chip;
  }

  // ---- 별 ----
  // 소수점까지 칠한 별 다섯 개
  function starRow(rating, className) {
    var row = el('span', 'review-stars' + (className ? ' ' + className : ''));
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', t('5점 만점에 {score}점', { score: Math.round(rating * 10) / 10 }));
    var full = el('span', 'review-stars-full');
    row.innerHTML = STAR + STAR + STAR + STAR + STAR;
    full.innerHTML = row.innerHTML;
    full.style.width = rating * 20 + '%';
    row.appendChild(full);
    return row;
  }

  var pickers = 0;
  function starPicker(value, onPick) {
    var set = el('fieldset', 'review-picker');
    var name = 'review-rating-' + (++pickers);
    set.appendChild(el('legend', 'review-sr', t('별점')));
    [1, 2, 3, 4, 5].forEach(function (star) {
      var label = el('label');
      var input = el('input', 'review-sr');
      input.type = 'radio';
      input.name = name;
      input.value = star;
      input.checked = star === value;
      input.setAttribute('aria-label', t('{n}점', { n: star }));
      input.addEventListener('change', function () { onPick(star); });
      label.innerHTML = STAR;
      label.insertBefore(input, label.firstChild);
      set.appendChild(label);
    });
    return set;
  }

  function dateText(ms) {
    var now = new Date();
    var date = new Date(ms);
    var options = { month: 'long', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) options.year = 'numeric';
    return date.toLocaleDateString(global.I18n.locale, options);
  }

  // ---- 서버 ----
  function post(path, body) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok) return data;
        if (res.status === 410 && global.UserData) global.UserData.handleAccountDeleted();
        throw data;
      });
    });
  }

  function errorText(error) {
    switch (error && error.error) {
      case 'banned word':
        return error.word
          ? t("욕설은 쓸 수 없어요. '{word}' 부분을 고쳐 주세요.", { word: error.word })
          : t('쓸 수 없는 단어가 들어 있어요');
      case 'review too long': return t('리뷰는 {n}자까지 쓸 수 있어요.', { n: TEXT_MAX });
      case 'profile required': return t('리뷰 글을 쓰려면 프로필이 필요해요. 별점만 남기는 건 프로필 없이도 돼요.');
      case 'account not found': return t('계정을 찾지 못했어요. 다시 로그인해 주세요');
      case 'too many requests': return t('요청이 너무 잦아요. 잠시 후 다시 시도해주세요.');
      default: return t('저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  }

  // ---- 평점 칸 ----
  // 쓰던 내용은 창을 닫았다 열어도, 로그인하느라 다시 그려도 남는다(페이지를 떠나면 사라진다).
  var drafts = {};

  // host 안에 점수, 내 평가(또는 쓰는 칸), 다른 사람의 리뷰를 그린다. onLoad(data) 는 받을 때마다 불린다.
  function mount(host, work, onLoad) {
    var root = el('section', 'review-panel');
    root.setAttribute('aria-label', t('평점과 리뷰'));
    var summary = el('div', 'review-summary');
    var mineBox = el('div', 'review-mine');
    var list = el('div', 'review-list');
    root.append(summary, mineBox, list);
    host.replaceChildren(root);

    var catalog = null;
    var mine = null;
    var editing = false;
    var busy = false;
    var seq = 0;       // 늦게 온 응답을 버린다

    function fresh(review) {
      return { rating: review ? review.rating : 0, body: review ? review.body : '', spoiler: !!(review && review.spoiler) };
    }

    function reload() {
      var ticket = ++seq;
      var ask = { id: work.id };
      if (personalCode()) ask.personalCode = personalCode();
      return Promise.all([post('get', ask), global.ProfileStore.catalog()]).then(function (results) {
        if (ticket !== seq) return;
        catalog = results[1];
        show(results[0]);
      }).catch(function () {
        if (ticket !== seq || root.classList.contains('is-ready')) return;
        summary.replaceChildren(
          el('p', 'review-note', t('평점을 불러오지 못했어요.')),
          button('review-btn', t('다시 시도'), reload)
        );
      });
    }

    function show(data) {
      root.classList.add('is-ready');
      remember(work.id, data);
      mine = data.mine;
      paintSummary(data);
      paintMine();
      list.replaceChildren();
      addItems(data);
      if (onLoad) onLoad(data);
    }

    function paintSummary(data) {
      var s = stats(data.work.id);
      if (!s) {
        summary.replaceChildren(el('p', 'review-note', t('아직 평점이 없어요. 첫 평점을 남겨 주세요!')));
        return;
      }
      var score = el('div', 'review-score');
      score.append(el('strong', null, s.average.toFixed(1)), starRow(s.average), el('span', 'review-note', t('{n}명 참여', { n: s.n })));
      var bars = el('div', 'review-bars');
      var most = Math.max.apply(null, data.counts);
      [5, 4, 3, 2, 1].forEach(function (star) {
        var count = data.counts[star - 1];
        var row = el('div', 'review-bar');
        row.setAttribute('role', 'img');
        row.setAttribute('aria-label', t('{star}점: {n}명', { star: star, n: count }));
        var track = el('span', 'review-bar-track');
        var fill = el('span');
        fill.style.width = count / most * 100 + '%';
        track.appendChild(fill);
        row.append(el('span', null, star), track, el('span', null, count));
        bars.appendChild(row);
      });
      summary.replaceChildren(score, bars);
    }

    function paintMine() {
      mineBox.replaceChildren(mine && !editing ? myReview() : form());
    }

    function myReview() {
      var card = el('article', 'review-item is-mine');
      var head = el('div', 'review-item-head');
      head.append(el('strong', null, t('내 평가')), starRow(mine.rating));
      card.appendChild(head);
      if (mine.body) card.appendChild(el('p', 'review-text', mine.body));
      if (mine.hidden) card.appendChild(el('p', 'review-note', t('관리자가 숨긴 평가예요. 다른 사람에게 보이지 않고 점수에서도 빠져요.')));
      var error = el('p', 'review-error');
      error.setAttribute('role', 'alert');
      var actions = el('div', 'review-actions');
      var remove = button('review-btn', t('평가 삭제'), function () {
        // 한 번 더 눌러야 지운다
        if (!remove.classList.contains('is-danger')) {
          remove.classList.add('is-danger');
          remove.textContent = t('정말 삭제할까요?');
          return;
        }
        send('delete', {}, remove, error);
      });
      actions.append(button('review-btn', t('수정하기'), function () {
        editing = true;
        delete drafts[work.id];
        paintMine();
      }), remove);
      card.append(actions, error);
      return card;
    }

    function form() {
      var draft = drafts[work.id] = drafts[work.id] || fresh(mine);
      var node = el('form', 'review-form');
      var area = el('textarea', 'review-input');
      area.rows = 3;
      area.maxLength = TEXT_MAX;
      area.placeholder = t('어떤 점이 좋았나요? (선택)');
      area.setAttribute('aria-label', t('리뷰'));
      area.value = draft.body;
      var count = el('span', 'review-note');
      var spoiler = el('label', 'review-spoiler-check');
      var check = el('input');
      check.type = 'checkbox';
      check.checked = draft.spoiler;
      check.addEventListener('change', function () { draft.spoiler = check.checked; });
      spoiler.append(check, t('스포일러 포함'));
      function sync() {
        draft.body = area.value;
        count.textContent = area.value.length + ' / ' + TEXT_MAX;
        spoiler.hidden = !area.value.trim();
      }
      area.addEventListener('input', sync);
      sync();

      var error = el('p', 'review-error');
      error.setAttribute('role', 'alert');
      var submit = el('button', 'review-btn is-primary', mine ? t('수정하기') : t('평가 남기기'));
      submit.type = 'submit';
      var actions = el('div', 'review-actions');
      actions.append(submit);
      if (mine) {
        actions.append(button('review-btn', t('취소'), function () {
          editing = false;
          delete drafts[work.id];
          paintMine();
        }));
      }
      actions.append(spoiler, count);
      node.append(
        starPicker(draft.rating, function (star) { draft.rating = star; error.replaceChildren(); }),
        area, actions, error,
        el('p', 'review-note', t('별점만 남기면 누가 줬는지 공개되지 않아요. 글을 쓰면 프로필 닉네임이 함께 보여요.'))
      );
      node.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!draft.rating) { error.textContent = t('별점을 골라 주세요.'); return; }
        if (personalCode()) { send('save', draft, submit, error); return; }
        global.AuthModal.requireLogin({
          reason: t('로그인하면 평점과 리뷰를 남길 수 있어요.'),
          onSuccess: function () { send('save', draft, submit, error); }
        });
      });
      return node;
    }

    function send(path, body, trigger, errorBox) {
      if (busy) return;
      busy = true;
      trigger.disabled = true;
      errorBox.replaceChildren();
      var ticket = ++seq;
      post(path, Object.assign({}, body, { id: work.id, personalCode: personalCode() })).then(function (data) {
        busy = false;
        editing = false;
        delete drafts[work.id];
        // 저장하는 사이 로그아웃 등으로 다시 읽기 시작했으면 그 결과를 쓴다
        if (ticket === seq) show(data); else reload();
      }, function (failure) {
        busy = false;
        trigger.disabled = false;
        // 로그인 직후에는 칸이 다시 그려졌을 수 있어 지금 화면의 자리에 적는다
        var box = errorBox.isConnected ? errorBox : mineBox.querySelector('.review-error');
        if (!box) return;
        box.textContent = errorText(failure);
        if (failure && failure.error === 'profile required') {
          box.append(' ', button('review-btn', t('프로필 만들기'), function () { global.SettingsModal.open('profile'); }));
        }
      });
    }

    function addItems(data) {
      data.items.forEach(function (review) { list.appendChild(item(review)); });
      if (!data.nextBefore) return;
      var more = button('review-btn review-more', t('더 보기'), function () {
        var ticket = seq;
        more.disabled = true;
        var ask = { id: work.id, before: data.nextBefore };
        if (personalCode()) ask.personalCode = personalCode();
        post('get', ask).then(function (next) {
          if (ticket !== seq) return;
          more.remove();
          addItems(next);
        }, function () { more.disabled = false; });
      });
      list.appendChild(more);
    }

    function item(review) {
      var node = el('article', 'review-item');
      var head = el('div', 'review-item-head');
      head.append(global.ProfileCard.badge(review.profile, catalog), starRow(review.rating),
        el('span', 'review-note', dateText(review.at) + (review.edited ? ' · ' + t('수정됨') : '')));
      node.appendChild(head);
      var text = el('p', 'review-text', review.body);
      if (review.spoiler) {
        text.hidden = true;
        var reveal = button('review-btn review-spoiler', t('스포일러가 있는 리뷰예요. 눌러서 보기'), function () {
          text.hidden = false;
          reveal.remove();
        });
        node.appendChild(reveal);
      }
      node.appendChild(text);
      return node;
    }

    // 로그인·로그아웃하면 "내 평가"가 달라진다. 화면에서 사라진 칸은 리스너도 거둔다.
    function onAuth() {
      if (!root.isConnected) { global.removeEventListener('chokaguya:auth-change', onAuth); return; }
      if (busy) return;
      editing = false;
      reload();
    }
    global.addEventListener('chokaguya:auth-change', onAuth);

    return reload();
  }

  // ---- 평점 창 ----
  var overlay = null;
  var lastFocus = null;
  var savedOverflow = null;

  function ensureOverlay() {
    if (overlay) return;
    overlay = el('div', 'review-overlay');
    overlay.innerHTML = '<div class="review-dialog" role="dialog" aria-modal="true" aria-labelledby="review-title">' +
      '<div class="review-head"><div><h2 id="review-title"></h2><p class="review-note"></p></div></div><div class="review-body"></div></div>';
    var closeBtn = button('review-close', null, close);
    closeBtn.innerHTML = ICON_CLOSE;
    closeBtn.setAttribute('aria-label', t('닫기'));
    overlay.querySelector('.review-head').appendChild(closeBtn);
    overlay.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target === overlay) close();
    });
    document.body.appendChild(overlay);
    // 아래에 깔린 상세창보다 먼저 Esc 를 받는다. 위에 로그인·설정창이 떠 있으면 그쪽에 맡긴다.
    global.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !overlay.classList.contains('is-open')) return;
      if (document.querySelector('.auth-overlay.is-open, .settings-overlay.is-open, .bkm-picker.is-open')) return;
      e.stopImmediatePropagation();
      close();
    }, true);
  }

  function open(work) {
    ensureOverlay();
    var wasOpen = overlay.classList.contains('is-open');
    if (!wasOpen) {
      lastFocus = document.activeElement;
      savedOverflow = [document.documentElement.style.overflow, document.body.style.overflow];
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    }
    var title = overlay.querySelector('#review-title');
    var note = overlay.querySelector('.review-head .review-note');
    title.textContent = work.name;
    note.textContent = '';
    overlay.querySelector('.review-body').scrollTop = 0;
    mount(overlay.querySelector('.review-body'), work, function (data) {
      if (!data.work.series) return;
      title.textContent = data.work.series;
      note.textContent = t('시리즈 전체에 대한 평점이에요');
    });
    overlay.classList.add('is-open');
    overlay.querySelector('.review-close').focus({ preventScroll: true });
  }

  function close() {
    if (!overlay || !overlay.classList.contains('is-open')) return;
    overlay.classList.remove('is-open');
    document.documentElement.style.overflow = savedOverflow[0];
    document.body.style.overflow = savedOverflow[1];
    if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  }

  global.Reviews = {
    TYPES: TYPES, load: load, stats: stats, sort: sort,
    createChip: createChip, open: open, close: close, mount: mount
  };
})(window);
