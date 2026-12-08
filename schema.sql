-- Run this entire file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (char_length(username) between 3 and 24),
  email text unique not null,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  sender_visible boolean not null default true,
  recipient_visible boolean not null default true,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index if not exists messages_pair_time on public.messages(sender_id,recipient_id,created_at);

alter table public.profiles enable row level security;
alter table public.messages enable row level security;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
create policy "users can see own profile" on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());
create policy "profile owner can update own profile" on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid());
create policy "message participants can read visible copy" on public.messages for select to authenticated using (
 (sender_id=auth.uid() and sender_visible) or (recipient_id=auth.uid() and recipient_visible) or public.is_admin()
);
create policy "sender can create message" on public.messages for insert to authenticated with check (sender_id=auth.uid() and sender_id<>recipient_id);
-- Users cannot directly change visibility flags. The security-definer logout function
-- changes only the current user's copy.
revoke update on public.messages from authenticated;

create or replace function public.clear_my_chat_copies() returns void language plpgsql security definer set search_path=public as $$
begin
 update public.messages set sender_visible=false where sender_id=auth.uid() and sender_visible=true;
 update public.messages set recipient_visible=false where recipient_id=auth.uid() and recipient_visible=true;
end; $$;
grant execute on function public.clear_my_chat_copies() to authenticated;

create or replace function public.search_users(search_term text)
returns table(id uuid, username text)
language sql stable security definer set search_path=public as $$
 select p.id,p.username from public.profiles p
 where auth.uid() is not null and p.id<>auth.uid()
 and lower(p.username) like '%'||lower(search_term)||'%'
 order by p.username limit 20;
$$;
grant execute on function public.search_users(text) to authenticated;

create or replace function public.email_for_username(wanted_username text) returns text
language sql stable security definer set search_path=public as $$
 select email from public.profiles where lower(username)=lower(wanted_username) limit 1;
$$;
grant execute on function public.email_for_username(text) to anon, authenticated;

create or replace function public.admin_delete_profile(target_user uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Admin access required'; end if;
 -- Deletes profile and related messages. Delete the Auth user from Supabase Dashboard > Authentication > Users.
 delete from auth.users where id=target_user
   and not exists(select 1 from public.profiles where id=target_user and role='admin');
end; $$;
grant execute on function public.admin_delete_profile(uuid) to authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path=public as $$
declare uname text;
begin
 uname := coalesce(nullif(new.raw_user_meta_data->>'username',''), split_part(new.email,'@',1));
 insert into public.profiles(id,username,email) values(new.id,uname,new.email);
 return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- After creating your admin account through the website, run this once:
-- update public.profiles set role='admin' where lower(email)='ruelareja1219@gmail.com';
-- IMPORTANT: Admin authority is assigned in the database, never by a browser-side PIN.
-- Enable Realtime for public.messages in Database > Publications if it is not already enabled.
