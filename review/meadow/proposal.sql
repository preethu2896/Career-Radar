-- Disposable review only. Never pass an account ID to the writer.
create function public.valid_professional(d jsonb) returns boolean
language plpgsql immutable strict set search_path='' as $$
declare k text; v jsonb; entry jsonb; field text; value_part jsonb; allowed text[];
begin
 if jsonb_typeof(d)<>'object' or octet_length(d::text)>65536 then return false; end if;
 for k,v in select * from jsonb_each(d) loop
  if k not in ('Headline','Summary','Experience','Internships','Education','Projects','Certifications','Achievements','Languages','Publications','Volunteering','Links','Experience estimate') or jsonb_typeof(v)<>'array' then return false; end if;
  if jsonb_array_length(v)>(case when k in ('Headline','Summary','Experience estimate') then 1 else 50 end) then return false; end if;
  for entry in select value from jsonb_array_elements(v) loop
   if jsonb_typeof(entry)<>'object' or not entry ?& array['source','revision','fields']
     or entry-array['source','revision','fields']<>'{}'::jsonb
     or coalesce(entry->>'source','') not in ('extracted','confirmed','manual')
     or jsonb_typeof(entry->'revision')<>'number' or (entry->>'revision')!~'^[0-9]{1,10}$'
     or jsonb_typeof(entry->'fields')<>'object' or entry->'fields'='{}'::jsonb then return false; end if;
   allowed:=case k
    when 'Experience' then array['role','employer','period','contract']
    when 'Internships' then array['role','organization','period','details']
    when 'Education' then array['qualification','institution','period','grade']
    when 'Projects' then array['title','description','tools','contribution']
    when 'Certifications' then array['title','issuer','issued','credential']
    when 'Publications' then array['title','venue','date','link']
    when 'Volunteering' then array['role','organization','period','contribution']
    when 'Languages' then array['language','level']
    else array['text'] end;
   if (entry->'fields') ? 'text' then allowed:=array['text']; end if;
   for field,value_part in select * from jsonb_each(entry->'fields') loop
    if not(field=any(allowed)) or jsonb_typeof(value_part)<>'string' or length(trim(value_part#>>'{}'))=0
     or length(value_part#>>'{}')>1200 or (value_part#>>'{}')~'[<>]' then return false; end if;
    if (k='Links' or field='link') and (value_part#>>'{}')!~'^https://[A-Za-z0-9.-]+[.][A-Za-z]+(/[^[:space:]@?#]*)?$' then return false; end if;
   end loop;
  end loop;
 end loop;
 return true;
end $$;
create table public.candidate_professional_details(
 user_id uuid primary key references public.candidate_accounts(id) on delete cascade,
 sections jsonb not null check(public.valid_professional(sections)),
 revision bigint not null default 1 check(revision>0),
 updated_at timestamptz not null default now());
alter table public.candidate_professional_details enable row level security;
revoke all on public.candidate_professional_details from public,anon,authenticated;
grant select on public.candidate_professional_details to authenticated;
create policy read_own on public.candidate_professional_details for select to authenticated
using (user_id=(select public.current_candidate_id()));
create function public.confirm_professional(expected bigint, reviewed jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=public.current_candidate_id(); result bigint;
begin
 if owner_id is null then raise exception 'Unauthorized'; end if;
 if expected=0 then
 insert into public.candidate_professional_details(user_id,sections) values(owner_id,reviewed)
 on conflict do nothing returning revision into result;
 else
 update public.candidate_professional_details set sections=reviewed,revision=revision+1,updated_at=now()
 where user_id=owner_id and revision=expected returning revision into result;
 end if;
 if result is null then raise exception 'Refresh and review again'; end if;
 return result;
end $$;
revoke all on function public.confirm_professional(bigint,jsonb),public.valid_professional(jsonb) from public,anon,authenticated;
grant execute on function public.confirm_professional(bigint,jsonb) to authenticated;
