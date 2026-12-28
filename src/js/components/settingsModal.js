/**
 * ChoKaguya Settings Modal (통합 설정창)
 * - 사이드바에 흩어져 있던 다크모드 토글·로그인/계정 관리를 한 곳에
 *   모으고, 오디오 노벨 재생 설정(자동재생/음량)을 새로 추가한 통합 창.
 * - src/js/components/authModal.js 의 싱글턴 오버레이 패턴(document.body 에 한 번만
 *   append, 바깥클릭/Escape 로 닫힘, `.is-open` 토글)을 그대로 따르되,
 *   내부는 좌측 카테고리 레일 + 우측 상세 패널의 2단 레이아웃(Claude
 *   데스크톱 앱 설정창 참고)이었다가, 지금은 휴대폰 설정 앱처럼 카테고리
 *   목록에서 한 칸씩 파고 들어가는 Stack panel 레이아웃이다(아래 설명).
 *   auth-card 를 상속하지 않고 새 클래스를 쓴다.
 * - 계정 탭 내용은 src/js/components/auth.js 의 AuthUI.renderAccountSettings() 에
 *   위임한다 — 로그인 상태 판정/동기화 버튼 로직을 여기서 중복하지 않는다.
 */
(function (global) {
  var t = global.I18n.t;
  var overlayEl = null;

  // 처음 화면(설정 목록)에 보이는 카테고리 묶음. 순서는 예전 레일과 같고,
  // 두 개씩 둥근 그룹으로 나눠 담는다(Stack panel 의 섹션 그룹).
  var TABS = [
    { id: 'general', label: t('일반') },
    { id: 'view', label: t('보기') },
    { id: 'reader', label: t('문학 설정') },
    { id: 'profile', label: t('프로필') },
    { id: 'account', label: t('계정') },
    { id: 'audio', label: t('오디오 문학') },
    { id: 'info', label: t('정보') }
  ];
  var ROOT_GROUPS = [['general', 'view', 'reader'], ['profile', 'account'], ['audio', 'info']];
  var ROOT_TITLE = t('설정');

  function tabLabel(id) {
    for (var i = 0; i < TABS.length; i++) if (TABS[i].id === id) return TABS[i].label;
    return '';
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function closeButton() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pds-close';
    btn.setAttribute('aria-label', t('닫기'));
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 4L20 20M20 4L4 20" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/></svg>';
    btn.addEventListener('click', close);
    return btn;
  }

  // ================================================================
  // Stack panel 레이아웃 (Kokonut UI "Stack panel", MIT 참고)
  // - 처음엔 카테고리 목록. 줄을 누르면 그 카테고리 화면이 오른쪽에서
  //   밀려 들어오고, 누른 줄의 글자가 헤더 제목 자리로 날아 올라간다.
  // - 아래 화면은 위 화면의 0.3 배만 움직이고(패럴랙스) 살짝 어두워진다.
  // - 뒤로: 헤더의 뒤로 버튼, Escape, 또는 화면을 오른쪽으로 쓸어 넘기기.
  // - 몸통 높이는 지금 맨 위 화면 높이를 따라 부드럽게 바뀐다.
  // 원본은 React + motion 이지만 이 사이트는 순수 JS 라서, 같은 스프링
  // 값(bounce 0, 0.42s / 0.34s / 0.38s)을 직접 계산해 그린다.
  // ================================================================
  var PUSH_MS = 420;
  var POP_MS = 340;
  var PARALLAX = 0.3;
  var POP_DISTANCE = 0.35;
  var POP_VELOCITY = 500; // px/s
  var SHADE_MAX = 0.06;

  var cardEl = null;
  var headerEl = null;
  var backBtn = null;
  var backLabel = null;
  var titleEl = null;
  var bodyEl = null;
  var topPage = null;   // { id, el, inner }
  var underPage = null; // { id, el, inner, shade }
  var stack = ['root'];
  var busy = false;
  var curX = 0;
  var resizeObs = null;

  function reducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // bounce 0 스프링(임계 감쇠). motion 의 duration 기반 스프링처럼
  // 주어진 시간 안에 거의 멈추도록 고유 진동수를 잡는다.
  function springEase(p) {
    var w = 8;
    var x = w * p;
    return p >= 1 ? 1 : 1 - (1 + x) * Math.exp(-x);
  }
  function easeOutQuint(p) { // EASE_OUT = cubic-bezier(0.23, 1, 0.32, 1) 근사
    return 1 - Math.pow(1 - p, 5);
  }

  // from → to 를 duration 동안 ease 곡선으로 그려 onUpdate 에 넘긴다.
  function tween(from, to, duration, ease, onUpdate) {
    return new Promise(function (resolve) {
      if (duration <= 0 || reducedMotion()) {
        onUpdate(to);
        resolve();
        return;
      }
      var start = null;
      function frame(now) {
        if (start === null) start = now;
        var p = Math.min(1, (now - start) / duration);
        onUpdate(from + (to - from) * ease(p));
        if (p < 1) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });
  }

  function bodyWidth() {
    return (bodyEl && bodyEl.clientWidth) || 360;
  }

  // 위 화면의 x 하나로 아래 화면 위치와 그늘 농도까지 함께 정한다 —
  // 밀어 넣기·꺼내기·손으로 쓸기가 모두 두 화면을 같이 움직이게.
  function setX(v) {
    curX = v;
    var w = bodyWidth();
    if (topPage) topPage.el.style.transform = v ? 'translateX(' + v + 'px)' : '';
    if (underPage) {
      underPage.el.style.transform = 'translateX(' + (-PARALLAX * (w - v)) + 'px)';
      underPage.shade.style.opacity = String(SHADE_MAX * Math.max(0, 1 - v / w));
    }
  }

  function buildPage(id) {
    var page = el('div', 'settings-page');
    var inner = el('div', 'settings-page-inner');
    page.appendChild(inner);
    if (id === 'root') renderRootPage(inner);
    else {
      inner.classList.add('settings-pane');
      renderTabContent(id, inner);
    }
    return { id: id, el: page, inner: inner };
  }

  function renderTabContent(tabId, pane) {
    if (tabId === 'general') renderGeneralPane(pane);
    else if (tabId === 'view') renderViewPane(pane);
    else if (tabId === 'reader') global.ReaderSettings.renderControls(pane, { full: true });
    else if (tabId === 'profile') renderProfilePane(pane);
    else if (tabId === 'account') renderAccountPane(pane);
    else if (tabId === 'audio') renderAudioPane(pane);
    else if (tabId === 'info') renderInfoPane(pane);
  }

  // 처음 화면 각 줄 오른쪽의 회색 글씨 — 지금 값을 한눈에 보이게.
  function rootDetail(id) {
    try {
      if (id === 'general') {
        var isDark = (global.ThemeManager ? global.ThemeManager.getTheme() : 'light') === 'dark';
        return (isDark ? t('다크 모드') : t('라이트 모드'));
      }
      if (id === 'view' && global.ViewSettings) {
        var vs = global.ViewSettings.get();
        if (vs.viewMode === 'list') return t('리스트');
        for (var i = 0; i < GRID_STYLE_OPTIONS.length; i++) {
          if (GRID_STYLE_OPTIONS[i].id === vs.gridStyle) return t('그리드') + ' · ' + GRID_STYLE_OPTIONS[i].label;
        }
        return t('그리드');
      }
      if (id === 'reader' && global.ReaderSettings) return global.ReaderSettings.placeLabel();
      if (id === 'account' && global.BookmarkLibrary && global.BookmarkLibrary.isLoggedIn()) {
        return t('로그인됨');
      }
      if (id === 'audio' && global.AudioSettings) {
        return Math.round(global.AudioSettings.get().volume * 100) + '%';
      }
    } catch (e) { /* 값을 못 읽어도 줄은 그대로 보인다 */ }
    return '';
  }

  var CHEVRON_RIGHT = '<svg class="settings-nav-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
  var CHEVRON_LEFT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';

  function renderRootPage(inner) {
    inner.classList.add('settings-root');
    ROOT_GROUPS.forEach(function (ids) {
      var list = el('ul', 'settings-nav-group');
      ids.forEach(function (id) {
        var li = document.createElement('li');
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'settings-nav-row';
        btn.setAttribute('data-row', id);
        var label = el('span', 'settings-nav-label', tabLabel(id));
        btn.appendChild(label);
        var detail = rootDetail(id);
        if (detail) btn.appendChild(el('span', 'settings-nav-detail', detail));
        btn.insertAdjacentHTML('beforeend', CHEVRON_RIGHT);
        btn.addEventListener('click', function () { push(id, label); });
        li.appendChild(btn);
        list.appendChild(li);
      });
      inner.appendChild(list);
    });
  }

  function titleFor(id) {
    return id === 'root' ? ROOT_TITLE : tabLabel(id);
  }

  // ---- 헤더 제목 ----
  // 밀어 넣을 땐 누른 줄의 글자 자리에서 헤더 가운데로 날아오르고,
  // 그 밖(뒤로 가기·처음 열기)엔 조금 미끄러지며 나타난다.
  function swapTitle(text, origin, direction, animate) {
    var old = titleEl;
    var next = el('span', 'settings-stack-title', text);
    headerEl.appendChild(next);
    titleEl = next;

    if (old) {
      if (!animate || reducedMotion()) {
        old.remove();
      } else {
        tween(0, 1, 180, easeOutQuint, function (p) {
          old.style.opacity = String(1 - p);
          old.style.transform = 'translateX(' + (direction * -40 * p) + 'px)';
        }).then(function () { old.remove(); });
      }
    }
    if (!animate || reducedMotion()) return;

    if (!origin) {
      tween(0, 1, 280, easeOutQuint, function (p) {
        next.style.opacity = String(p);
        next.style.transform = 'translateX(' + (direction * 24 * (1 - p)) + 'px)';
      });
      return;
    }
    var box = cardEl.getBoundingClientRect();
    var own = next.getBoundingClientRect();
    var fontSize = parseFloat(getComputedStyle(next).fontSize) || 16;
    var scale = origin.fontSize / fontSize;
    var dx = origin.left - (own.left - box.left);
    var dy = origin.top + origin.height / 2 - (own.top - box.top + own.height / 2);
    // 첫 프레임 전에 줄 위치에 놓아서 헤더에 한 번 번쩍 보이지 않게.
    next.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')';
    tween(0, 1, PUSH_MS, springEase, function (p) {
      var k = 1 - p;
      next.style.transform = 'translate(' + (dx * k) + 'px,' + (dy * k) + 'px) scale(' + (scale + (1 - scale) * p) + ')';
    });
  }

  function paintBack(animate) {
    var parentId = stack.length > 1 ? stack[stack.length - 2] : null;
    if (parentId) backLabel.textContent = titleFor(parentId);
    backBtn.classList.toggle('is-visible', !!parentId);
    backBtn.tabIndex = parentId ? 0 : -1;
    backBtn.setAttribute('aria-hidden', parentId ? 'false' : 'true');
    if (!animate) {
      backBtn.style.transition = 'none';
      void backBtn.offsetWidth;
      backBtn.style.transition = '';
    }
  }

  // 몸통 높이는 맨 위 화면 내용 높이를 따라간다(최대 높이는 CSS 가 막는다).
  function watchHeight(page) {
    if (resizeObs) resizeObs.disconnect();
    function apply() {
      if (topPage !== page) return;
      // 문학 설정은 미리보기를 옆에 두므로 카드를 넓힌다
      cardEl.classList.toggle('is-wide', page.id === 'reader');
      // 열리는 동안 카드가 scale(0.98) 이라 화면 크기를 그 배율로 되돌려 잰다.
      var scale = cardEl.offsetWidth ? cardEl.getBoundingClientRect().width / cardEl.offsetWidth : 1;
      bodyEl.style.height = Math.ceil(page.inner.getBoundingClientRect().height / (scale || 1)) + 'px';
    }
    apply();
    if (global.ResizeObserver) {
      resizeObs = new ResizeObserver(apply);
      resizeObs.observe(page.inner);
    }
  }

  function makeUnder(page) {
    page.el.classList.add('is-under');
    page.el.setAttribute('aria-hidden', 'true');
    page.el.inert = true;
    var shade = el('div', 'settings-page-shade');
    page.el.appendChild(shade);
    page.shade = shade;
    return page;
  }

  function makeTop(page) {
    page.el.classList.remove('is-under');
    page.el.removeAttribute('aria-hidden');
    page.el.inert = false;
    if (page.shade) { page.shade.remove(); page.shade = null; }
    page.el.style.transform = '';
    return page;
  }

  // 화면 쌓기를 애니메이션 없이 통째로 맞춘다(창을 처음 열 때).
  function resetStack(ids) {
    stack = ids.slice();
    bodyEl.innerHTML = '';
    underPage = null;
    var topId = stack[stack.length - 1];
    if (stack.length > 1) {
      underPage = makeUnder(buildPage(stack[stack.length - 2]));
      bodyEl.appendChild(underPage.el);
    }
    topPage = makeTop(buildPage(topId));
    topPage.el.classList.toggle('is-stacked', stack.length > 1);
    bodyEl.appendChild(topPage.el);
    setX(0);
    swapTitle(titleFor(topId), null, 1, false);
    paintBack(false);
    watchHeight(topPage);
  }

  function push(id, labelEl) {
    if (busy) return;
    var origin = null;
    if (labelEl) {
      var box = cardEl.getBoundingClientRect();
      var rect = labelEl.getBoundingClientRect();
      origin = {
        left: rect.left - box.left,
        top: rect.top - box.top,
        height: rect.height,
        fontSize: parseFloat(getComputedStyle(labelEl).fontSize) || 15
      };
    }
    busy = true;
    stack.push(id);

    if (underPage) underPage.el.remove();
    underPage = makeUnder(topPage);
    topPage = makeTop(buildPage(id));
    topPage.el.classList.add('is-stacked');
    bodyEl.appendChild(topPage.el);

    var w = bodyWidth();
    setX(w);
    swapTitle(titleFor(id), origin, 1, true);
    paintBack(true);
    watchHeight(topPage);
    tween(w, 0, PUSH_MS, springEase, setX).then(function () {
      busy = false;
      if (backBtn) backBtn.focus({ preventScroll: true });
    });
  }

  function pop() {
    if (stack.length < 2 || busy) return;
    busy = true;
    var leaving = topPage;
    var openerId = leaving.id;
    var hadFocus = cardEl.contains(document.activeElement);
    stack.pop();

    // 처음 화면은 오른쪽 회색 값(테마·보기 방식 등)이 바뀌었을 수 있으니
    // 미끄러져 돌아오기 전에 새로 그린다.
    if (underPage.id === 'root') {
      var fresh = buildPage('root');
      underPage.inner.replaceWith(fresh.inner);
      underPage.inner = fresh.inner;
    }

    swapTitle(titleFor(underPage.id), null, -1, true);
    paintBack(true);

    tween(curX, bodyWidth(), POP_MS, springEase, setX).then(function () {
      leaving.el.remove();
      topPage = makeTop(underPage);
      topPage.el.classList.toggle('is-stacked', stack.length > 1);
      underPage = null;
      if (stack.length > 1) {
        underPage = makeUnder(buildPage(stack[stack.length - 2]));
        bodyEl.insertBefore(underPage.el, topPage.el);
      }
      setX(0);
      watchHeight(topPage);
      busy = false;
      // 눌렀던 줄로 초점을 돌려준다(뒤로 버튼이 사라져도 초점이 길을 잃지 않게).
      if (hadFocus) {
        var row = topPage.el.querySelector('[data-row="' + openerId + '"]');
        if (row) row.focus({ preventScroll: true });
        else if (cardEl) cardEl.focus({ preventScroll: true });
      }
    });
  }

  // ---- 오른쪽으로 쓸어서 뒤로 ----
  // 가로로 먼저 움직인 경우에만 잡는다(세로 스크롤은 그대로). 35% 넘게
  // 끌었거나 빠르게 튕기면 꺼내고, 아니면 제자리로 돌아간다.
  function bindSwipe() {
    var drag = null;
    bodyEl.addEventListener('pointerdown', function (e) {
      if (busy || stack.length < 2 || !topPage || !topPage.el.contains(e.target)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lock: null, lastX: e.clientX, lastT: e.timeStamp, vx: 0, moved: false };
    });
    bodyEl.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x0;
      var dy = e.clientY - drag.y0;
      if (!drag.lock) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        drag.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (drag.lock === 'y') { drag = null; return; }
        try { bodyEl.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
        bodyEl.classList.add('is-dragging');
      }
      drag.moved = true;
      var dt = (e.timeStamp - drag.lastT) / 1000;
      if (dt > 0) drag.vx = (e.clientX - drag.lastX) / dt;
      drag.lastX = e.clientX;
      drag.lastT = e.timeStamp;
      setX(Math.max(0, dx));
    });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      bodyEl.classList.remove('is-dragging');
      if (!d.moved) return;
      // 끌고 난 뒤 손을 뗀 자리의 click 이 줄·버튼을 누르지 않게 한 번 막는다.
      var block = function (ev) { ev.stopPropagation(); ev.preventDefault(); };
      bodyEl.addEventListener('click', block, { capture: true, once: true });
      setTimeout(function () { bodyEl.removeEventListener('click', block, { capture: true }); }, 0);
      if (curX > bodyWidth() * POP_DISTANCE || d.vx > POP_VELOCITY) pop();
      else tween(curX, 0, PUSH_MS, springEase, setX);
    }
    bodyEl.addEventListener('pointerup', end);
    bodyEl.addEventListener('pointercancel', end);
  }

  function ensureOverlay() {
    if (overlayEl) return overlayEl;
    overlayEl = document.createElement('div');
    overlayEl.className = 'settings-overlay';
    overlayEl.addEventListener('click', function (e) {
      if (e.target === overlayEl) close();
    });
    // Escape: 안쪽 화면이면 한 칸 뒤로, 처음 화면이면 창을 닫는다.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !overlayEl.classList.contains('is-open')) return;
      if (stack.length > 1) {
        e.preventDefault();
        pop();
      } else {
        close();
      }
    });
    document.body.appendChild(overlayEl);

    cardEl = document.createElement('div');
    cardEl.className = 'settings-card';
    cardEl.tabIndex = -1;
    cardEl.setAttribute('role', 'dialog');
    cardEl.setAttribute('aria-modal', 'true');
    cardEl.setAttribute('aria-label', ROOT_TITLE);
    cardEl.addEventListener('click', function (e) { e.stopPropagation(); });

    headerEl = el('div', 'settings-stack-header');
    backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'settings-back';
    backBtn.innerHTML = CHEVRON_LEFT;
    backLabel = el('span', 'settings-back-label');
    backBtn.appendChild(backLabel);
    backBtn.addEventListener('click', pop);
    headerEl.appendChild(backBtn);
    headerEl.appendChild(closeButton());
    cardEl.appendChild(headerEl);

    bodyEl = el('div', 'settings-stack-body');
    cardEl.appendChild(bodyEl);
    bindSwipe();

    overlayEl.appendChild(cardEl);
    return overlayEl;
  }

  // ---- 일반 탭 ----
  // 예전 헤더의 다크모드 토글 버튼(theme.js, 통합 설정창으로 옮겨가며 삭제됨)과
  // 같은 아이콘·문구 — 지금 모드가 아니라 "눌렀을 때 바뀔 모드"를 보여준다
  // (다크일 땐 해 아이콘+"라이트 모드", 라이트일 땐 달 아이콘+"다크 모드").
  var SUN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';
  var MOON_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';

  function renderGeneralPane(pane) {

    pane.appendChild(languageRow());

    var row = el('div', 'settings-row');
    row.appendChild(el('p', 'settings-row-label', t('라이트 모드/다크 모드')));

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'settings-mode-btn';
    function paint() {
      var isDark = (global.ThemeManager ? global.ThemeManager.getTheme() : 'light') === 'dark';
      btn.innerHTML = (isDark ? SUN_ICON : MOON_ICON) + '<span>' + (isDark ? t('라이트 모드') : t('다크 모드')) + '</span>';
    }
    paint();
    btn.addEventListener('click', function () {
      var isDark = (global.ThemeManager ? global.ThemeManager.getTheme() : 'light') === 'dark';
      if (global.ThemeManager) global.ThemeManager.setTheme(isDark ? 'light' : 'dark', true);
      paint();
    });
    row.appendChild(btn);
    pane.appendChild(row);

    // 후방주의 모드 토글 — 켜면 후방주의(성인) 태그 문학이 보이고 번역 사진
    // 검열(흐림·주의 게이트)도 풀린다. 오디오 탭의 자동재생 토글과 같은
    // .settings-toggle 마크업/스타일을 그대로 쓴다. 기본 OFF(ContentSettings
    // 참고) — 국내 법적 리스크와, 원치 않는 방문자가 성인 콘텐츠를 갑자기
    // 마주치는 상황을 막기 위함.
    var matureRow = el('div', 'settings-row');
    var matureText = el('div', 'settings-row-text');
    matureText.appendChild(el('p', 'settings-row-label', t('🔞 후방주의 모드')));
    matureText.appendChild(el('p', 'settings-row-desc', t('후방주의 태그 문학을 노출하고 번역 사진 검열을 해제합니다')));
    matureRow.appendChild(matureText);

    var matureToggle = document.createElement('button');
    matureToggle.type = 'button';
    var showMature = global.ContentSettings ? global.ContentSettings.get().showMature : false;
    matureToggle.className = 'settings-toggle' + (showMature ? ' is-on' : '');
    matureToggle.setAttribute('role', 'switch');
    matureToggle.setAttribute('aria-checked', String(showMature));
    matureToggle.innerHTML = '<span class="settings-toggle-knob"></span>';
    matureToggle.addEventListener('click', function () {
      var next = !matureToggle.classList.contains('is-on');
      matureToggle.classList.toggle('is-on', next);
      matureToggle.setAttribute('aria-checked', String(next));
      if (global.ContentSettings) global.ContentSettings.setShowMature(next);
    });
    matureRow.appendChild(matureToggle);
    pane.appendChild(matureRow);
  }

  // 사이트 UI 언어 선택. 언어를 바꾸면 I18n.setLanguage() 가 사전을 받아
  // 저장한 뒤 페이지를 새로고침한다(이미 그려진 문구를 전부 다시 그리는
  // 것보다 확실하다). 라벨에 영어를 함께 적어 한국어를 못 읽는 방문자도
  // 이 줄을 찾을 수 있게 한다.
  function languageRow() {
    var row = el('div', 'settings-row settings-lang-row');
    row.appendChild(el('p', 'settings-row-label', t('🌐 언어 · Language')));

    var group = el('div', 'settings-lang-group');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', 'Language');
    var i18n = global.I18n;
    i18n.LANGUAGES.forEach(function (lang) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isCurrent = lang.code === i18n.lang;
      btn.className = 'settings-mode-btn settings-lang-btn' + (isCurrent ? ' is-active' : '');
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(isCurrent));
      btn.setAttribute('lang', lang.htmlLang);
      btn.textContent = lang.label;
      btn.addEventListener('click', function () {
        if (lang.code === i18n.lang || group.classList.contains('is-busy')) return;
        group.classList.add('is-busy');
        i18n.setLanguage(lang.code).catch(function () {
          group.classList.remove('is-busy');
        });
      });
      group.appendChild(btn);
    });
    row.appendChild(group);
    return row;
  }

  // ---- 보기 탭 ----
  // 문학·시리즈·명예관·공식 목록의 보기 방식(그리드/리스트)과 그리드 카드
  // 모양을 고른다. 값은 viewSettings.js 가 저장하고, 이미 열려 있는 목록은
  // 이벤트를 받아 곧바로 다시 그린다. 고르기 전에 모양을 짐작할 수 있도록
  // 각 선택지에 작은 예시 그림(.svp-*)을 붙인다 — 예시는 실제 카드 CSS 를
  // 쓰지 않는 도식이라 카드 CSS 가 없는 페이지에서 설정창을 열어도 깨지지
  // 않는다.
  var VIEW_MODE_OPTIONS = [
    { id: 'grid', label: t('그리드'), desc: t('그림을 크게 보며 고르기 좋아요') },
    { id: 'list', label: t('리스트'), desc: t('게시판처럼 한 줄씩 빠르게 훑어봐요') }
  ];
  var GRID_STYLE_OPTIONS = [
    { id: 'classic', label: t('기본'), desc: t('가로 배너 그림 아래에 제목과 태그') },
    { id: 'cover', label: t('표지형'), desc: t('책 표지처럼 그림 위에 제목') },
    { id: 'magazine', label: t('매거진형'), desc: t('정사각형 그림 아래에 두 줄 제목') },
    { id: 'compact', label: t('컴팩트'), desc: t('작은 그림 옆에 제목, 가장 많이 보여요') }
  ];
  // 예시 그림 속 썸네일 색 — tags.css 의 태그 색(--tag-glow-*) 몇 가지를 빌린다.
  var PREVIEW_TINTS = ['235, 105, 145', '105, 140, 225', '70, 185, 175', '225, 185, 50'];

  function previewFigure(kind) {
    var fig = el('div', 'svp svp-' + kind);
    fig.setAttribute('aria-hidden', 'true');
    var count = kind === 'list' || kind === 'compact' ? 3 : (kind === 'classic' ? 2 : 3);
    for (var i = 0; i < count; i++) {
      var item = el('span', 'svp-item');
      var img = el('span', 'svp-img');
      img.style.setProperty('--svp-tint', PREVIEW_TINTS[i % PREVIEW_TINTS.length]);
      item.appendChild(img);
      var text = el('span', 'svp-text');
      text.appendChild(el('span', 'svp-line svp-line-title'));
      text.appendChild(el('span', 'svp-line'));
      item.appendChild(text);
      fig.appendChild(item);
    }
    return fig;
  }

  function optionGroup(label, options, current, onPick, kindOf) {
    var group = el('div', 'settings-view-options');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', label);
    var buttons = [];
    options.forEach(function (opt) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'settings-view-option';
      btn.setAttribute('role', 'radio');
      btn.appendChild(previewFigure(kindOf(opt.id)));
      var text = el('span', 'settings-view-option-text');
      text.appendChild(el('span', 'settings-view-option-label', opt.label));
      text.appendChild(el('span', 'settings-view-option-desc', opt.desc));
      btn.appendChild(text);
      btn.addEventListener('click', function () {
        paint(opt.id);
        onPick(opt.id);
      });
      buttons.push({ id: opt.id, btn: btn });
      group.appendChild(btn);
    });
    function paint(id) {
      buttons.forEach(function (b) {
        var on = b.id === id;
        b.btn.classList.toggle('is-active', on);
        b.btn.setAttribute('aria-checked', String(on));
      });
    }
    paint(current);
    return { el: group, paint: paint };
  }

  function renderViewPane(pane) {
    var VS = global.ViewSettings;
    if (!VS) {
      pane.appendChild(el('p', 'settings-desc', t('이 페이지에서는 보기 설정을 바꿀 수 없어요.')));
      return;
    }
    var state = VS.get();

    pane.appendChild(el('p', 'settings-field-label', t('목록 보기 방식')));
    var modeGroup = optionGroup(t('목록 보기 방식'), VIEW_MODE_OPTIONS, state.viewMode, function (id) {
      VS.setViewMode(id);
    }, function (id) { return id === 'list' ? 'list' : VS.getGridStyle(); });
    pane.appendChild(modeGroup.el);

    pane.appendChild(el('p', 'settings-field-label', t('그리드 카드 모양')));
    var styleGroup = optionGroup(t('그리드 카드 모양'), GRID_STYLE_OPTIONS, state.gridStyle, function (id) {
      VS.setGridStyle(id);
      // 카드 모양을 고르는 건 그리드로 보겠다는 뜻이므로 보기 방식도 맞춘다.
      VS.setViewMode('grid');
    }, function (id) { return id; });
    styleGroup.el.classList.add('is-grid-styles');
    pane.appendChild(styleGroup.el);

    pane.appendChild(el('p', 'settings-stat-note', t('작가 이름은 앞 두 글자만 보여 줍니다. 툴바의 보기 전환 버튼으로 바꾼 값도 여기에 함께 저장됩니다.')));

    // 툴바 버튼이나 카드 모양 선택으로 값이 바뀌면 이 탭의 선택 표시와
    // 그리드 예시 그림을 다시 맞춘다. 탭이 닫혀 노드가 치워지면 스스로 뗀다.
    function onChange(e) {
      if (!pane.contains(modeGroup.el)) {
        global.removeEventListener('chokaguya:view-settings-change', onChange);
        return;
      }
      var next = e.detail || VS.get();
      modeGroup.paint(next.viewMode);
      styleGroup.paint(next.gridStyle);
      var gridBtn = modeGroup.el.querySelector('.settings-view-option');
      var oldFig = gridBtn && gridBtn.querySelector('.svp');
      if (oldFig) gridBtn.replaceChild(previewFigure(next.gridStyle), oldFig);
    }
    global.addEventListener('chokaguya:view-settings-change', onChange);
  }

  // ---- 계정 탭 ----
  function renderAccountPane(pane) {
    var container = el('div', 'settings-account-container');
    pane.appendChild(container);
    if (global.AuthUI) global.AuthUI.renderAccountSettings(container);
  }

  // ---- 프로필 탭 ----
  // 내용은 src/js/components/profileEditor.js 가 그린다(계정 탭을 auth.js 에 맡기는 것과 같다).
  function renderProfilePane(pane) {
    // 코드만 있는 계정이고 마감 전이면 맨 위에 안내 문구 + [아이디 만들기] (아니면 스스로 숨는다)
    if (global.LoginIdModal && global.BookmarkLibrary && global.BookmarkLibrary.isLoggedIn()) global.LoginIdModal.mountNotice(pane);
    var container = el('div', 'profile-editor');
    pane.appendChild(container);
    if (global.ProfileEditor) global.ProfileEditor.render(container);
  }

  // ---- 오디오 문학 탭 ----
  // 일반 탭과 같은 "왼쪽 라벨 / 오른쪽 컨트롤 + 아래 구분선" 행 구조
  // (.settings-row)를 그대로 쓴다.
  function renderAudioPane(pane) {

    var settings = global.AudioSettings ? global.AudioSettings.get() : { autoplay: true, volume: 1 };

    var autoplayRow = el('div', 'settings-row');
    var autoplayText = el('div', 'settings-row-text');
    autoplayText.appendChild(el('p', 'settings-row-label', t('자동재생')));
    autoplayText.appendChild(el('p', 'settings-row-desc', t('스크롤로 구간에 들어오면 배경음악을 자동으로 재생')));
    autoplayRow.appendChild(autoplayText);

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'settings-toggle' + (settings.autoplay ? ' is-on' : '');
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', String(settings.autoplay));
    toggle.innerHTML = '<span class="settings-toggle-knob"></span>';
    toggle.addEventListener('click', function () {
      var next = !toggle.classList.contains('is-on');
      toggle.classList.toggle('is-on', next);
      toggle.setAttribute('aria-checked', String(next));
      if (global.AudioSettings) global.AudioSettings.setAutoplay(next);
    });
    autoplayRow.appendChild(toggle);
    pane.appendChild(autoplayRow);

    var volumeRow = el('div', 'settings-row');
    volumeRow.appendChild(el('p', 'settings-row-label', t('음량')));

    var volumeControl = el('div', 'settings-volume-control');
    var slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '1';
    slider.step = '0.05';
    slider.value = String(settings.volume);
    slider.className = 'settings-slider';
    var volumeLabel = el('span', 'settings-slider-value', Math.round(settings.volume * 100) + '%');
    slider.addEventListener('input', function () {
      var v = parseFloat(slider.value);
      volumeLabel.textContent = Math.round(v * 100) + '%';
      if (global.AudioSettings) global.AudioSettings.setVolume(v);
    });
    volumeControl.appendChild(slider);
    volumeControl.appendChild(volumeLabel);
    volumeRow.appendChild(volumeControl);
    pane.appendChild(volumeRow);
  }

  // ---- 정보 탭 ----
  // 저장소 루트의 CurrentStats.md(에이전트용 상세 수집 기록)를 사용자가 볼
  // 만한 수치만 추려 src/data/config/CollectionStats.json 에 옮겨 두고, 그
  // JSON을 읽어 보여준다. 크롤링 후 CurrentStats.md 를 갱신할 때 이 JSON도
  // 같이 고친다(.agent/rules/crawling.md 5번).
  var STATS_URL = '../data/config/CollectionStats.json';
  var DC_POST_URL = 'https://gall.dcinside.com/mgallery/board/view/?id=chokaguyahime&no=';

  function formatCount(n) {
    return Number(n || 0).toLocaleString(global.I18n.locale);
  }

  // 글자 수는 자릿수가 커서 그대로 쓰면 타일에 안 들어간다 — 만 단위로 줄인다.
  // 영어에는 만 단위가 없으므로 천(k)·백만(M) 단위로 줄인다.
  function formatChars(n) {
    n = Number(n || 0);
    if (global.I18n.lang === 'en') {
      if (n < 1000) return { value: formatCount(n), unit: 'chars' };
      if (n < 1000000) return { value: formatCount(Math.round(n / 1000)), unit: 'k chars' };
      return { value: (n / 1000000).toFixed(1), unit: 'M chars' };
    }
    if (n < 10000) return { value: formatCount(n), unit: t('자') };
    return { value: formatCount(Math.round(n / 10000)), unit: t('만 자') };
  }

  function statTile(label, value, unit, sub) {
    var tile = el('div', 'settings-stat');
    tile.appendChild(el('p', 'settings-stat-label', label));
    var valueEl = el('p', 'settings-stat-value', value);
    valueEl.appendChild(el('span', 'settings-stat-unit', unit));
    tile.appendChild(valueEl);
    if (sub) tile.appendChild(el('p', 'settings-stat-sub', sub));
    return tile;
  }

  function lastPostRow(post) {
    var row = el('div', 'settings-row');
    var text = el('div', 'settings-row-text');
    text.appendChild(el('p', 'settings-row-label', t('마지막으로 수집한 글')));
    var desc = el('p', 'settings-row-desc');
    var link = el('a', 'settings-stat-link', t('{n}번', { n: formatCount(post.id) }) + ' · ' + post.title);
    link.href = DC_POST_URL + post.id;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    desc.appendChild(link);
    text.appendChild(desc);
    row.appendChild(text);
    return row;
  }

  function renderInfoContent(box, stats) {
    var lit = stats.literature || {};
    var tr = stats.translation || {};

    if (stats.updatedAt) {
      box.appendChild(el('p', 'settings-desc', t('{date} 기준 · 갤러리 글을 주기적으로 모아 반영하므로 최근 글은 다음 수집 때 추가됩니다.', { date: stats.updatedAt })));
    }

    box.appendChild(el('p', 'settings-field-label', t('문학')));
    var litGrid = el('div', 'settings-stat-grid');
    var litChars = formatChars(lit.chars);
    litGrid.appendChild(statTile(t('작품'), formatCount(lit.posts), t('편')));
    litGrid.appendChild(statTile(t('작가'), formatCount(lit.authors), t('명')));
    litGrid.appendChild(statTile(t('글자 수'), litChars.value, litChars.unit));
    litGrid.appendChild(statTile(t('시리즈'), formatCount(lit.series), t('개'), lit.seriesEpisodes ? t('총 {n}화', { n: formatCount(lit.seriesEpisodes) }) : ''));
    litGrid.appendChild(statTile(t('대회 출품작'), formatCount(lit.contest), t('편')));
    litGrid.appendChild(statTile(t('명예관'), formatCount(lit.hof), t('편')));
    box.appendChild(litGrid);
    if (lit.lastPost) box.appendChild(lastPostRow(lit.lastPost));

    box.appendChild(el('p', 'settings-field-label', t('번역')));
    var trGrid = el('div', 'settings-stat-grid');
    var trChars = formatChars(tr.chars);
    trGrid.appendChild(statTile(t('번역글'), formatCount(tr.posts), t('편')));
    trGrid.appendChild(statTile(t('역자'), formatCount(tr.translators), t('명')));
    trGrid.appendChild(statTile(t('글자 수'), trChars.value, trChars.unit));
    box.appendChild(trGrid);
    if (tr.lastPost) box.appendChild(lastPostRow(tr.lastPost));

    box.appendChild(el('p', 'settings-stat-note', t('끌올·잡담·소재 요청처럼 작품이 아닌 글은 집계에서 뺐고, 여러 곳에 함께 실린 글은 한 번만 셌습니다.')));
  }

  function renderInfoPane(pane) {
    var box = el('div', 'settings-info');
    box.appendChild(el('p', 'settings-desc', t('수집 현황을 불러오는 중…')));
    pane.appendChild(box);

    var load = global.fetchJsonCached
      ? global.fetchJsonCached(STATS_URL)
      : fetch(STATS_URL).then(function (r) { return r.json(); });
    load.then(function (stats) {
      // 불러오는 사이 다른 탭으로 옮겨 갔으면 이미 치워진 노드라 건드리지 않는다.
      if (!box.isConnected) return;
      box.innerHTML = '';
      renderInfoContent(box, stats || {});
    }).catch(function () {
      if (!box.isConnected) return;
      box.innerHTML = '';
      box.appendChild(el('p', 'settings-desc', t('수집 현황을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.')));
    });
  }

  // open() → 카테고리 목록부터. open('profile') 처럼 카테고리를 주면 그
  // 화면을 바로 열되, 뒤로 버튼으로 목록에 돌아갈 수 있게 아래에 깔아 둔다.
  function open(tabId) {
    ensureOverlay();
    busy = false;
    var valid = tabId && tabLabel(tabId);
    overlayEl.classList.add('is-open');
    resetStack(valid ? ['root', tabId] : ['root']);
  }

  function close() {
    if (overlayEl) overlayEl.classList.remove('is-open');
  }

  function init() {
    document.querySelectorAll('[data-settings-trigger]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        open();
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.SettingsModal = { open: open, close: close };
})(window);
