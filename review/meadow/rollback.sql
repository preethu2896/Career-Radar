-- Only after disabling clients and securing an authorized recovery copy.
drop function public.confirm_professional(bigint,jsonb);
drop table public.candidate_professional_details;
drop function public.valid_professional(jsonb);
