-- Patch diatur per rentang week (dan per tahap, misalnya Playoffs), bukan per tanggal.
-- Setiap periode bisa punya daftar hero yang dinonaktifkan selama periode itu.

ALTER TABLE series ADD COLUMN week smallint CHECK (week IS NULL OR week BETWEEN 1 AND 60);
UPDATE series SET week = substring(round_label FROM '^Week (\d+)$')::smallint
WHERE round_label ~ '^Week \d+$';
CREATE INDEX series_week_idx ON series (tournament_id, stage_id, week);

CREATE TABLE patch_period (
  id            serial PRIMARY KEY,
  tournament_id integer NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
  stage_id      integer NOT NULL REFERENCES tournament_stage(id) ON DELETE CASCADE,
  week_from     smallint,                      -- NULL bersama week_to = seluruh tahap (mis. Playoffs)
  week_to       smallint,
  patch_id      integer NOT NULL REFERENCES patch(id),
  CHECK ((week_from IS NULL) = (week_to IS NULL)),
  CHECK (week_from IS NULL OR (week_from >= 1 AND week_from <= week_to))
);
CREATE INDEX patch_period_lookup_idx ON patch_period (tournament_id, stage_id);

CREATE TABLE patch_period_disabled_hero (
  period_id integer NOT NULL REFERENCES patch_period(id) ON DELETE CASCADE,
  hero_id   integer NOT NULL REFERENCES hero(id) ON DELETE CASCADE,
  PRIMARY KEY (period_id, hero_id)
);

-- Asal patch baru: dari periode week.
ALTER TABLE game DROP CONSTRAINT game_patch_origin_check;
ALTER TABLE game ADD CONSTRAINT game_patch_origin_check CHECK (patch_origin IN
  ('source','manual','week_default','stage_default','tournament_default','guessed_by_date'));
