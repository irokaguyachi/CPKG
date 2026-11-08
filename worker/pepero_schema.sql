-- 이벤트 게임 「카구야의 빼빼로」 랭킹 D1 스키마 — 태그 투표·끌올과 같은
-- D1(TAGS_DB 바인딩, database_name=cpkg-tags)을 재사용한다.
-- 배포 전 한 번 적용(src/wrangler.toml이 있는 src/ 디렉터리에서 실행):
--   wrangler d1 execute cpkg-tags --local  --file=../worker/pepero_schema.sql
--   wrangler d1 execute cpkg-tags --remote --file=../worker/pepero_schema.sql
--
-- 플레이어는 우주 미니게임과 같은 브라우저 playerId 의 해시로 구분하고, 같은 판이
-- 두 번 등록되지 않게 막는 nonce 도 game_runs(worker/game_schema.sql)를 함께 쓴다.

-- 모드(mode)별 플레이어 최고 기록 한 줄. mode 는 'normal' 또는 'endless'.
-- score 는 일반 모드가 총점, 무한 모드가 완성한 개수다.
-- 닉네임은 등록할 때마다 두 모드 모두 최신 값으로 바뀐다.
CREATE TABLE IF NOT EXISTS pepero_scores (
  mode        TEXT    NOT NULL,
  player_hash TEXT    NOT NULL,
  nickname    TEXT    NOT NULL,
  score       INTEGER NOT NULL,
  achieved_at INTEGER NOT NULL,
  PRIMARY KEY (mode, player_hash)
);

-- 순위표(기록 내림차순, 같으면 먼저 세운 사람이 위)와 내 순위 계산에 쓴다.
CREATE INDEX IF NOT EXISTS idx_pepero_scores_rank ON pepero_scores(mode, score DESC, achieved_at);
-- 다른 플레이어가 이미 쓰는 닉네임인지 확인에 쓴다.
CREATE INDEX IF NOT EXISTS idx_pepero_scores_nickname ON pepero_scores(nickname COLLATE NOCASE);
