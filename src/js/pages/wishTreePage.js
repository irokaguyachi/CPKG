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
  const RULES_KEY = 'cpkg_wish_rules'; // 안내를 확인했으면 '1'
  const TEXT_MAX = 70;
  const NICKNAME_MAX = 12;
  const FONT_WAIT_MS = 4000;
  const FOCUS_MS = 900; // 내 소원 쪽으로 트리가 돌아가는 시간

  const $ = id => document.getElementById(id);
  const canvas = $('wt-canvas'), list = $('wt-list'), status = $('wt-status');
  const viewButton = $('wt-view'), newerButton = $('wt-newer'), olderButton = $('wt-older');
  const formDialog = $('wt-form-dialog'), form = $('wt-form'), textInput = $('wt-text');
  const nicknameInput = $('wt-nickname'), count = $('wt-count'), submitButton = $('wt-submit'), formError = $('wt-error');
  const rulesDialog = $('wt-rules-dialog');
  const readDialog = $('wt-read-dialog'), deleteButton = $('wt-delete'), readError = $('wt-read-error');
  const browseBar = $('wt-browse-bar'), placeBar = $('wt-place-bar'), confirmButton = $('wt-place-confirm'), writeButton = $('wt-write');
  const pad = $('wt-pad'), tools = $('wt-tools'), editButton = $('wt-edit');
  const penWidth = $('wt-pen-width'), eraserButton = $('wt-eraser'), undoButton = $('wt-undo'), clearButton = $('wt-clear');
  const { PAPERS, paperOf, inkOf } = global.WishTreeScene;
  const WishDrawing = global.WishDrawing;
  const PEN_COLORS = [
    ['#33291f', t('검정')], ['#d9303e', t('빨강')], ['#f08c00', t('주황')], ['#ffd43b', t('노랑')], ['#2f9e44', t('초록')],
    ['#1c7ed6', t('파랑')], ['#7048e8', t('보라')], ['#f06595', t('분홍')], ['#ffffff', t('하양')]
  ];
  const PAPER_COLORS = [t('노랑'), t('분홍'), t('초록'), t('파랑'), t('보라'), t('주황')].map((label, i) => [PAPERS[i], label]);
  const PAPER_SAVE_MS = 600; // 색을 고르는 손이 멈추면 이만큼 뒤에 저장한다
  const TILT_MAX = 5; // 목록에서 카드가 기울어지는 최대 각도(도)

  let scene = null;
  let wishes = [];
  let total = 0;        // 지금까지 달린 전체 소원 수. 장식이 이 수에 맞춰 늘어난다.
  let nextBefore = null;
  let trail = [];       // 지나온 쪽들의 before 값. 비어 있으면 최신 트리다.
  let currentBefore = null;
  let mine = null;      // 이 브라우저가 단 소원. 하나만 달 수 있다.
  let draft = null;     // 자리를 고르는 중인 { nickname, text, drawing, paper }
  let opened = null;    // 읽는 중인 소원
  let editing = null;   // 쓰기 창이 고치는 중인 내 소원의 id. 새 소원을 쓰는 중이면 null
  let formPaper = PAPERS[Math.floor(Math.random() * PAPERS.length)];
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

  // 종이 색과, 그 위에서 잘 보이는 글씨 색을 함께 넣는다.
  function setPaper(element, paper) {
    element.style.setProperty('--paper', paper);
    element.style.setProperty('--wt-ink', inkOf(paper));
  }

  // 색 견본들과 직접 고르는 칸. 고르면 onPick(색). select(색) 은 고른 표시만 옮긴다.
  function createPalette(container, choices, customValue, onPick) {
    const swatches = choices.map(([value, label]) => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'wt-color';
      swatch.style.setProperty('--color', value);
      swatch.title = label;
      swatch.setAttribute('aria-label', label);
      swatch.addEventListener('click', () => pick(value));
      return swatch;
    });
    const custom = document.createElement('label');
    const input = document.createElement('input');
    const plus = document.createElement('span');
    custom.className = 'wt-color wt-color--custom';
    custom.title = t('직접 고르기');
    plus.textContent = '+';
    plus.setAttribute('aria-hidden', 'true');
    input.type = 'color';
    input.value = customValue;
    input.setAttribute('aria-label', t('직접 고르기'));
    ['input', 'click'].forEach(type => input.addEventListener(type, () => pick(input.value)));
    custom.append(plus, input);
    container.append(...swatches, custom);

    function select(value) {
      const at = choices.findIndex(choice => choice[0] === value);
      swatches.forEach((swatch, i) => {
        swatch.classList.toggle('is-active', i === at);
        swatch.setAttribute('aria-pressed', String(i === at));
      });
      custom.classList.toggle('is-active', at < 0);
      if (at < 0) {
        input.value = value;
        custom.style.setProperty('--color', value);
      }
    }
    function pick(value) {
      select(value);
      onPick(value);
    }
    return { select, pick };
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
    if (error.code === 'already edited') return t('이미 한 번 수정한 소원이에요. 종이 색만 바꿀 수 있어요.');
    if (error.code === 'drawing is final') return t('그림은 한 번 달면 수정할 수 없어요.');
    if (error.code === 'not found') return t('소원을 찾을 수 없어요. 새로고침해 주세요.');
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
      setPaper(card, paperOf(wish));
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

  // ---- 처음 안내 ----
  let rulesRead = readStorage(RULES_KEY) === '1';
  let writeAfterRules = false; // 소원 달기를 누르다 안내가 떴으면, 확인한 뒤 이어서 연다
  function showRules(thenWrite) {
    writeAfterRules = thenWrite;
    if (!rulesDialog.open) rulesDialog.showModal();
  }
  $('wt-rules-confirm').addEventListener('click', () => {
    rulesRead = true;
    writeStorage(RULES_KEY, '1');
    rulesDialog.close();
    if (writeAfterRules) writeButton.click();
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

  const formPalette = createPalette($('wt-form-papers'), PAPER_COLORS, '#ffffff', value => {
    formPaper = value;
    setPaper($('wt-form-note'), value);
    tools.style.setProperty('--paper', value);
  });

  function setDrawMode(on) {
    drawMode = on;
    form.classList.toggle('is-drawing', on);
    formError.textContent = '';
    $('wt-mode-text').setAttribute('aria-pressed', String(!on));
    $('wt-mode-draw').setAttribute('aria-pressed', String(on));
    textInput.hidden = count.hidden = on;
    pad.hidden = tools.hidden = !on;
  }
  $('wt-mode-text').addEventListener('click', () => { setDrawMode(false); textInput.focus(); });
  $('wt-mode-draw').addEventListener('click', () => setDrawMode(true));

  function setErasing(on) {
    board.setErasing(on);
    eraserButton.setAttribute('aria-pressed', String(on));
  }

  // 색을 고르면 지우개는 꺼진다.
  const penPalette = createPalette($('wt-colors'), PEN_COLORS, '#d9303e', value => {
    board.setColor(value);
    setErasing(false);
    tools.style.setProperty('--pen', value);
  });

  function setPenWidth() {
    const value = Number(penWidth.value);
    board.setWidth(value);
    $('wt-pen-dot').style.setProperty('--size', value / WishDrawing.WIDTH);
  }
  penWidth.addEventListener('input', setPenWidth);
  eraserButton.addEventListener('click', () => setErasing(eraserButton.getAttribute('aria-pressed') !== 'true'));
  undoButton.addEventListener('click', () => board.undo());
  clearButton.addEventListener('click', () => board.clear());
  penPalette.pick(PEN_COLORS[0][0]);
  setPenWidth();
  updateTools();

  writeButton.addEventListener('click', () => {
    if (!rulesRead) return showRules(true);
    if (!mine) return openForm();
    if (listMode || !scene || !scene.focusWish(mine.id)) return openWish(mine);
    // 어디에 걸렸는지 보여 준 다음 펼친다. 그사이 다른 것을 열었으면 그대로 둔다.
    return setTimeout(() => { if (mine && !listMode && !document.querySelector('dialog[open]')) openWish(mine); }, FOCUS_MS);
  });

  function clearForm() {
    textInput.value = '';
    board.load([]);
  }

  // wish 를 주면 그 글 소원을 고치는 창이 된다(그림 소원은 고칠 수 없다). 고치다 닫은 내용은 다시 열어도 남아 있다.
  function openForm(wish) {
    formError.textContent = '';
    const target = wish ? wish.id : null;
    if (editing !== target) {
      clearForm();
      if (wish) {
        textInput.value = wish.text;
        nicknameInput.value = wish.nickname;
        setDrawMode(false);
      }
      editing = target;
    }
    if (wish) formPaper = paperOf(wish);
    formPalette.pick(formPaper);
    $('wt-form-hint').hidden = !wish;
    $('wt-modes').hidden = !!wish;
    submitButton.textContent = wish ? t('수정하기') : t('자리 고르기');
    if (!nicknameInput.value) nicknameInput.value = readStorage(NICKNAME_KEY) || '';
    updateCount();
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

    const content = drawMode ? { nickname, text: '', drawing: board.value() } : { nickname, text };
    content.paper = formPaper;
    if (editing) return saveEdit(content);
    draft = content;
    if (scene) return startPlacing();
    return hangDraft(global.WishTreeScene.randomPlace());
  });

  // ---- 수정 ----
  // 서버가 돌려준 내 소원을 화면 곳곳에 반영한다.
  function applyMine(item) {
    mine = readWish(item);
    wishes = wishes.map(w => (w.id === mine.id ? mine : w));
    renderList();
    return loadFont([mine]).then(() => { if (scene) scene.updateWish(mine); });
  }

  function saveEdit(content) {
    // 바뀐 내용이 없으면 한 번뿐인 수정을 쓰지 않는다.
    const same = content.nickname === mine.nickname && content.text === mine.text;
    if (same && content.paper === paperOf(mine)) return formDialog.close();
    submitButton.disabled = true;
    const code = readStorage(PERSONAL_CODE_KEY);
    if (code) content.personalCode = code;
    return call(same ? '/paper' : '/edit', same ? { paper: content.paper } : content).then(data => {
      if (!same) writeStorage(NICKNAME_KEY, content.nickname);
      editing = null;
      clearForm();
      formDialog.close();
      return applyMine(data.item);
    }).catch(error => {
      formError.textContent = errorText(error);
    }).finally(() => { submitButton.disabled = false; });
  }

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
      clearForm();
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
    const own = !!mine && mine.id === wish.id;
    $('wt-read-tools').hidden = !own;
    editButton.hidden = !own || wish.edited || !!wish.drawing;
    if (own) readPalette.select(paperOf(wish));
    readError.textContent = '';
    setPaper($('wt-read-note'), paperOf(wish));
    $('wt-read-text').replaceChildren(wish.drawing ? WishDrawing.createImage(wish.drawing, t('그림'), 900) : wish.text);
    $('wt-read-name').textContent = '- ' + wish.nickname;
    const date = new Date(wish.at);
    $('wt-read-date').textContent = date.toLocaleDateString(global.I18n.locale, { year: 'numeric', month: 'long', day: 'numeric' });
    $('wt-read-date').dateTime = date.toISOString();
    readDialog.showModal();
    updatePause();
  }

  // ---- 내 소원 종이 색 ----
  // 고르는 동안은 보여 주기만 하고, 손이 멈추거나 창을 닫으면 마지막 색을 한 번 저장한다.
  let paperTimer = 0, paperNext = null;
  const readPalette = createPalette($('wt-read-papers'), PAPER_COLORS, '#ffffff', value => {
    setPaper($('wt-read-note'), value);
    readError.textContent = '';
    paperNext = value;
    clearTimeout(paperTimer);
    paperTimer = setTimeout(savePaper, PAPER_SAVE_MS);
  });

  function savePaper() {
    clearTimeout(paperTimer);
    const paper = paperNext;
    paperNext = null;
    if (!paper || !mine || paper === paperOf(mine)) return;
    call('/paper', { paper }).then(data => {
      if (paperNext) return undefined; // 그사이 또 골랐으면 그 색이 곧 저장된다
      return applyMine(data.item);
    }).catch(error => {
      if (paperNext) return;
      if (readDialog.open && opened && mine && opened.id === mine.id) {
        readError.textContent = errorText(error);
        readPalette.select(paperOf(mine));
        setPaper($('wt-read-note'), paperOf(mine));
      } else status.textContent = errorText(error);
    });
  }
  readDialog.addEventListener('close', savePaper);

  editButton.addEventListener('click', () => {
    const paper = paperNext;
    readDialog.close();
    openForm(Object.assign({}, mine, paper ? { paper } : {}));
  });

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
  if (!rulesRead) showRules(false);
  checkAdmin();
  Promise.all([startScene(), loadPage(null)]).then(([, ok]) => { if (ok) return show(); });
})(window);
