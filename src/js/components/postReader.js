/**
 * 문학 리더 본문 변환·렌더러
 * - /api/post 가 돌려준 DC 본문 HTML 은 믿을 수 없는 입력이라 innerHTML 로 넣지
 *   않는다. DOMParser 로 만든 비활성 문서에서 글자와 이미지 주소만 뽑아
 *   (toBlocks) 새 요소로 다시 그린다(render).
 * - 작가가 원문에 넣은 글자 크기·색·배경색·굵게·기울임·밑줄·취소선·가운데/오른쪽
 *   정렬은 허용한 값만 골라 옮긴다. 크기는 비율(em)로 바꿔 독자의 글자 크기
 *   설정이 함께 적용되게 한다.
 */
(function (global) {
  var BLOCK_TAGS = /^(P|DIV|LI|UL|OL|H[1-6]|BLOCKQUOTE|SECTION|ARTICLE|TABLE|TR|PRE|FIGURE|HR|CENTER)$/;
  var SKIP_TAGS = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|BUTTON|INPUT|TEXTAREA|SELECT|FORM|SVG)$/;
  var EMBED_TAGS = /^(IFRAME|AUDIO|EMBED|OBJECT)$/;
  var MAX_GAP = 3; // 빈 줄이 아무리 많아도 이만큼만 벌린다

  var BASE_PX = 16; // 원문 크기 16px 을 독자가 고른 크기의 1배로 본다
  var MIN_SCALE = 0.7;
  var MAX_SCALE = 2.5;
  var FONT_TAG_PX = [10, 13, 16, 18, 24, 32, 48]; // <font size="1"~"7">
  var KEYWORD_PX = { 'xx-small': 9, 'x-small': 10, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32 };
  var HEADING_PX = { H1: 28, H2: 24, H3: 20 };

  function safeColor(value) {
    var v = String(value || '').trim().toLowerCase();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(v) || /^rgba?\([\d\s.,%]+\)$/.test(v)) return v;
    return /^[a-z]{3,20}$/.test(v) && !/^(inherit|initial|unset|revert|transparent|currentcolor|windowtext|auto)$/.test(v) ? v : null;
  }

  // 검정에 가까운 색은 기본 글자색으로 본다. 그대로 두면 다크 모드에서 안 보인다.
  function isNearBlack(color) {
    if (color === 'black') return true;
    var rgb = null;
    var hex = /^#([0-9a-f]+)$/.exec(color);
    if (hex) {
      var h = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1];
      rgb = [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16); });
    } else if (color.indexOf('rgb') === 0 && color.indexOf('%') === -1) {
      rgb = (color.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    }
    return !!rgb && rgb.length === 3 && Math.max.apply(null, rgb) <= 60;
  }

  function sizeScale(value, inherited) {
    var v = String(value || '').trim().toLowerCase();
    var m = /^([\d.]+)(px|pt|em|rem|%)$/.exec(v);
    var scale = null;
    if (m) {
      var n = parseFloat(m[1]);
      if (m[2] === 'px') scale = n / BASE_PX;
      else if (m[2] === 'pt') scale = n * 4 / 3 / BASE_PX;
      else if (m[2] === 'rem') scale = n;
      else scale = (m[2] === '%' ? n / 100 : n) * (inherited || 1);
    } else if (Object.prototype.hasOwnProperty.call(KEYWORD_PX, v)) {
      scale = KEYWORD_PX[v] / BASE_PX;
    }
    if (!scale) return null;
    return Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale)) * 100) / 100;
  }

  // 부모에게서 물려받은 서식에 이 노드의 서식을 더한다.
  function readStyle(node, tag, parent) {
    var st = {};
    for (var key in parent) st[key] = parent[key];
    if (tag === 'B' || tag === 'STRONG' || /^H[1-6]$/.test(tag)) st.bold = true;
    if (tag === 'I' || tag === 'EM') st.italic = true;
    if (tag === 'U') st.underline = true;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') st.strike = true;
    if (tag === 'CENTER') st.align = 'center';
    if (HEADING_PX[tag]) st.size = HEADING_PX[tag] / BASE_PX;

    var css = {};
    if (tag === 'FONT') {
      css.color = node.getAttribute('color');
      var px = FONT_TAG_PX[Number(node.getAttribute('size')) - 1];
      if (px) css['font-size'] = px + 'px';
    }
    css['text-align'] = node.getAttribute('align');
    (node.getAttribute('style') || '').split(';').forEach(function (rule) {
      var i = rule.indexOf(':');
      if (i > 0) css[rule.slice(0, i).trim().toLowerCase()] = rule.slice(i + 1).replace(/!important/i, '').trim();
    });

    var color = safeColor(css.color);
    if (color) st.color = isNearBlack(color) ? undefined : color;
    var background = safeColor(css['background-color'] || css.background);
    if (background) st.background = /^(white|#fff|#ffffff|rgb\(255, ?255, ?255\)|rgba\([^)]*, ?0\))$/.test(background) ? undefined : background;
    var size = sizeScale(css['font-size'], parent.size);
    if (size) st.size = size;
    var weight = String(css['font-weight'] || '').toLowerCase();
    if (weight) st.bold = weight === 'bold' || weight === 'bolder' || Number(weight) >= 600;
    if (css['font-style']) st.italic = /italic|oblique/i.test(css['font-style']);
    var line = css['text-decoration'] || css['text-decoration-line'] || '';
    if (/underline/i.test(line)) st.underline = true;
    if (/line-through/i.test(line)) st.strike = true;
    var align = String(css['text-align'] || '').toLowerCase();
    if (align) st.align = align === 'center' || align === 'right' ? align : undefined;
    return st;
  }

  // 화면에 옮길 서식만 남긴다. 아무 서식도 없으면 null.
  function textStyle(st) {
    var out = {};
    ['color', 'background', 'bold', 'italic', 'underline', 'strike'].forEach(function (key) {
      if (st[key]) out[key] = st[key];
    });
    if (st.size && st.size !== 1) out.size = st.size;
    return Object.keys(out).length ? out : null;
  }

  // DC 이미지 서버의 https 주소만 통과시킨다. 상대 주소는 버린다.
  function safeImageUrl(raw) {
    try {
      var url = new URL(raw.indexOf('//') === 0 ? 'https:' + raw : raw);
      if (url.protocol === 'http:') url.protocol = 'https:';
      return url.protocol === 'https:' && /(^|\.)dcinside\.(com|co\.kr)$/.test(url.hostname) ? url.href : null;
    } catch (e) {
      return null;
    }
  }

  function mediaUrl(node) {
    var urls = [node.getAttribute('data-original'), node.getAttribute('data-src'), node.getAttribute('src')];
    for (var i = 0; i < node.childNodes.length; i++) {
      var child = node.childNodes[i];
      if (child.nodeType === 1 && child.nodeName.toUpperCase() === 'SOURCE') {
        urls.push(child.getAttribute('data-src'), child.getAttribute('src'));
      }
    }
    for (var j = 0; j < urls.length; j++) {
      var safe = urls[j] && safeImageUrl(urls[j]);
      if (safe) return safe;
    }
    return null;
  }

  // 디시콘(이모티콘)은 사진과 달리 글줄 안에 작게 놓는다.
  function isDccon(node, src) {
    return /dccon/i.test(node.getAttribute('class') || '') || /\/dccon\.php/i.test(src);
  }

  // DOM 노드 → [{ type: 'line', parts, gap, align? } | { type: 'img' | 'video', src, gap } | { type: 'embed', gap }]
  // parts 는 글자(문자열), 서식 있는 글자({ text, style }), 디시콘({ src, video })이 원문 순서대로 섞인 배열이다.
  // gap 은 바로 앞에 있던 빈 줄 수다.
  function toBlocks(root) {
    var blocks = [];
    var parts = []; // { text, style } 또는 { src, video }
    var lineAlign;
    var gap = 0;

    function push(block) {
      block.gap = blocks.length ? Math.min(gap, MAX_GAP) : 0;
      gap = 0;
      blocks.push(block);
    }
    function endLine(forced) {
      var line = parts;
      var align = lineAlign;
      parts = [];
      lineAlign = undefined;
      line.forEach(function (part) {
        if (part.text !== undefined) part.text = part.text.replace(/[ \t\r\n\u00a0\u200b]+/g, ' ');
      });
      // 앞뒤 공백과 빈 조각을 걷어 낸다
      while (line.length && line[0].text !== undefined) {
        line[0].text = line[0].text.replace(/^ /, '');
        if (line[0].text) break;
        line.shift();
      }
      while (line.length && line[line.length - 1].text !== undefined) {
        var last = line[line.length - 1];
        last.text = last.text.replace(/ $/, '');
        if (last.text) break;
        line.pop();
      }
      line = line.filter(function (part) { return part.text !== ''; });
      if (!line.length) {
        if (forced) gap += 1;
        return;
      }
      var block = { type: 'line', parts: line.map(function (part) {
        return part.text !== undefined && !part.style ? part.text : part;
      }) };
      if (align) block.align = align;
      push(block);
    }
    function addText(value, st) {
      var style = textStyle(st);
      var last = parts[parts.length - 1];
      if (last && last.text !== undefined && JSON.stringify(last.style) === JSON.stringify(style)) last.text += value;
      else parts.push({ text: value, style: style });
      if (value.trim()) lineAlign = st.align;
    }
    function walk(node, parentStyle) {
      if (node.nodeType === 3) { addText(node.nodeValue, parentStyle); return; }
      if (node.nodeType !== 1) return;
      var tag = node.nodeName.toUpperCase();
      if (SKIP_TAGS.test(tag)) return;
      if (tag === 'BR') { endLine(true); return; }
      if (tag === 'IMG' || tag === 'VIDEO') {
        var src = mediaUrl(node);
        var video = tag === 'VIDEO';
        if (src && isDccon(node, src)) { parts.push({ src: src, video: video }); lineAlign = parentStyle.align; return; }
        endLine(false);
        push(src ? { type: video ? 'video' : 'img', src: src } : { type: 'embed' });
        return;
      }
      if (EMBED_TAGS.test(tag)) { endLine(false); push({ type: 'embed' }); return; }
      var isBlock = BLOCK_TAGS.test(tag);
      if (isBlock) endLine(false);
      var st = readStyle(node, tag, parentStyle);
      var before = blocks.length + gap;
      for (var i = 0; i < node.childNodes.length; i++) walk(node.childNodes[i], st);
      // 내용 없는 <p>&nbsp;</p> 는 작가가 넣은 빈 줄이다.
      if (isBlock) endLine((tag === 'P' || tag === 'DIV') && blocks.length + gap === before);
    }

    for (var i = 0; i < root.childNodes.length; i++) walk(root.childNodes[i], {});
    endLine(false);
    // DC 앱이 글 끝에 자동으로 붙이는 서명
    var last = blocks[blocks.length - 1];
    if (last && last.type === 'line' && /^-\s*dc official App$/i.test(last.parts.map(function (p) { return p.text || p; }).join(''))) blocks.pop();
    return blocks;
  }

  function parse(html) {
    return toBlocks(new DOMParser().parseFromString(html, 'text/html').body);
  }

  function originalLink(url, text) {
    var a = document.createElement('a');
    a.className = 'pr-embed';
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = text;
    return a;
  }

  function styledText(part) {
    var span = document.createElement('span');
    var st = part.style;
    span.textContent = part.text;
    if (st.color) {
      span.classList.add('pr-colored');
      span.style.setProperty('--pr-color', st.color);
    }
    if (st.background) {
      span.classList.add('pr-marked');
      span.style.backgroundColor = st.background;
    }
    if (st.size) span.style.fontSize = st.size + 'em';
    if (st.bold) span.style.fontWeight = '700';
    if (st.italic) span.style.fontStyle = 'italic';
    var lines = (st.underline ? 'underline ' : '') + (st.strike ? 'line-through' : '');
    if (lines) span.style.textDecoration = lines.trim();
    return span;
  }

  // 불러오지 못하면 원문 링크로 바꾼다. 움직이는 디시콘과 움짤은 영상으로 올 때가 있다.
  function mediaElement(src, video, sourceUrl) {
    var node = document.createElement(video ? 'video' : 'img');
    if (video) {
      node.muted = true;
      node.loop = true;
      node.autoplay = true;
      node.playsInline = true;
    } else {
      node.alt = '';
      node.loading = 'lazy';
      node.referrerPolicy = 'no-referrer';
    }
    node.addEventListener('error', function () {
      node.replaceWith(originalLink(sourceUrl, global.I18n.t('디시인사이드에서 이미지 보기')));
    });
    node.src = src;
    return node;
  }

  function render(container, blocks, sourceUrl) {
    var t = global.I18n.t;
    var frag = document.createDocumentFragment();
    blocks.forEach(function (block) {
      var node;
      if (block.type === 'line') {
        node = document.createElement('p');
        node.className = 'pr-line';
        if (block.align) node.style.textAlign = block.align;
        block.parts.forEach(function (part) {
          if (typeof part === 'string') { node.appendChild(document.createTextNode(part)); return; }
          if (part.text !== undefined) { node.appendChild(styledText(part)); return; }
          var icon = mediaElement(part.src, part.video, sourceUrl);
          icon.className = 'pr-dccon';
          node.appendChild(icon);
        });
      } else if (block.type === 'img' || block.type === 'video') {
        node = document.createElement('figure');
        node.className = 'pr-figure';
        node.appendChild(mediaElement(block.src, block.type === 'video', sourceUrl));
      } else {
        node = originalLink(sourceUrl, t('디시인사이드에서 첨부 내용 보기'));
      }
      if (block.gap) node.style.marginTop = (block.gap * 1.1) + 'em';
      frag.appendChild(node);
    });
    container.replaceChildren(frag);
  }

  global.PostReader = { toBlocks: toBlocks, safeImageUrl: safeImageUrl, parse: parse, render: render };
})(window);
