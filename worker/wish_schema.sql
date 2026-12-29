-- 위시트리(/wishtree) D1 스키마 (TAGS_DB 바인딩, cpkg-tags). worker/wishApi.js 가 쓴다.
-- 배포 전 한 번 적용(저장소 루트에서 실행):
--   npx wrangler d1 execute cpkg-tags --remote --file=worker/wish_schema.sql --config src/wrangler.toml
-- IF NOT EXISTS 라 여러 번 실행해도 안전하다. 테이블이 없으면 위시트리만 503 을
-- 돌려주고 다른 기능은 그대로 동작한다.
--
-- 로그인 없이 쓰는 글이라 닉네임은 작성자 확인이 아니라 표시용이다. IP 나 계정은
-- 저장하지 않는다. 이미 만든 테이블에는 wish_drawing_migration.sql 과
-- wish_paper_migration.sql 로 나중에 생긴 칸을 더한다. 브라우저(쿠키)마다 하나씩만 달 수 있게 owner_hash 를 UNIQUE 로 둔다.
CREATE TABLE IF NOT EXISTS wishes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nickname   TEXT    NOT NULL,
  text       TEXT    NOT NULL,
  angle      REAL    NOT NULL,         -- 트리에서 걸린 방향(라디안, 0 이상 2π 미만)
  height     REAL    NOT NULL,         -- 걸린 높이(0 = 맨 아래 가지, 1 = 꼭대기)
  owner_hash TEXT    NOT NULL UNIQUE,  -- sha256(cpkg_wish 쿠키 값)
  created_at INTEGER NOT NULL,
  drawing    TEXT,                     -- 그림 소원의 선 목록(JSON). 글 소원은 NULL. 형식은 wishDrawing.js
  paper      TEXT,                     -- 고른 종이 색 '#rrggbb'. NULL 이면 화면이 내용으로 정한다
  edited_at  INTEGER                   -- 내용을 고친 시각. 한 번만 고칠 수 있어서 NULL 일 때만 수정된다
);
