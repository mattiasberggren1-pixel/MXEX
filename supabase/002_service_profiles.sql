-- Delade serviceprofiler: användare delar sitt anpassade schema för en modell, andra kan använda det.
create table if not exists public.service_profiles (
  id uuid primary key default gen_random_uuid(),
  model_id text not null,
  year int not null,
  title text not null check (char_length(title) between 1 and 80),
  items jsonb not null,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  uses int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists service_profiles_model on public.service_profiles (model_id);
alter table public.service_profiles enable row level security;

drop policy if exists "alla kan läsa" on public.service_profiles;
create policy "alla kan läsa" on public.service_profiles for select to anon, authenticated using (true);
drop policy if exists "inloggad delar eget" on public.service_profiles;
create policy "inloggad delar eget" on public.service_profiles for insert to authenticated with check (author_id = auth.uid());
drop policy if exists "tar bort eget" on public.service_profiles;
create policy "tar bort eget" on public.service_profiles for delete to authenticated using (author_id = auth.uid());

grant select on public.service_profiles to anon, authenticated;
grant insert, delete on public.service_profiles to authenticated;

-- Räknar hur många som använt ett schema (utan att ge skrivrätt till tabellen).
create or replace function public.use_service_profile(pid uuid) returns void
language sql security definer set search_path = public as
$$ update public.service_profiles set uses = uses + 1 where id = pid $$;
grant execute on function public.use_service_profile(uuid) to anon, authenticated;

-- Liten tabell som håll-vaken-anropet läser (ger 200 i stället för 401, så det räknas som aktivitet).
create table if not exists public.keepalive (id int primary key);
insert into public.keepalive values (1) on conflict do nothing;
alter table public.keepalive enable row level security;
drop policy if exists "läs" on public.keepalive;
create policy "läs" on public.keepalive for select to anon using (true);
grant select on public.keepalive to anon;
