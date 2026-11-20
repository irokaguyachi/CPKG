/**
 * 검색창 안 태그 칩 — 고른 태그가 검색창 왼쪽에 칩으로 튀어나오고, x 를
 * 누르면 폭이 줄어들며 사라지고 뒤 칩들이 저절로 당겨진다.
 * designbookmark.com 의 Tag Input 모션을 그대로 옮겼다: 스프링 값
 * (폭 340/26, 크기 420/16, 투명도 300/26), 프레임당 4번 나눠 적분,
 * 프레임 간격 상한 1/30초가 원본과 같다.
 *
 *   var chips = TagChipInput.create({ host, before, onRemove, decorate });
 *   chips.sync(['로맨스', '일상']);   // 현재 고른 태그 목록에 맞춰 넣고 뺀다
 */
(function (global) {
  'use strict';

  var reduce = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function S(x, k, c) { return { x: x, v: 0, t: x, k: k, c: reduce ? 2 * Math.sqrt(k) : c }; }
  function step(s, dt) {
    var a = -s.k * (s.x - s.t) - s.c * s.v;
    s.v += a * dt;
    s.x += s.v * dt;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function settled(s) { return Math.abs(s.x - s.t) < 0.001 && Math.abs(s.v) < 0.001; }

  var X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
  var GAP = 6; // .ssc-chips 의 gap 과 같아야 사라지는 칩 뒤 칩이 끝까지 당겨진다

  function create(opts) {
    var host = opts.host;
    var row = document.createElement('span');
    row.className = 'ssc-chips';
    host.insertBefore(row, opts.before || null);

    var chips = [];
    var raf = 0, last = 0;

    function tick(now) {
      var dt = Math.min((now - last) / 1000, 1 / 30); last = now;
      var sub = dt / 4;
      for (var k = 0; k < 4; k++) chips.forEach(function (c) { step(c.w, sub); step(c.s, sub); step(c.o, sub); });
      var moving = false;
      chips.forEach(function (c) {
        c.el.style.width = Math.max(0, c.w.x).toFixed(2) + 'px';
        c.el.style.marginRight = c.dead ? (-GAP * (1 - (c.full ? clamp(c.w.x / c.full, 0, 1) : 0))).toFixed(2) + 'px' : '';
        c.el.style.opacity = clamp(c.o.x, 0, 1).toFixed(3);
        c.el.style.transform = 'scale(' + c.s.x.toFixed(4) + ')';
        if (!(settled(c.w) && settled(c.s) && settled(c.o))) moving = true;
      });
      // 다 사라진 칩은 DOM 에서 뗀다(원본의 0.45초 타이머 대신 스프링이 멈출 때)
      chips = chips.filter(function (c) {
        if (c.dead && c.w.x <= 0.5 && c.o.x <= 0.02) { c.el.remove(); return false; }
        return true;
      });
      if (!chips.length) row.classList.add('is-empty');
      raf = moving ? requestAnimationFrame(tick) : 0;
    }
    function kick() {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }

    function add(tag, instant) {
      var el = document.createElement('span');
      el.className = 'ssc-chip';
      el.dataset.tag = tag;
      var inn = document.createElement('span');
      inn.className = 'ssc-in';
      if (opts.decorate) opts.decorate(inn, tag);
      var label = document.createElement('span');
      label.textContent = tag;
      inn.appendChild(label);
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'ssc-x';
      x.setAttribute('aria-label', (opts.removeLabel || '태그 빼기') + ': ' + tag);
      x.innerHTML = X_ICON;
      inn.appendChild(x);
      el.appendChild(inn);
      row.appendChild(el);

      var full = inn.offsetWidth;
      var c = {
        tag: tag, el: el, full: full, dead: false,
        w: S(instant ? full : 0, 340, 26),
        s: S(instant ? 1 : 0.5, 420, 16),
        o: S(instant ? 1 : 0, 300, 26)
      };
      c.w.t = full; c.s.t = 1; c.o.t = 1;
      x.addEventListener('click', function (e) {
        // 검색창 <label> 이 클릭을 입력칸 포커스로 넘기지 않도록 막는다
        e.preventDefault();
        e.stopPropagation();
        if (opts.onRemove) opts.onRemove(tag);
      });
      chips.push(c);
      // 새 칩이 보이도록 칩 줄을 끝까지 민다
      row.scrollLeft = row.scrollWidth;
    }

    function remove(c) {
      if (!c || c.dead) return;
      c.dead = true;
      c.w.t = 0; c.o.t = 0; c.s.t = 0.6;
      var btn = c.el.querySelector('button');
      if (btn) btn.disabled = true;
    }

    // 고른 태그 목록에 맞춰 칩을 넣고 뺀다. instant 면 애니메이션 없이 바로.
    function sync(tags, instant) {
      var want = {};
      tags.forEach(function (t) { want[t] = true; });
      chips.forEach(function (c) {
        if (c.dead) return;
        if (!want[c.tag]) { if (instant) { c.el.remove(); c.dead = true; c.gone = true; } else remove(c); }
      });
      chips = chips.filter(function (c) { return !c.gone; });
      // 칩 폭을 재기 전에 줄을 먼저 보이게 해야 한다(숨김 상태면 폭이 0).
      // 비울 때는 빠지는 칩 애니메이션이 끝까지 보이도록 tick 이 숨긴다.
      if (tags.length) row.classList.remove('is-empty');
      tags.forEach(function (t) {
        var live = chips.some(function (c) { return !c.dead && c.tag === t; });
        if (!live) add(t, instant);
      });
      kick();
    }

    // Backspace 로 지울 마지막 칩
    function lastTag() {
      for (var i = chips.length - 1; i >= 0; i--) if (!chips[i].dead) return chips[i].tag;
      return null;
    }

    // 칩 줄이 숨겨진 채로(모바일 접힌 툴바) 만든 칩은 폭을 0 으로 쟀으므로,
    // 다시 보일 때 폭을 새로 잰다.
    function refresh() {
      chips.forEach(function (c) {
        if (c.dead || c.full) return;
        c.full = c.el.firstChild.offsetWidth;
        c.w.t = c.full;
      });
      kick();
    }

    row.classList.add('is-empty');
    return { sync: sync, lastTag: lastTag, refresh: refresh, el: row };
  }

  global.TagChipInput = { create: create };
})(window);
