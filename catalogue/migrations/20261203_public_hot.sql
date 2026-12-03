CREATE TABLE IF NOT EXISTS public_jobs (
 id TEXT NOT NULL UNIQUE, company_id TEXT NOT NULL, source_id TEXT NOT NULL,
 company_slug TEXT NOT NULL, role_slug TEXT NOT NULL, title TEXT NOT NULL,
 company TEXT NOT NULL, location TEXT, workMode TEXT, experience TEXT, postedAt TEXT,
 expires_at TEXT NOT NULL, search_text TEXT NOT NULL, record_json TEXT NOT NULL, model_generation TEXT NOT NULL DEFAULT '',
 UNIQUE(company_slug,role_slug)
);
CREATE INDEX IF NOT EXISTS public_jobs_source ON public_jobs(source_id);
CREATE TABLE IF NOT EXISTS public_job_details(id TEXT NOT NULL UNIQUE,description TEXT NOT NULL,content_hash TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS public_companies(id TEXT NOT NULL UNIQUE,profile_path TEXT NOT NULL UNIQUE,name TEXT NOT NULL,search_text TEXT NOT NULL,record_json TEXT NOT NULL,eligibility_json TEXT NOT NULL DEFAULT '[]',model_generation TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS public_sets(key TEXT PRIMARY KEY,members TEXT NOT NULL,n INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS public_catalogue_state(id INTEGER PRIMARY KEY CHECK(id=1),manifest TEXT NOT NULL);
CREATE VIRTUAL TABLE IF NOT EXISTS public_jobs_fts USING fts5(search_text,content='public_jobs',content_rowid='rowid',tokenize='unicode61 remove_diacritics 2',prefix='2 3');
CREATE VIRTUAL TABLE IF NOT EXISTS public_companies_fts USING fts5(search_text,content='public_companies',content_rowid='rowid',tokenize='unicode61 remove_diacritics 2',prefix='2 3');
CREATE VIRTUAL TABLE IF NOT EXISTS public_jobs_vocab USING fts5vocab(public_jobs_fts,'instance');
CREATE VIRTUAL TABLE IF NOT EXISTS public_companies_vocab USING fts5vocab(public_companies_fts,'instance');
CREATE VIRTUAL TABLE IF NOT EXISTS public_jobs_terms USING fts5vocab(public_jobs_fts,'row');
CREATE VIRTUAL TABLE IF NOT EXISTS public_companies_terms USING fts5vocab(public_companies_fts,'row');
CREATE TABLE IF NOT EXISTS public_rowid_sequence(id INTEGER PRIMARY KEY CHECK(id=1),highwater INTEGER NOT NULL,company_highwater INTEGER NOT NULL DEFAULT 0);
CREATE TRIGGER IF NOT EXISTS public_jobs_ai AFTER INSERT ON public_jobs BEGIN INSERT INTO public_jobs_fts(rowid,search_text)VALUES(new.rowid,new.search_text); END;
CREATE TRIGGER IF NOT EXISTS public_jobs_ad AFTER DELETE ON public_jobs BEGIN INSERT INTO public_jobs_fts(public_jobs_fts,rowid,search_text)VALUES('delete',old.rowid,old.search_text); END;
CREATE TRIGGER IF NOT EXISTS public_jobs_au AFTER UPDATE OF search_text ON public_jobs WHEN old.search_text<>new.search_text BEGIN INSERT INTO public_jobs_fts(public_jobs_fts,rowid,search_text)VALUES('delete',old.rowid,old.search_text); INSERT INTO public_jobs_fts(rowid,search_text)VALUES(new.rowid,new.search_text); END;
CREATE TRIGGER IF NOT EXISTS public_companies_ai AFTER INSERT ON public_companies BEGIN INSERT INTO public_companies_fts(rowid,search_text)VALUES(new.rowid,new.search_text); END;
CREATE TRIGGER IF NOT EXISTS public_companies_ad AFTER DELETE ON public_companies BEGIN INSERT INTO public_companies_fts(public_companies_fts,rowid,search_text)VALUES('delete',old.rowid,old.search_text); END;
CREATE TRIGGER IF NOT EXISTS public_companies_au AFTER UPDATE OF search_text ON public_companies WHEN old.search_text<>new.search_text BEGIN INSERT INTO public_companies_fts(public_companies_fts,rowid,search_text)VALUES('delete',old.rowid,old.search_text); INSERT INTO public_companies_fts(rowid,search_text)VALUES(new.rowid,new.search_text); END;
