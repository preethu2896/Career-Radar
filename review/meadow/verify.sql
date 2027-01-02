begin read only;
select version from supabase_migrations.schema_migrations order by version;
select table_name,column_name,data_type,column_default,is_nullable from information_schema.columns where table_schema='public' and (table_name in ('profiles','candidate_accounts','candidate_resumes','candidate_identity_links') or table_name like '%resume%');
select conrelid::regclass,conname,pg_get_constraintdef(oid) from pg_constraint where conrelid::regclass::text ~ 'candidate|resume|profiles' or confrelid='public.candidate_accounts'::regclass;
select tablename,indexdef from pg_indexes where schemaname='public' and tablename ~ 'candidate|resume|profiles';
select tgrelid::regclass,pg_get_triggerdef(oid),tgfoid::regprocedure from pg_trigger where not tgisinternal and tgrelid::regclass::text ~ 'candidate|resume|profiles';
select oid::regprocedure,prosecdef,proacl,pg_get_functiondef(oid) from pg_proc where pronamespace='public'::regnamespace and prokind='f' and (proname ~ 'candidate|resume|profile|onboard' or oid in(select tgfoid from pg_trigger where tgrelid::regclass::text ~ 'candidate|resume|profiles'));
select relname,relrowsecurity,relforcerowsecurity,relacl from pg_class where relnamespace in ('public'::regnamespace,'storage'::regnamespace) and relname ~ 'candidate|resume|profiles|objects';
select * from pg_policies where schemaname in ('public','storage') and tablename ~ 'candidate|resume|profiles|objects';
select r,t,p,has_table_privilege(r,t,p) from unnest(array['anon','authenticated','service_role']) r cross join unnest(array['public.profiles','public.candidate_resumes','public.candidate_accounts','storage.objects']) t cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) p;
select id,public,file_size_limit,allowed_mime_types from storage.buckets where id='candidate-resumes';
rollback;
-- Review outputs privately. Verify manage-resume and account-settings versions,
-- JWT configuration and operation limits separately in Edge Functions dashboard.
