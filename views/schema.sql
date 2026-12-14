-- Aggregate page views only. No IP addresses, cookies, or raw request logs.
-- One row per site, UTC day, path, and place. The beacon upserts `views`.
CREATE TABLE IF NOT EXISTS geo (
  site TEXT NOT NULL,
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  country TEXT NOT NULL,
  region TEXT NOT NULL,
  city TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (site, day, path, country, region, city)
);
