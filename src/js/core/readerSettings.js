/**
 * ChoKaguya Reader Settings (문학 설정)
 * - 문학을 읽을 곳(이 사이트 / 디시인사이드), 글자 크기, 글자 굵기, 정렬을
 *   localStorage 에 저장한다. 리더의 '가' 버튼과 설정창의 문학 설정 탭이
 *   renderControls() 로 같은 조절 화면을 쓴다. 읽을 곳과 미리보기는 설정창과
 *   첫 접속 팝업에만 나온다.
 * - 읽을 곳을 아직 고르지 않았으면 첫 접속 팝업(readPlaceModal.js)이 묻는다.
 * - 값이 바뀌면 'chokaguya:reader-settings-change' 를 쏴서 열려 있는 본문에
 *   바로 반영한다.
 */
(function (global) {
  var t = global.I18n.t;
  var KEY = 'chokaguya_reader_settings';
  var EVENT = 'chokaguya:reader-settings-change';
  var MIN_SIZE = 14;
  var MAX_SIZE = 28;
  var PLACES = [
    { id: 'site', label: t('이 사이트') },
    { id: 'dc', label: t('디시인사이드') }
  ];
  var WEIGHTS = [
    { id: 300, label: t('얇게') },
    { id: 400, label: t('보통') },
    { id: 600, label: t('굵게') }
  ];
  var ALIGNS = [
    { id: 'left', label: t('왼쪽') },
    { id: 'justify', label: t('양쪽') },
    { id: 'center', label: t('가운데') }
  ];
  var DEFAULTS = { place: 'site', fontSize: 18, fontWeight: 400, align: 'left' };

  function has(options, id) {
    return options.some(function (o) { return o.id === id; });
  }

  function readRaw() {
    try { return JSON.parse(global.localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }

  function normalize(raw) {
    var size = Math.round(Number(raw.fontSize));
    return {
      place: has(PLACES, raw.place) ? raw.place : DEFAULTS.place,
      fontSize: size >= MIN_SIZE && size <= MAX_SIZE ? size : DEFAULTS.fontSize,
      fontWeight: has(WEIGHTS, raw.fontWeight) ? raw.fontWeight : DEFAULTS.fontWeight,
      align: has(ALIGNS, raw.align) ? raw.align : DEFAULTS.align
    };
  }

  function get() { return normalize(readRaw()); }

  // 읽을 곳을 직접 고른 적이 있는지 — 없으면 첫 접속 팝업을 띄운다.
  function hasChosenPlace() { return has(PLACES, readRaw().place); }

  // 고르지 않은 place 는 저장하지 않는다. 글자 크기만 바꿨는데 읽을 곳까지
  // 고른 것으로 남으면 첫 접속 팝업이 안 뜬다.
  function set(patch) {
    var raw = readRaw();
    for (var key in patch) raw[key] = patch[key];
    var next = normalize(raw);
    var stored = { fontSize: next.fontSize, fontWeight: next.fontWeight, align: next.align };
    if (has(PLACES, raw.place)) stored.place = raw.place;
    try { global.localStorage.setItem(KEY, JSON.stringify(stored)); } catch (e) {}
    global.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(text, label, onClick) {
    var btn = el('button', 'reader-control-btn', text);
    btn.type = 'button';
    if (label) btn.setAttribute('aria-label', label);
    btn.addEventListener('click', onClick);
    return btn;
  }

  function row(label, control) {
    var node = el('div', 'settings-row');
    node.appendChild(el('p', 'settings-row-label', label));
    node.appendChild(control);
    return node;
  }

  // 지금 설정으로 본문이 어떻게 보이는지 보여주는 예시. 줄 간격은 리더 본문과 같다.
  function previewBox(painters) {
    var box = el('div', 'reader-preview');
    var caption = el('p', 'reader-preview-caption');
    caption.setAttribute('aria-live', 'polite');
    var sample = el('div', 'reader-preview-text');
    [
      t('달이 유난히 밝은 밤이었다.'),
      t('창문을 열자 서늘한 바람이 방 안으로 들어왔다. 멀리서 누군가 흥얼거리는 노랫소리가 들렸다.'),
      t('“아직 안 자고 있었어?”'),
      t('익숙한 목소리에 나는 고개를 들었다. 달빛 아래에서 그 애가 손을 흔들고 있었다.')
    ].forEach(function (line) { sample.appendChild(el('p', '', line)); });
    box.appendChild(caption);
    box.appendChild(sample);
    painters.push(function (state) {
      var onSite = state.place === 'site';
      caption.textContent = onSite ? t('문학이 이렇게 보입니다') : t('작품을 누르면 디시인사이드 글이 새 탭으로 열려요.');
      box.classList.toggle('is-off', !onSite);
      sample.style.fontSize = state.fontSize + 'px';
      sample.style.fontWeight = state.fontWeight;
      sample.style.textAlign = state.align;
    });
    return box;
  }

  // opts.full: 읽을 곳 선택과 미리보기까지 그린다(설정창, 첫 접속 팝업)
  function renderControls(container, opts) {
    var root = el('div', 'reader-controls');
    var top = root;
    var painters = [];

    function choice(label, key, options) {
      var box = el('div', 'reader-control-group');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', label);
      options.forEach(function (option) {
        var btn = button(option.label, null, function () {
          var patch = {};
          patch[key] = option.id;
          set(patch);
        });
        box.appendChild(btn);
        painters.push(function (state) {
          var on = state[key] === option.id;
          btn.classList.toggle('is-active', on);
          btn.setAttribute('aria-pressed', String(on));
        });
      });
      root.appendChild(row(label, box));
    }

    if (opts && opts.full) choice(t('문학 읽을 곳'), 'place', PLACES);

    var sizeBox = el('div', 'reader-control-group');
    var sizeValue = el('span', 'reader-control-value');
    sizeValue.setAttribute('aria-live', 'polite');
    var smaller = button('−', t('글자 작게'), function () { set({ fontSize: get().fontSize - 1 }); });
    var bigger = button('+', t('글자 크게'), function () { set({ fontSize: get().fontSize + 1 }); });
    sizeBox.appendChild(smaller);
    sizeBox.appendChild(sizeValue);
    sizeBox.appendChild(bigger);
    painters.push(function (state) {
      sizeValue.textContent = state.fontSize + 'px';
      smaller.disabled = state.fontSize <= MIN_SIZE;
      bigger.disabled = state.fontSize >= MAX_SIZE;
    });
    root.appendChild(row(t('글자 크기'), sizeBox));

    choice(t('글자 굵기'), 'fontWeight', WEIGHTS);
    choice(t('정렬'), 'align', ALIGNS);

    if (opts && opts.full) {
      top = el('div', 'reader-setup');
      top.appendChild(root);
      top.appendChild(previewBox(painters));
    }

    function paint(state) {
      painters.forEach(function (fn) { fn(state); });
    }
    paint(get());
    container.appendChild(top);
    // 화면에서 치워지면 리스너를 뗀다.
    global.addEventListener(EVENT, function onChange(e) {
      if (!document.contains(root)) {
        global.removeEventListener(EVENT, onChange);
        return;
      }
      paint(e.detail);
    });
  }

  function placeLabel() {
    var place = get().place;
    return PLACES.filter(function (p) { return p.id === place; })[0].label;
  }

  global.ReaderSettings = {
    EVENT: EVENT,
    get: get,
    set: set,
    hasChosenPlace: hasChosenPlace,
    placeLabel: placeLabel,
    renderControls: renderControls
  };
})(window);
