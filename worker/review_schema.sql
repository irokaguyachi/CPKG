-- 작품 평점·리뷰 D1 스키마 (TAGS_DB 바인딩, cpkg-tags). worker/reviewApi.js 가 쓰고,
-- 관리 페이지(worker/adminReviews.js)가 숨긴다.
-- 배포 전 한 번 적용(저장소 루트에서 실행):
--   npx wrangler d1 execute cpkg-tags --remote --file=worker/review_schema.sql --config src/wrangler.toml
-- IF NOT EXISTS 라 여러 번 실행해도 안전하다. 테이블이 없으면 평점 기능만 503 을
-- 돌려주고 다른 기능은 그대로 동작한다.
--
-- 작품 번호(work_id)는 글 번호 하나로 통일한다. 단편과 명예관은 그 글의 번호, 시리즈는
-- 첫 화의 번호다. 그래서 문학과 명예관에 같이 있는 글은 평점을 나눠 갖지 않는다.
CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  work_id     INTEGER NOT NULL,
  author_hash TEXT    NOT NULL,                -- sha256('profile:' + personalCode) = profiles.owner_hash
  rating      INTEGER CHECK (rating BETWEEN 1 AND 5),  -- NULL = 숨긴 뒤 작성자가 지운 평가
  body        TEXT    NOT NULL DEFAULT '',     -- 빈 글이면 별점만 남긴 것
  spoiler     INTEGER NOT NULL DEFAULT 0,
  hidden      INTEGER NOT NULL DEFAULT 0,      -- 관리자가 숨김. 점수에서도 빠진다
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE (author_hash, work_id)
);

-- 작품 하나의 점수와 목록.
CREATE INDEX IF NOT EXISTS idx_reviews_work ON reviews(work_id, id DESC);
