-- Ikon (hero, item, emblem, talent, battle spell, logo tim) disimpan di database, bukan di repo.
-- Gambar berubah cukup dengan memperbarui baris ini; kode dan deploy tidak perlu diubah.
-- Disajikan lewat rute /img/<kind>/<ref_id>.
CREATE TABLE asset (
  kind           text NOT NULL CHECK (kind IN ('hero','item','emblem','talent','spell','team')),
  ref_id         text NOT NULL,                -- ID game untuk hero/item/emblem/talent/spell, slug untuk tim
  source_url     text,                         -- URL asal terbaru yang diketahui
  source_seen_at timestamptz,                  -- kapan URL itu terakhir terlihat di respons sumber
  content_type   text CHECK (content_type IN ('image/png','image/jpeg','image/webp')),
  data           bytea CHECK (data IS NULL OR octet_length(data) <= 1048576),
  sha256         text,
  fetched_at     timestamptz,                  -- kapan gambar terakhir diunduh
  error          text,
  PRIMARY KEY (kind, ref_id),
  CHECK ((data IS NULL) = (content_type IS NULL))
);
CREATE INDEX asset_missing_idx ON asset (kind) WHERE data IS NULL;
