-- NIGHTCHAT public phone numbers
alter table public.profiles
  add column if not exists phone_number text;

-- Assign the reserved NIGHTCHAT number to the owner's existing profile.
update public.profiles p
set phone_number = '+123467691488'
from auth.users u
where u.id = p.id
  and lower(u.email) = 'sava.nvkz@gmail.com';

-- Keep the reserved number fixed for the owner account.
create or replace function public.keep_nightchat_owner_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from auth.users u
    where u.id = new.id
      and lower(u.email) = 'sava.nvkz@gmail.com'
  ) then
    new.phone_number := '+123467691488';
  end if;
  return new;
end;
$$;

drop trigger if exists keep_nightchat_owner_number on public.profiles;
create trigger keep_nightchat_owner_number
before insert or update of phone_number on public.profiles
for each row execute function public.keep_nightchat_owner_number();

-- Ensure newly registered accounts receive the phone entered in the signup form.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_username text;
  new_phone text;
begin
  new_username := coalesce(
    nullif(new.raw_user_meta_data ->> 'username', ''),
    'user_' || substr(new.id::text, 1, 8)
  );
  new_phone := nullif(trim(new.raw_user_meta_data ->> 'phone_number'), '');

  if lower(coalesce(new.email, '')) = 'sava.nvkz@gmail.com' then
    new_phone := '+123467691488';
  end if;

  insert into public.profiles (id, username, phone_number)
  values (new.id, new_username, new_phone)
  on conflict (id) do update
    set phone_number = excluded.phone_number;

  return new;
end;
$$;

-- Backfill the reserved number in case the profile existed before this migration.
update public.profiles p
set phone_number = '+123467691488'
from auth.users u
where u.id = p.id
  and lower(u.email) = 'sava.nvkz@gmail.com';
