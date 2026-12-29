/**
 * 위시트리(/wishtree) 화면 — 소원 목록 받기, 쓰기·읽기 창, 관리자 삭제.
 * 3D 장면은 src/js/components/wishTreeScene.js, 서버는 worker/wishApi.js.
 *
 * 관리자 계정으로 로그인한 브라우저에서만 삭제 버튼이 보인다. 버튼은 보기용이고
 * 실제 권한은 지울 때마다 서버가 개인 코드로 다시 확인한다.
 */
(function (global) {
  'use strict';

  const t = global.I18n.t;
  const THREE_URL = '/vendor/three-0.188.0.min.js';
  const API = '/api/wishes';
  const PERSONAL_CODE_KEY = 'chokaguya_personal_code';
  const NICKNAME_KEY = 'cpkg_wish_nickname';
  const TEXT_MAX = 70;
  const NICKNAME_MAX = 12;
  const FONT_WAIT_MS = 4000;

  const $ = id => document.getElementById(id);
  const canvas = $('wt-canvas'), list = $('wt-list'), status = $('wt-status');
  const viewButton = $('wt-view'), newerButton = $('wt-newer'), olderButton = $('wt-older');
  const formDialog = $('wt-form-dialog'), form = $('wt-form'), textInput = $('wt-text');
  const nicknameInput = $('wt-nickname'), count = $('wt-count'), submitButton = $('wt-submit'), formError = $('wt-error');
  const readDialog = $('wt-read-dialog'), deleteButton = $('wt-delete'), readError = $('wt-read-error');
  const browseBar = $('wt-browse-bar'), placeBar = $('wt-place-bar'), confirmButton = $('wt-place-confirm'), writeButton = $('wt-write');
  const pad = $('wt-pad'), tools = $('wt-tools'), colors = $('wt-colors'), customColor = $('wt-custom-color');
  const penWidth = $('wt-pen-width'), eraserButton = $('wt-eraser'), undoButton = $('wt-undo'), clearButton = $('wt-clear');
  const paperOf = global.WishTreeScene.paperOf;
  const WishDrawing = global.WishDrawing;
  const PEN_COLORS = [
    ['#33291f', t('검정')], ['#d9303e', t('빨강')], ['#f08c00', t('주황')], ['#ffd43b', t('노랑')], ['#2f9e44', t('초록')],
    ['#1c7ed6', t('파랑')], ['#7048e8', t('보라')], ['#f06595', t('분홍')], ['#ffffff', t('하양')]
  ];
  const TILT_MAX = 5; // 목록에서 카드가 기울어지는 최대 각도(도)

  let scene = null;
  let wishes = [];
  let total = 0;        // 지금까지 달린 전체 소원 수. 장식이 이 수에 맞춰 늘어난다.
  let nextBefore = null;
  let trail = [];       // 지나온 쪽들의 before 값. 비어 있으면 최신 트리다.
  let currentBefore = null;
  let mine = null;      // 이 브라우저가 단 소원. 하나만 달 수 있다.
  let draft = null;     // 자리를 고르는 중인 { nickname, text, drawing }
  let opened = null;    // 읽는 중인 소원
  let listMode = false;
  let drawMode = false; // 쓰기 창이 글자 대신 그림을 받는 중
  let loading = false;

  function readStorage(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function writeStorage(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }
  const clean = value => value.replace(/\s+/g, ' ').trim();
  const lengthOf = value => Array.from(clean(value)).length;
  // 카드마다 제각각이지만 목록을 다시 그려도 바뀌지 않는 -5 ~ 5도.
  function tiltOf(wish) {
    const x = Math.sin(wish.id * 127.1) * 43758.5453;
    return ((x - Math.floor(x)) * 2 - 1) * TILT_MAX;
  }

  // 서버는 그림을 JSON 문자열로 준다.
  function readWish(item) {
    return item && item.drawing ? Object.assign(item, { drawing: JSON.parse(item.drawing) }) : item;
  }

  // 실패하면 { status, code } 를 담아 던진다. status 0 은 연결 실패다.
  function call(path, body) {
    const init = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
    return fetch(API + path, init).catch(() => { throw { status: 0 }; }).then(r =>
      r.json().catch(() => ({})).then(data => {
        if (!r.ok) throw { status: r.status, code: data.error };
        return data;
      }));
  }

  function errorText(error) {
    if (error.code === 'nickname taken') return t('이미 다른 회원이 쓰는 닉네임이에요. 다른 닉네임을 적어 주세요.');
    if (error.code === 'already hung') return t('소원은 한 사람이 하나만 달 수 있어요.');
    if (error.code === 'banned word') return t('쓸 수 없는 단어가 들어 있어요.');
    if (error.code === 'invalid nickname') return t('이 닉네임은 쓸 수 없어요. 다른 닉네임을 적어 주세요.');
    if (error.status === 429) return t('잠시 후 다시 시도해 주세요.');
    if (error.status === 403) return t('관리자 계정으로 로그인해야 지울 수 있어요.');
    if (error.status === 0) return t('인터넷 연결을 확인하고 다시 시도해 주세요.');
    return t('서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.');
  }

  // ---- 목록 ----
  function renderList() {
    list.replaceChildren(...wishes.map(wish => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'wt-card';
      card.style.setProperty('--paper', paperOf(wish));
      card.style.setProperty('--tilt', tiltOf(wish).toFixed(2) + 'deg');
      const text = wish.drawing ? WishDrawing.createImage(wish.drawing, t('그림'), 300) : document.createElement('span');
      const name = document.createElement('span');
      if (!wish.drawing) text.textContent = wish.text;
      name.textContent = '- ' + wish.nickname;
      card.append(text, name);
      card.addEventListener('click', () => openWish(wish));
      return card;
    }));
  }

  function setListMode(on) {
    listMode = on;
    list.hidden = !on;
    list.classList.toggle('is-over-tree', !!scene);
    if (on) list.scrollTop = 0;
    if (on && scene) scene.showWhole();
    viewButton.textContent = on ? t('트리') : t('목록');
    viewButton.setAttribute('aria-pressed', String(on));
    updatePause();
  }

  function updatePause() {
    if (scene) scene.setPaused(formDialog.open || readDialog.open);
  }

  function updateChrome() {
    newerButton.hidden = !trail.length;
    olderButton.hidden = !nextBefore;
    writeButton.textContent = mine ? t('내 소원 보기') : t('소원 달기');
    const left = global.WishTreeScene.untilUpgrade(total);
    $('wt-progress').textContent = t('소원 {n}개', { n: total }) +
      (left ? ' · ' + t('{n}개 더 모이면 트리가 업그레이드 됩니다', { n: left }) : '');
    $('wt-progress').hidden = false;
    if (scene) scene.setTotal(total);
    status.textContent = wishes.length ? '' : t('아직 걸린 소원이 없어요. 첫 소원을 달아 보세요.');
  }

  // 글씨를 캔버스에 그리기 전에 손글씨 폰트에서 쓰이는 글자만 먼저 받는다.
  function loadFont(items) {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    const text = '- ' + items.map(w => w.text + w.nickname).join('');
    return Promise.race([
      document.fonts.load('700 30px Gaegu', text).catch(() => {}),
      new Promise(resolve => setTimeout(resolve, FONT_WAIT_MS))
    ]);
  }

  function show() {
    renderList();
    updateChrome();
    return loadFont(wishes).then(() => { if (scene) scene.setWishes(wishes); });
  }

  // 성공하면 true. 실패하면 보던 화면을 그대로 둔다.
  function loadPage(before) {
    if (loading) return Promise.resolve(false);
    loading = true;
    return call(before ? '?before=' + before : '').then(data => {
      wishes = data.items.map(readWish);
      nextBefore = data.nextBefore;
      mine = readWish(data.mine);
      total = data.total;
      currentBefore = before;
      return true;
    }).catch(error => {
      status.textContent = t('소원을 불러오지 못했어요.') + ' ' + errorText(error);
      return false;
    }).finally(() => { loading = false; });
  }

  olderButton.addEventListener('click', () => {
    const from = currentBefore;
    loadPage(nextBefore).then(ok => { if (ok) { trail.push(from); show(); } });
  });
  newerButton.addEventListener('click', () => {
    loadPage(trail[trail.length - 1]).then(ok => { if (ok) { trail.pop(); show(); } });
  });
  viewButton.addEventListener('click', () => setListMode(!listMode));

  // ---- 창 공통 ----
  [formDialog, readDialog].forEach(dialog => {
    let pressed = null; // 그림을 그리다 창 밖에서 손을 떼도 닫히지 않게, 바깥을 누르기 시작한 때만 닫는다
    dialog.addEventListener('close', updatePause);
    dialog.addEventListener('pointerdown', e => { pressed = e.target; });
    dialog.addEventListener('click', e => {
      if ((e.target === dialog && pressed === dialog) || e.target.closest('[data-close]')) dialog.close();
    });
  });

  // ---- 쓰기 ----
  function updateCount() {
    const n = lengthOf(textInput.value);
    count.textContent = n + '/' + TEXT_MAX;
    count.classList.toggle('is-over', n > TEXT_MAX);
  }
  textInput.addEventListener('input', updateCount);

  // ---- 그리기 ----
  const board = WishDrawing.createPad(pad, {
    onChange: updateTools,
    onFull() { formError.textContent = t('더 그릴 수 없어요. 되돌리기로 선을 줄여 주세요.'); }
  });

  function updateTools() {
    formError.textContent = '';
    undoButton.disabled = !board.canUndo();
    clearButton.disabled = board.isEmpty();
  }

  // 그림 소원의 종이 색은 닉네임으로 정해지므로, 그리는 동안에도 실제로 달릴 색을 보여 준다.
  function updatePaper() {
    const paper = paperOf({ text: '', nickname: clean(nicknameInput.value) });
    if (drawMode) $('wt-form-note').style.setProperty('--paper', paper);
    else $('wt-form-note').style.removeProperty('--paper');
    tools.style.setProperty('--paper', paper);
  }
  nicknameInput.addEventListener('input', updatePaper);

  function setDrawMode(on) {
    drawMode = on;
    form.classList.toggle('is-drawing', on);
    formError.textContent = '';
    $('wt-mode-text').setAttribute('aria-pressed', String(!on));
    $('wt-mode-draw').setAttribute('aria-pressed', String(on));
    textInput.hidden = count.hidden = on;
    pad.hidden = tools.hidden = !on;
    updatePaper();
  }
  $('wt-mode-text').addEventListener('click', () => { setDrawMode(false); textInput.focus(); });
  $('wt-mode-draw').addEventListener('click', () => setDrawMode(true));

  function setErasing(on) {
    board.setErasing(on);
    eraserButton.setAttribute('aria-pressed', String(on));
  }

  // 색을 고르면 지우개는 꺼진다.
  function pickColor(value, swatch) {
    board.setColor(value);
    setErasing(false);
    colors.querySelectorAll('.wt-color').forEach(el => {
      el.classList.toggle('is-active', el === swatch);
      if (el.type === 'button') el.setAttribute('aria-pressed', String(el === swatch));
    });
    tools.style.setProperty('--pen', value);
  }

  const swatches = PEN_COLORS.map(([value, label]) => {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'wt-color';
    swatch.style.setProperty('--color', value);
    swatch.title = label;
    swatch.setAttribute('aria-label', label);
    swatch.addEventListener('click', () => pickColor(value, swatch));
    return swatch;
  });
  colors.prepend(...swatches);
  ['input', 'click'].forEach(type => customColor.addEventListener(type, () => {
    const label = customColor.parentElement;
    label.style.setProperty('--color', customColor.value);
    pickColor(customColor.value, label);
  }));

  function setPenWidth() {
    const value = Number(penWidth.value);
    board.setWidth(value);
    $('wt-pen-dot').style.setProperty('--size', value / WishDrawing.WIDTH);
  }
  penWidth.addEventListener('input', setPenWidth);
  eraserButton.addEventListener('click', () => setErasing(eraserButton.getAttribute('aria-pressed') !== 'true'));
  undoButton.addEventListener('click', () => board.undo());
  clearButton.addEventListener('click', () => board.clear());
  pickColor(PEN_COLORS[0][0], swatches[0]);
  setPenWidth();
  updateTools();

  writeButton.addEventListener('click', () => {
    if (!mine) return openForm();
    if (listMode || !scene || !scene.focusWish(mine.id)) openWish(mine);
  });

  function openForm() {
    formError.textContent = '';
    if (!nicknameInput.value) nicknameInput.value = readStorage(NICKNAME_KEY) || '';
    updateCount();
    updatePaper();
    formDialog.showModal();
    if (!drawMode) textInput.focus();
    updatePause();
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (submitButton.disabled) return;
    const text = clean(textInput.value), nickname = clean(nicknameInput.value);
    const fail = (message, field) => { formError.textContent = message; field.focus(); };
    if (drawMode && board.isBlank()) return fail(t('그림을 그려 주세요.'), $('wt-mode-draw'));
    if (!drawMode && !text) return fail(t('다짐을 적어 주세요.'), textInput);
    if (!drawMode && lengthOf(text) > TEXT_MAX) return fail(t('다짐은 {n}자까지 적을 수 있어요.', { n: TEXT_MAX }), textInput);
    if (!nickname) return fail(t('닉네임을 적어 주세요.'), nicknameInput);
    if (lengthOf(nickname) > NICKNAME_MAX) return fail(t('닉네임은 {n}자까지 쓸 수 있어요.', { n: NICKNAME_MAX }), nicknameInput);

    draft = drawMode ? { nickname, text: '', drawing: board.value() } : { nickname, text };
    if (scene) return startPlacing();
    return hangDraft(global.WishTreeScene.randomPlace());
  });

  // ---- 자리 고르기 ----
  function setPlacing(on) {
    placeBar.hidden = !on;
    browseBar.hidden = on;
    viewButton.hidden = on || !scene;
    if (!on && scene) scene.stopPlacing();
  }

  function startPlacing() {
    formDialog.close();
    setListMode(false);
    setPlacing(true);
    status.textContent = t('트리를 돌리고 원하는 곳을 누르거나, 포스트잇을 끌어서 옮기세요.');
    loadFont([draft]).then(() => { if (draft) scene.startPlacing(draft); });
    confirmButton.focus({ preventScroll: true });
  }

  $('wt-place-cancel').addEventListener('click', () => {
    setPlacing(false);
    updateChrome();
    openForm();
  });
  confirmButton.addEventListener('click', () => hangDraft(scene.draftPlace()));

  function hangDraft(place) {
    if (confirmButton.disabled) return;
    confirmButton.disabled = submitButton.disabled = true;
    const body = Object.assign({}, draft, place);
    const code = readStorage(PERSONAL_CODE_KEY);
    if (code) body.personalCode = code; // 자기 프로필 닉네임을 쓸 때 본인 확인용
    call('', body).then(data => {
      writeStorage(NICKNAME_KEY, draft.nickname);
      textInput.value = '';
      board.reset();
      draft = null;
      mine = readWish(data.item);
      setPlacing(false);
      formDialog.close();
      return hangNew(mine);
    }).catch(error => {
      // 글이나 닉네임을 고쳐야 할 수 있으니 쓰던 창으로 돌아간다. 쓴 글은 그대로 남아 있다.
      setPlacing(false);
      updateChrome();
      if (!formDialog.open) openForm();
      formError.textContent = errorText(error);
    }).finally(() => { confirmButton.disabled = submitButton.disabled = false; });
  }

  // 예전 트리를 보던 중이면 최신 트리로 돌아가서 단다.
  function hangNew(item) {
    if (trail.length) {
      return loadPage(null).then(ok => {
        if (!ok) return undefined;
        trail = [];
        return show().then(() => { if (scene) scene.focusWish(item.id); });
      });
    }
    wishes = [item].concat(wishes);
    total++;
    renderList();
    updateChrome();
    if (listMode) list.scrollTop = 0;
    return loadFont([item]).then(() => { if (scene) scene.addWish(item); });
  }

  // ---- 읽기와 삭제 ----
  function openWish(wish) {
    opened = wish;
    readError.textContent = '';
    $('wt-read-note').style.setProperty('--paper', paperOf(wish));
    $('wt-read-text').replaceChildren(wish.drawing ? WishDrawing.createImage(wish.drawing, t('그림'), 900) : wish.text);
    $('wt-read-name').textContent = '- ' + wish.nickname;
    const date = new Date(wish.at);
    $('wt-read-date').textContent = date.toLocaleDateString(global.I18n.locale, { year: 'numeric', month: 'long', day: 'numeric' });
    $('wt-read-date').dateTime = date.toISOString();
    readDialog.showModal();
    updatePause();
  }

  deleteButton.addEventListener('click', () => {
    const wish = opened;
    deleteButton.disabled = true;
    readError.textContent = '';
    call('/delete', { id: wish.id, personalCode: readStorage(PERSONAL_CODE_KEY) }).catch(error => {
      if (error.status !== 404) throw error; // 이미 지워진 소원이면 화면에서도 치운다
    }).then(() => {
      wishes = wishes.filter(w => w.id !== wish.id);
      if (mine && mine.id === wish.id) mine = null;
      total = Math.max(0, total - 1);
      if (scene) scene.removeWish(wish.id);
      renderList();
      updateChrome();
      readDialog.close();
    }).catch(error => {
      readError.textContent = errorText(error);
    }).finally(() => { deleteButton.disabled = false; });
  });

  function checkAdmin() {
    const code = readStorage(PERSONAL_CODE_KEY);
    deleteButton.hidden = true;
    if (!code) return;
    call('/me', { personalCode: code }).then(data => { deleteButton.hidden = !data.admin; }).catch(() => {});
  }
  // 다른 탭에서 로그인·로그아웃하면 바로 따라간다.
  global.addEventListener('storage', e => { if (e.key === PERSONAL_CODE_KEY || e.key === null) checkAdmin(); });

  // ---- 시작 ----
  function startScene() {
    return import(THREE_URL).then(THREE => {
      scene = global.WishTreeScene.create(THREE, canvas, {
        reduceMotion: global.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onPick: openWish
      });
      canvas.classList.add('is-ready');
      updatePause();
    }).catch(error => {
      // WebGL 을 쓸 수 없는 기기. 소원은 목록으로 읽고 쓸 수 있게 한다.
      console.error('wish tree scene failed', error);
      canvas.hidden = true;
      viewButton.hidden = true;
      setListMode(true);
    });
  }

  status.textContent = t('트리를 꾸미는 중이에요...');
  checkAdmin();
  Promise.all([startScene(), loadPage(null)]).then(([, ok]) => { if (ok) return show(); });
})(window);
