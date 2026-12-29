-- 위시트리 포스트잇 그림(2026-12-29). 이미 만든 wishes 테이블에 칸을 더한다. 한 번만 실행한다.
-- 새 코드를 배포하기 전에 적용한다. 이 칸이 없으면 새 코드의 위시트리가 503 을 돌려준다.
-- 지금 배포된 코드는 이 칸을 쓰지 않으므로 먼저 적용해도 영향이 없다.
--   npx wrangler d1 execute cpkg-tags --remote --file=worker/wish_drawing_migration.sql --config src/wrangler.toml
ALTER TABLE wishes ADD COLUMN drawing TEXT;
