-- PREPARED LOCALLY ONLY. Do not execute against Turso until live reads are authorised.
-- This one-time backfill reads existing open jobs. It does not change job records.
-- Atomic: the capability marker is committed only after the totals are ready.
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS catalogue_filter_counts (
 source_id TEXT NOT NULL REFERENCES catalogue_sources(id),
 work_mode TEXT NOT NULL, internship INTEGER NOT NULL,
 n INTEGER NOT NULL CHECK(n>=0), PRIMARY KEY(source_id,work_mode,internship)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS catalogue_filter_days (
 source_id TEXT NOT NULL REFERENCES catalogue_sources(id),
 work_mode TEXT NOT NULL, internship INTEGER NOT NULL,
 day TEXT NOT NULL, n INTEGER NOT NULL CHECK(n>=0),
 PRIMARY KEY(source_id,work_mode,internship,day)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS catalogue_filter_day_work ON catalogue_filter_days(work_mode,day,source_id,internship,n);
CREATE INDEX IF NOT EXISTS catalogue_filter_day_intern ON catalogue_filter_days(internship,day,source_id,work_mode,n);
DELETE FROM catalogue_filter_counts;
DELETE FROM catalogue_filter_days;
INSERT INTO catalogue_filter_counts
 SELECT source_id,coalesce(work_mode,''),internship,count(*)
 FROM catalogue_jobs WHERE status='OPEN' GROUP BY source_id,coalesce(work_mode,''),internship;
INSERT INTO catalogue_filter_days
 SELECT source_id,coalesce(work_mode,''),internship,substr(published_at,1,10),count(*)
 FROM catalogue_jobs WHERE status='OPEN' AND published_at IS NOT NULL
 GROUP BY source_id,coalesce(work_mode,''),internship,substr(published_at,1,10);
CREATE TRIGGER IF NOT EXISTS catalogue_filter_insert AFTER INSERT ON catalogue_jobs BEGIN

 INSERT INTO catalogue_filter_counts(source_id,work_mode,internship,n)
 SELECT new.source_id,coalesce(new.work_mode,''),new.internship,1 WHERE new.status='OPEN'
 ON CONFLICT(source_id,work_mode,internship) DO UPDATE SET n=n+1;
 INSERT INTO catalogue_filter_days(source_id,work_mode,internship,day,n)
 SELECT new.source_id,coalesce(new.work_mode,''),new.internship,substr(new.published_at,1,10),1 WHERE new.status='OPEN' AND new.published_at IS NOT NULL
 ON CONFLICT(source_id,work_mode,internship,day) DO UPDATE SET n=n+1;
END;
CREATE TRIGGER IF NOT EXISTS catalogue_filter_delete AFTER DELETE ON catalogue_jobs BEGIN

 UPDATE catalogue_filter_counts SET n=n-1 WHERE old.status='OPEN' AND source_id=old.source_id AND work_mode=coalesce(old.work_mode,'') AND internship=old.internship;
 DELETE FROM catalogue_filter_counts WHERE n=0 AND source_id=old.source_id AND work_mode=coalesce(old.work_mode,'') AND internship=old.internship;
 UPDATE catalogue_filter_days SET n=n-1 WHERE old.status='OPEN' AND old.published_at IS NOT NULL AND source_id=old.source_id AND work_mode=coalesce(old.work_mode,'') AND internship=old.internship AND day=substr(old.published_at,1,10);
 DELETE FROM catalogue_filter_days WHERE n=0 AND source_id=old.source_id AND work_mode=coalesce(old.work_mode,'') AND internship=old.internship AND day=substr(old.published_at,1,10);
END;
CREATE TRIGGER IF NOT EXISTS catalogue_filter_change AFTER UPDATE OF source_id,status,work_mode,internship,published_at ON catalogue_jobs
 WHEN old.source_id IS NOT new.source_id OR old.status IS NOT new.status OR old.work_mode IS NOT new.work_mode
 OR old.internship IS NOT new.internship OR old.published_at IS NOT new.published_at BEGIN

 UPDATE catalogue_filter_counts SET n=n-1 WHERE old.status='OPEN' AND source_id=old.source_id AND work_mode=coalesce(old.work_mode,'') AND internship=old.internship;
 DELETE FROM catalogue_filter_counts WHERE n=0 AND source_id=old.source_id AND work_mode=coalesce(old.work_mode,'') AND internship=old.internship;
 UPDATE catalogue_filter_days SET n=n-1 WHERE old.status='OPEN' AND old.published_at IS NOT NULL AND source_id=old.source_id AND work_mode=coalesce(old.work_mode,'') AND internship=old.internship AND day=substr(old.published_at,1,10);
 DELETE FROM catalogue_filter_days WHERE n=0 AND source_id=old.source_id AND work_mode=coalesce(old.work_mode,'') AND internship=old.internship AND day=substr(old.published_at,1,10);

 INSERT INTO catalogue_filter_counts(source_id,work_mode,internship,n)
 SELECT new.source_id,coalesce(new.work_mode,''),new.internship,1 WHERE new.status='OPEN'
 ON CONFLICT(source_id,work_mode,internship) DO UPDATE SET n=n+1;
 INSERT INTO catalogue_filter_days(source_id,work_mode,internship,day,n)
 SELECT new.source_id,coalesce(new.work_mode,''),new.internship,substr(new.published_at,1,10),1 WHERE new.status='OPEN' AND new.published_at IS NOT NULL
 ON CONFLICT(source_id,work_mode,internship,day) DO UPDATE SET n=n+1;
END;
INSERT INTO catalogue_meta(key,value) VALUES('filter_counts','source-facets-v1') ON CONFLICT(key) DO UPDATE SET value=excluded.value;
COMMIT;
