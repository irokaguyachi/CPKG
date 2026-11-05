/**
 * 카구야의 빼빼로 대소동! 이벤트 바로가기 (메인 페이지 오른쪽 아래 버튼 묶음 맨 위)
 * - pickerKit.js 의 .pk-fab-stack 에 동그란 배너형 링크를 단다. 북마크(order 0)보다
 *   위에 놓이도록 order 를 -1 로 둔다. 클릭하면 /kaguyas_pepero 게임 페이지로 간다.
 * - 모바일(768px 이하)에서는 사이트가 버튼 묶음 전체를 숨기고 메뉴 시트 안으로
 *   옮기므로(site-header.css, siteHeader.js), 이 배너만 묶음에서 빼내 아래 탭 바
 *   바로 위에 따로 띄운다. 창 크기가 바뀌면 다시 묶음으로 돌려놓는다.
 * - 이벤트가 끝나면 이 파일, src/css/components/pepero-event-fab.css,
 *   mainPage.html 의 <script>·<link> 한 줄씩만 지우면 깔끔하게 사라진다.
 * - 의존: pickerKit.js
 */
(function (global) {
  var t = global.I18n ? global.I18n.t : function (key) { return key; };
  var PK = global.PickerKit;
  if (!PK || !document.body) return;

  var BANNER =
    '<span class="pepero-fab-stick pepero-fab-stick-a" aria-hidden="true"></span>' +
    '<span class="pepero-fab-stick pepero-fab-stick-b" aria-hidden="true"></span>' +
    '<span class="pepero-fab-text" aria-hidden="true">' +
      '<span>카구야의</span><b>빼빼로</b><span>대소동!</span>' +
    '</span>';

  var link = PK.createFabLink({
    href: '/kaguyas_pepero',
    iconHtml: BANNER,
    label: t('이벤트'),
    ariaLabel: t('카구야의 빼빼로 대소동! 이벤트 페이지로 이동'),
    order: -1,
    className: 'pepero-fab'
  });

  var mobile = global.matchMedia ? global.matchMedia('(max-width: 768px)') : null;
  function place() {
    var floating = !!(mobile && mobile.matches);
    link.classList.toggle('pepero-fab-float', floating);
    if (floating) {
      if (link.parentNode !== document.body) document.body.appendChild(link);
      return;
    }
    var stack = document.querySelector('.pk-fab-stack');
    if (stack && link.parentNode !== stack) stack.appendChild(link);
  }
  place();
  if (mobile) {
    if (mobile.addEventListener) mobile.addEventListener('change', place);
    else if (mobile.addListener) mobile.addListener(place);
  }
})(window);
