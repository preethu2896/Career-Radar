begin;
-- Retire the feature without deleting retained user records. Account deletion
-- continues through the service-role backend. Browser clients cannot read or mutate.
revoke all on public.candidate_applications, public.candidate_saved_companies from public, anon, authenticated;
create policy "retired applications unavailable" on public.candidate_applications as restrictive for all to anon, authenticated using(false) with check(false);
create policy "retired saved companies unavailable" on public.candidate_saved_companies as restrictive for all to anon, authenticated using(false) with check(false);
commit;
