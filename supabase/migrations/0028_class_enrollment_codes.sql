-- Guest class access: one admin-managed enrollment code per class (or several
-- codes per class for rotation). A code grants access to that class's public
-- learning content; it never creates a profile and is not an auth credential.
-- Service-role only, matching every other catalog table.

create table if not exists public.class_enrollment_codes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  code text not null unique,
  code_normalized text not null unique,
  label text not null default '',
  is_active boolean not null default true,
  expires_at timestamptz,
  max_uses integer check (max_uses is null or max_uses > 0),
  use_count integer not null default 0 check (use_count >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists idx_enrollment_codes_class
  on public.class_enrollment_codes(class_id);
create index if not exists idx_enrollment_codes_active
  on public.class_enrollment_codes(is_active, expires_at);

-- Canonical shape: uppercase, printable, and a normalized key so a student can
-- enter `gq 7f3k 9m2x` for the stored `GQ-7F3K-9M2X`.
create or replace function public.normalize_enrollment_code(value text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(value, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create or replace function public.class_enrollment_code_before_write()
returns trigger
language plpgsql
as $$
begin
  new.code := upper(btrim(new.code));
  new.code_normalized := public.normalize_enrollment_code(new.code);
  if char_length(new.code_normalized) < 6 then
    raise exception 'Enrollment codes must contain at least 6 letters or digits.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enrollment_code_normalize on public.class_enrollment_codes;
create trigger trg_enrollment_code_normalize
  before insert or update of code on public.class_enrollment_codes
  for each row execute function public.class_enrollment_code_before_write();

-- Atomic redemption: increments usage only while the code is active, unexpired
-- and below its usage cap. Concurrent verifications therefore cannot overrun
-- the cap. Guest content reads call the non-consuming lookup instead.
create or replace function public.consume_class_enrollment_code(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  updated integer;
begin
  update public.class_enrollment_codes
     set use_count = use_count + 1,
         last_used_at = now()
   where id = p_id
     and is_active
     and (expires_at is null or expires_at > now())
     and (max_uses is null or use_count < max_uses);
  get diagnostics updated = row_count;
  return updated > 0;
end;
$$;

alter table public.class_enrollment_codes enable row level security;

do $mig$
begin
  if to_regrole('anon') is not null then
    revoke all on public.class_enrollment_codes from anon;
    revoke execute on function public.consume_class_enrollment_code(uuid) from anon;
  end if;
  if to_regrole('authenticated') is not null then
    revoke all on public.class_enrollment_codes from authenticated;
    revoke execute on function public.consume_class_enrollment_code(uuid) from authenticated;
  end if;
  if to_regrole('service_role') is not null then
    grant select, insert, update, delete on public.class_enrollment_codes to service_role;
    grant execute on function public.consume_class_enrollment_code(uuid) to service_role;
  end if;
end
$mig$;

notify pgrst, 'reload schema';
