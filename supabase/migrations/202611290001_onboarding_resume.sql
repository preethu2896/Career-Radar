begin;
-- Gate future completion only. Existing completed accounts retain profile access
-- and may remove their PDF. Metadata can only be committed by manage-resume.
create function public.require_onboarding_resume()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.onboarding_complete is not true then return new; end if;
  if tg_op = 'UPDATE' then
    if old.onboarding_complete is true then return new; end if;
  else
    -- INSERT triggers run before ON CONFLICT UPDATE on profile upserts.
    if exists(select 1 from public.profiles where id=new.id and onboarding_complete is true) then return new; end if;
  end if;
  if not exists(select 1 from public.candidate_resumes where user_id=new.id) then
    raise check_violation using message = 'Upload and save your PDF résumé to continue.';
  end if;
  return new;
end;
$$;
revoke all on function public.require_onboarding_resume() from public;
create trigger profiles_require_onboarding_resume
before insert or update of onboarding_complete on public.profiles
for each row execute function public.require_onboarding_resume();
commit;
