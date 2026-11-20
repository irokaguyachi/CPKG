/**
 * 커맨드 검색 버튼 — 목록 페이지 툴바의 일반 검색창.
 * 평소에는 "작품 검색 [Ctrl][K]" 알약으로 접혀 있다가, 누르거나 단축키
 * (Ctrl+K, 맥은 ⌘K)를 치면 같은 자리에서 검색창으로 늘어난다. 키를 누르는
 * 동안 해당 키캡이 밝아진다. Esc 를 누르거나, 비어 있는 채로 밖을 누르면
 * 다시 접힌다. 검색어가 남아 있으면 목록이 걸러져 있다는 걸 볼 수 있도록
 * 펼친 채로 둔다.
 *
 * designbookmark.com 의 Command button(React + motion, MIT)을 그대로
 * 옮겼다: 누름 스프링 520/34/질량 0.6, 펼침 스프링 300/(34 − bounce/100×20,
 * bounce 30 → 28), 내용 전환 0.18초 블러 페이드(series-toolbar.css)가
 * 원본과 같다.
 *
 * 마크업(.series-search[data-cmd-search])은 페이지 HTML 에 있고, 이 파일은
 * 그것을 찾아 동작만 붙인다. 입력칸(#series-search-input)은 그대로라서
 * gridPage.js 의 검색 필터 코드는 바뀌지 않는다.
 */
(function (global) {
  'use strict';

  var PRESS = { k: 520, c: 34, m: 0.6, rest: 0.0005 };
  var BOUNCE = 30;
  var OPEN = { k: 300, c: 34 - (Math.min(100, Math.max(0, BOUNCE)) / 100) * 20, m: 1, rest: 0.3 };

  var MODIFIERS = ['mod', 'ctrl', 'alt', 'shift'];
  var MAC = { mod: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧' };
  var PC = { mod: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' };

  function mq(q) { return global.matchMedia ? global.matchMedia(q) : { matches: false }; }
  var reduceQuery = mq('(prefers-reduced-motion: reduce)');
  var mobileQuery = mq('(max-width: 768px)');

  function readIsMac() {
    var nav = global.navigator || {};
    var p = (nav.userAgentData && nav.userAgentData.platform) || nav.platform || '';
    return /mac|iphone|ipad|ipod/i.test(p);
  }

  function parse(shortcut) {
    var parts = String(shortcut || 'mod+k').toLowerCase().split('+')
      .map(function (p) { return p.trim(); }).filter(Boolean);
    var mods = parts.filter(function (p) { return MODIFIERS.indexOf(p) !== -1; });
    var key = parts.filter(function (p) { return MODIFIERS.indexOf(p) === -1; })[0] || 'k';
    return { mods: mods, key: key };
  }

  // 물리 키로도 맞춘다: 맥에서 Option 을 누르면 e.key 가 바뀐다(Option+K → "˚").
  function isKey(e, key) {
    return (e.key || '').toLowerCase() === key || e.code === 'Key' + key.toUpperCase() || e.code === 'Digit' + key;
  }
  function isDown(m, e, mac) {
    if (m === 'mod') return mac ? e.metaKey : e.ctrlKey;
    if (m === 'ctrl') return e.ctrlKey;
    if (m === 'alt') return e.altKey;
    return e.shiftKey;
  }
  function typing(t) {
    return !!t && t.nodeType === 1 && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }

  // 질량-스프링을 rAF 로 직접 적분한다(프레임당 4번 나눠, 간격 상한 1/30초).
  function createSpring(cfg, onFrame) {
    var s = { x: 0, v: 0, t: 0 };
    var raf = 0, last = 0, onRest = null;
    function tick(now) {
      var dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      var h = dt / 4;
      for (var i = 0; i < 4; i++) {
        var a = (-cfg.k * (s.x - s.t) - cfg.c * s.v) / cfg.m;
        s.v += a * h;
        s.x += s.v * h;
      }
      var done = Math.abs(s.x - s.t) < cfg.rest && Math.abs(s.v) < cfg.rest * 20;
      if (done) { s.x = s.t; s.v = 0; }
      onFrame(s.x);
      if (done) {
        raf = 0;
        var cb = onRest; onRest = null;
        if (cb) cb();
      } else {
        raf = requestAnimationFrame(tick);
      }
    }
    s.to = function (target, cb) {
      s.t = target;
      onRest = cb || null;
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    };
    s.jump = function (x) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      s.x = s.t = x; s.v = 0;
      onFrame(x);
      var cb = onRest; onRest = null;
      if (cb) cb();
    };
    s.running = function () { return !!raf; };
    return s;
  }

  function enhance(root) {
    var trigger = root.querySelector('.cmd-search-trigger');
    var field = root.querySelector('.cmd-search-field');
    var input = field && field.querySelector('input');
    if (!trigger || !field || !input) return;

    var toolbar = root.closest('.series-toolbar');
    var row = root.closest('.series-toolbar-row');
    var sc = parse(root.getAttribute('data-shortcut'));
    var mac = readIsMac();
    var open = false;

    // ---- 키캡 글자(⌘ / Ctrl)와 스크린리더용 단축키 ----
    var modKeys = root.querySelectorAll('.cmd-search-key[data-mod]');
    Array.prototype.forEach.call(modKeys, function (el) {
      el.textContent = (mac ? MAC : PC)[el.getAttribute('data-mod')] || el.textContent;
    });
    var mainKey = root.querySelector('.cmd-search-key[data-main]');
    if (mainKey) mainKey.textContent = sc.key.length === 1 ? sc.key.toUpperCase() : sc.key;
    trigger.setAttribute('aria-keyshortcuts', sc.mods.map(function (m) {
      return m === 'mod' ? (mac ? 'Meta' : 'Control') : m.charAt(0).toUpperCase() + m.slice(1);
    }).concat(sc.key.toUpperCase()).join('+'));

    // ---- 누름: 스프링으로 0.97 까지 살짝 눌린다 ----
    var press = createSpring(PRESS, function (x) {
      root.style.transform = x === 1 ? '' : 'scale(' + x.toFixed(4) + ')';
    });
    press.jump(1);
    function setPressed(down) {
      press.to(down && !reduceQuery.matches ? 0.97 : 1);
    }

    // ---- 펼침: 폭을 스프링으로 늘이고 줄인다 ----
    var widthSpring = createSpring(OPEN, function (x) {
      root.style.width = x.toFixed(2) + 'px';
    });
    function clearInline() {
      root.style.width = '';
      root.style.flex = '';
      field.style.width = '';
      if (row) row.style.width = '';
    }

    // 검색어가 남아 있으면 목록이 걸러진 상태라 접지 않는다
    function hasContent() {
      return !!input.value;
    }

    function setOpen(next, focus) {
      if (next === open) {
        if (next && focus) input.focus({ preventScroll: true });
        return;
      }
      var from = root.offsetWidth;
      var fieldFrom = field.offsetWidth;
      open = next;

      root.classList.toggle('is-open', open);
      if (toolbar) toolbar.classList.toggle('is-search-open', open);
      trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      trigger.tabIndex = open ? -1 : 0;
      input.tabIndex = open ? 0 : -1;

      // 바뀐 상태에서의 원래 폭을 잰다
      var wasRunning = widthSpring.running();
      clearInline();
      var to = root.offsetWidth;

      if (open && focus) input.focus({ preventScroll: true });
      if (!open && document.activeElement === input) input.blur();

      if (reduceQuery.matches || Math.abs(from - to) < 1) {
        widthSpring.jump(to);
        clearInline();
      } else {
        root.style.flex = '0 0 auto';
        // 접힌 툴바는 내용 폭만큼만 있다가 펼치면 꽉 찬다 — 애니메이션
        // 동안에는 검색창을 따라 같은 스프링으로 늘고 줄게 둔다.
        if (row) row.style.width = 'auto';
        // 사라지는 검색창은 원본(popLayout)처럼 원래 폭을 지킨 채 흐려진다
        if (!open) field.style.width = fieldFrom + 'px';
        // 도중에 뒤집으면 속도를 이어받아 자연스럽게 돌아선다
        widthSpring.x = from;
        if (!wasRunning) widthSpring.v = 0;
        root.style.width = from + 'px';
        widthSpring.to(to, clearInline);
      }

      if (open) root.dispatchEvent(new CustomEvent('cmdsearch:open'));
    }

    function close() {
      setOpen(false);
    }

    // ---- 열기 ----
    trigger.addEventListener('click', function () { setOpen(true, true); });

    root.addEventListener('pointerdown', function (e) {
      if (!open && e.button === 0) setPressed(true);
    });
    root.addEventListener('pointerup', function () { setPressed(false); });
    root.addEventListener('pointerleave', function () { setPressed(false); });
    root.addEventListener('pointercancel', function () { setPressed(false); });

    // 펼친 검색창의 빈 곳을 눌러도 포커스는 입력칸에 머문다
    field.addEventListener('mousedown', function (e) {
      if (e.target === input || e.target.closest('button')) return;
      e.preventDefault();
      input.focus({ preventScroll: true });
    });

    // ---- 닫기 ----
    input.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.isComposing) return;
      if (input.value) {
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      input.blur();
      if (!hasContent()) close();
    });
    input.addEventListener('blur', function () {
      setTimeout(function () {
        if (root.contains(document.activeElement)) return;
        if (open && !hasContent()) close();
      }, 0);
    });
    document.addEventListener('pointerdown', function (e) {
      if (open && !root.contains(e.target) && !hasContent()) close();
    });

    // ---- 단축키: 누르는 동안 키캡이 밝아진다 ----
    function paintHeld(e, down) {
      Array.prototype.forEach.call(modKeys, function (el) {
        var on = !!e && isDown(el.getAttribute('data-mod'), e, mac);
        if (on) el.setAttribute('data-on', ''); else el.removeAttribute('data-on');
      });
      var keyOn = !!e && down && isKey(e, sc.key);
      if (mainKey) { if (keyOn) mainKey.setAttribute('data-on', ''); else mainKey.removeAttribute('data-on'); }
      var any = keyOn || sc.mods.some(function (m) { return !!e && isDown(m, e, mac); });
      setPressed(any);
    }
    global.addEventListener('keydown', function (e) {
      if (open) return;
      if (!sc.mods.some(function (m) { return m !== 'shift'; }) && typing(e.target)) return;
      // 화면에 안 보일 때(다른 탭으로 숨긴 페이지 등)는 건드리지 않는다
      if (!root.offsetParent) return;
      paintHeld(e, true);
      if (!e.repeat && sc.mods.every(function (m) { return isDown(m, e, mac); }) && isKey(e, sc.key)) {
        e.preventDefault();
        paintHeld(null, false);
        setOpen(true, true);
      }
    });
    global.addEventListener('keyup', function (e) { if (!open) paintHeld(e, false); });
    global.addEventListener('blur', function () { paintHeld(null, false); });

    // 모바일 ↔ 데스크톱으로 폭이 바뀌면 진행 중인 애니메이션을 정리한다
    function onMedia() {
      widthSpring.jump(root.offsetWidth);
      clearInline();
    }
    if (mobileQuery.addEventListener) mobileQuery.addEventListener('change', onMedia);

    // 처음 상태
    trigger.setAttribute('aria-expanded', 'false');
    input.tabIndex = -1;
    if (hasContent()) setOpen(true, false);
  }

  function init() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-cmd-search]'), enhance);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
