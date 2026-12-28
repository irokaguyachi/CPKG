/**
 * 첫 접속 팝업 — 문학을 어디에서, 어떤 글자로 읽을지 한 번만 묻는다.
 * - 로딩 화면이 걷힌 뒤에 뜬다. 조절 화면과 미리보기는 설정창의 문학 설정과
 *   같은 것(ReaderSettings.renderControls)이고, 고른 값은 바로 저장된다.
 * - Escape 로 닫아도 그때 보이던 값을 고른 것으로 저장해 다시 묻지 않는다.
 */
(function (global) {
  var t = global.I18n.t;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function show() {
    if (global.ReaderSettings.hasChosenPlace()) return;
    var dialog = el('dialog', 'read-place-dialog');
    var title = el('h2', 'read-place-title', t('문학을 어디에서 읽을까요?'));
    title.id = 'read-place-title';
    dialog.setAttribute('aria-labelledby', title.id);
    dialog.appendChild(title);

    global.ReaderSettings.renderControls(dialog, { full: true });

    var footer = el('div', 'read-place-footer');
    footer.appendChild(el('p', 'read-place-note', t('나중에 설정의 문학 설정에서 바꿀 수 있어요.')));
    var done = el('button', 'settings-btn is-primary', t('이대로 시작하기'));
    done.type = 'button';
    done.autofocus = true;
    done.addEventListener('click', function () { dialog.close(); });
    footer.appendChild(done);
    dialog.appendChild(footer);

    dialog.addEventListener('close', function () {
      global.ReaderSettings.set({ place: global.ReaderSettings.get().place });
      dialog.remove();
    });
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  global.addEventListener('DOMContentLoaded', function () { global.whenLoadingFinished(show); });
})(window);
