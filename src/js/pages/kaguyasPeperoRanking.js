/**
 * 카구야의 빼빼로 — 온라인 랭킹 (순위표 화면과 결과 화면의 등록 칸).
 *
 * 일반·무한 모드의 최고 기록을 따로 보여 준다. 로그인 없이 닉네임만으로 참여하고,
 * 플레이어는 우주 미니게임(spaceRanking.js)과 같은 브라우저 playerId 로 구분한다.
 * 판을 시작할 때 서버에서 run 토큰을 받아 두고, 게임이 끝나는 순간 기록과 함께
 * 보내 result 토큰으로 바꾼 뒤, 닉네임을 넣고 누르면 그 토큰으로 등록한다
 * (worker/favoritesShareWorker.js 의 /pepero/* 참고).
 *
 * 노출하는 이름은 window.KaguyasPeperoRanking 하나.
 */
(function () {
  'use strict';

  var PLAYER_KEY = 'chokaguya_space_player';
  var NICKNAME_KEY = 'chokaguya_space_nickname';
  var NICKNAME_MAX = 12; // 서버의 GAME_NICKNAME_MAX 와 맞춘다
  var ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var MODES = {
    normal: { label: '일반 모드', unit: '점' },
    endless: { label: '무한 모드', unit: '개' }
  };
  var ERRORS = {
    'nickname taken': '이미 쓰이고 있는 닉네임이에요',
    'invalid nickname': '닉네임은 1~12자로 입력해 주세요',
    'invalid run': '이번 판은 등록할 수 없어요',
    'run too slow': '게임이 멈추거나 느려진 판은 등록할 수 없어요'
  };

  function $(id) { return document.getElementById(id); }

  var entryEl = $('rank-entry');
  var nameEl = $('rank-name');
  var submitEl = $('rank-submit');
  var msgEl = $('rank-msg');
  var listEl = $('rank-list');
  var statusEl = $('rank-status');
  var meEl = $('rank-me');
  var tabEls = { normal: $('rank-tab-normal'), endless: $('rank-tab-endless') };

  // ───────────── 저장 ─────────────
  function readStore(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeStore(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* 이번 방문 동안만 기억한다 */ }
  }

  var memoryPlayerId = null;
  function playerId() {
    var id = readStore(PLAYER_KEY) || memoryPlayerId;
    if (id) return id;
    var bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    id = '';
    for (var i = 0; i < bytes.length; i++) id += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
    memoryPlayerId = id;
    writeStore(PLAYER_KEY, id);
    return id;
  }

  // ───────────── 서버 ─────────────
  // 실패해도 항상 { status, ok, data } 로 끝난다.
  function postJson(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, ok: res.ok, data: data };
      });
    }).catch(function () {
      return { status: 0, ok: false, data: {} };
    });
  }

  function errorText(res) {
    var message = res.data && ERRORS[res.data.error];
    if (message) return message;
    if (res.status === 429) return '잠시 후 다시 시도해 주세요';
    return '랭킹 서버에 연결하지 못했어요';
  }

  function formatScore(mode, score) {
    return String(score).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + MODES[mode].unit;
  }

  // ───────────── 결과 화면의 등록 칸 ─────────────
  var currentRun = null; // 지금 하는 판의 run 토큰 응답을 기다리는 Promise
  var pending = null;    // 아직 등록하지 않은 방금 판 { mode, result: Promise<응답> }
  var submitting = false;

  function setMessage(text) {
    msgEl.hidden = !text;
    msgEl.textContent = text || '';
  }

  function setSubmitting(next) {
    submitting = next;
    nameEl.disabled = next;
    submitEl.disabled = next;
  }

  // 판이 시작될 때. 서버가 이 시각부터 잰다.
  function startRun(mode) {
    pending = null;
    currentRun = postJson('/pepero/start', { playerId: playerId(), mode: mode });
  }

  // 게임이 끝나는 순간. 시간 검사는 지금 받아 두고(닉네임을 고르느라 늦어져도
  // 무효가 되지 않게), 실제 등록은 사람이 닉네임을 넣고 누를 때 한다.
  function endRun(mode, score, playedMs) {
    var started = currentRun;
    currentRun = null;
    setSubmitting(false);
    setMessage('');
    entryEl.hidden = !started || score < 1;
    if (entryEl.hidden) return;
    nameEl.value = readStore(NICKNAME_KEY) || '';

    var run = { mode: mode, result: null };
    run.result = started.then(function (res) {
      if (!res.ok) return res;
      return postJson('/pepero/end', { playerId: playerId(), runToken: res.data.runToken, score: score, playedMs: playedMs });
    }).then(function (res) {
      // 이 판은 등록할 수 없다 — 입력 칸 대신 이유를 보여 준다
      if (!res.ok && pending === run) {
        pending = null;
        entryEl.hidden = true;
        setSubmitting(false);
        setMessage(errorText(res));
      }
      return res;
    });
    pending = run;
  }

  function submit() {
    if (!pending || submitting) return;
    var nickname = nameEl.value.replace(/\s+/g, ' ').trim();
    var length = Array.from(nickname).length;
    if (length < 1 || length > NICKNAME_MAX) {
      setMessage(ERRORS['invalid nickname']);
      return;
    }
    var run = pending;
    setSubmitting(true);
    setMessage('등록 중...');
    run.result.then(function (ended) {
      if (!ended.ok) return null; // 위에서 이미 이유를 띄웠다
      return postJson('/pepero/submit', { playerId: playerId(), resultToken: ended.data.resultToken, nickname: nickname });
    }).then(function (res) {
      if (!res || pending !== run) return;
      setSubmitting(false);
      if (res.ok) {
        writeStore(NICKNAME_KEY, nickname);
        pending = null;
        entryEl.hidden = true;
        var mine = res.data.me[run.mode];
        setMessage('등록 완료! ' + MODES[run.mode].label + ' ' + mine.rank + '위 · 최고 ' + formatScore(run.mode, mine.score));
        return;
      }
      // 닉네임 문제나 잠깐의 오류는 같은 판으로 다시 시도할 수 있다
      var error = res.data && res.data.error;
      if (error === 'invalid run' || error === 'run too slow') {
        pending = null;
        entryEl.hidden = true;
      }
      setMessage(errorText(res));
    });
  }

  entryEl.addEventListener('submit', function (e) {
    e.preventDefault();
    submit();
  });

  // ───────────── 순위표 화면 ─────────────
  var tab = 'normal';
  var board = null;     // 서버가 준 { normal, endless, me }
  var loading = false;
  var loadId = 0;

  function rowNode(row, mode, isMe) {
    var li = document.createElement('li');
    li.className = 'rank-row';
    li.classList.toggle('is-me', isMe);
    [['rank-pos', row.rank + '.'], ['rank-nick', row.nickname], ['rank-score', formatScore(mode, row.score)]].forEach(function (cell) {
      var span = document.createElement('span');
      span.className = cell[0];
      span.textContent = cell[1];
      li.appendChild(span);
    });
    return li;
  }

  function setStatus(text) {
    statusEl.hidden = !text;
    statusEl.textContent = text || '';
  }

  function render() {
    Object.keys(tabEls).forEach(function (mode) {
      tabEls[mode].classList.toggle('is-active', mode === tab);
      tabEls[mode].setAttribute('aria-selected', String(mode === tab));
    });
    listEl.textContent = '';
    meEl.hidden = true;
    meEl.textContent = '';
    if (!board) {
      setStatus(loading ? '불러오는 중...' : '랭킹을 불러오지 못했어요');
      return;
    }
    var rows = board[tab] || [];
    var me = board.me && board.me[tab];
    setStatus(rows.length ? '' : '아직 기록이 없어요');
    rows.forEach(function (row) {
      listEl.appendChild(rowNode(row, tab, !!me && me.rank === row.rank));
    });
    // 10위 밖이면 순위표 아래에 내 자리를 따로 보여 준다
    if (me && me.rank > rows.length) {
      meEl.hidden = false;
      meEl.textContent = '내 순위 ' + me.rank + '. ' + (readStore(NICKNAME_KEY) || '') + ' | ' + formatScore(tab, me.score);
    }
  }

  // 화면을 열 때마다 새로 받는다.
  function openBoard() {
    var id = ++loadId;
    board = null;
    loading = true;
    render();
    postJson('/pepero/ranking', { playerId: playerId() }).then(function (res) {
      if (id !== loadId) return;
      loading = false;
      board = res.ok ? res.data : null;
      render();
    });
  }

  Object.keys(tabEls).forEach(function (mode) {
    tabEls[mode].addEventListener('click', function () {
      tab = mode;
      render();
    });
  });

  window.KaguyasPeperoRanking = {
    startRun: startRun,
    endRun: endRun,
    openBoard: openBoard
  };
})();
