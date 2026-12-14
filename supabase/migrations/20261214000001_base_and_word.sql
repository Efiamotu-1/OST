create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon;     -- only for RLS helper functions

create function private.lagos_day(ts timestamptz) returns date
  language sql immutable set search_path = ''
  as $$ select (ts at time zone 'Africa/Lagos')::date $$;

create function private.lagos_today() returns date
  language sql stable set search_path = ''
  as $$ select private.lagos_day(now()) $$;

create table private.words (
  id      serial primary key,
  word    text not null unique check (word ~ '^[A-Z]{5}$'),
  meaning text not null,
  example text not null
);
create table private.daily_words (
  day     date primary key,
  word_id int not null references private.words
);
alter table private.words enable row level security;
alter table private.daily_words enable row level security;

create table public.profiles (
  id           uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 30),
  created_at   timestamptz not null default now()
);

-- No sign-in: each browser makes a random secret and sends it as the x-player-key header.
-- Only its hash is stored, apart from the profile, so a partner can never see it.
create table private.player_keys (
  key_hash  bytea primary key,
  player_id uuid not null unique references public.profiles on delete cascade
);
alter table private.player_keys enable row level security;

create function private.key_hash() returns bytea
  language sql stable set search_path = '' as $$
  select case when length(k) >= 32 then sha256(convert_to(k, 'UTF8')) end
  from (select nullif(current_setting('request.headers', true), '')::json ->> 'x-player-key' as k) h $$;

-- The calling player, or null.
create function private.me() returns uuid
  language sql stable security definer set search_path = '' as $$
  select player_id from private.player_keys where key_hash = private.key_hash() $$;

create table public.word_games (
  user_id uuid not null references public.profiles on delete cascade,
  day     date not null,
  guesses text[] not null default '{}',
  marks   text[] not null default '{}',
  status  text not null default 'playing' check (status in ('playing','won','lost')),
  primary key (user_id, day),
  check (cardinality(guesses) <= 6)
);

alter table public.profiles enable row level security;
alter table public.word_games enable row level security;

revoke all on public.profiles, public.word_games from anon, authenticated;
grant select on public.profiles, public.word_games to anon;

create policy read_own_games on public.word_games for select to anon
  using (user_id = private.me());

-- Two passes, so repeated letters are only coloured as often as they occur.
create function private.score(answer text, guess text) returns text
  language plpgsql immutable set search_path = '' as $$
declare
  result text[] := array['x','x','x','x','x'];
  spare  text := '';
  i int;
  at int;
begin
  for i in 1..5 loop
    if substr(guess, i, 1) = substr(answer, i, 1) then
      result[i] := 'g';
    else
      spare := spare || substr(answer, i, 1);
    end if;
  end loop;
  for i in 1..5 loop
    if result[i] <> 'g' then
      at := strpos(spare, substr(guess, i, 1));
      if at > 0 then
        result[i] := 'y';
        spare := overlay(spare placing '' from at for 1);
      end if;
    end if;
  end loop;
  return array_to_string(result, '');
end $$;

-- Picks (once) the word for a day: never-used words first, then the oldest.
create function private.word_for(p_day date) returns private.words
  language plpgsql security definer set search_path = '' as $$
declare w private.words;
begin
  if not exists (select 1 from private.daily_words d where d.day = p_day) then
    insert into private.daily_words (day, word_id)
    select p_day, c.id
    from private.words c
    left join private.daily_words d on d.word_id = c.id
    group by c.id
    order by max(d.day) asc nulls first, random()
    limit 1
    on conflict (day) do nothing;
  end if;
  select c.* into w from private.daily_words d
    join private.words c on c.id = d.word_id
    where d.day = p_day;
  if w.id is null then raise exception 'no_words'; end if;
  return w;
end $$;

-- The answer is included only once the caller's game is over.
create function private.word_state(p_user uuid, p_day date) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  g public.word_games;
  w private.words;
  state jsonb;
begin
  select * into g from public.word_games where user_id = p_user and day = p_day;
  state := jsonb_build_object(
    'day', p_day,
    'guesses', to_jsonb(coalesce(g.guesses, '{}')),
    'marks', to_jsonb(coalesce(g.marks, '{}')),
    'status', coalesce(g.status, 'playing'));
  if g.status in ('won','lost') then
    w := private.word_for(p_day);
    state := state || jsonb_build_object(
      'answer', w.word, 'meaning', w.meaning, 'example', w.example);
  end if;
  return state;
end $$;

create function public.whoami() returns uuid
  language sql stable security definer set search_path = '' as $$ select private.me() $$;

-- Creates the player for this browser's key, or renames them.
create function public.register(p_name text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  hash bytea := private.key_hash();
  uid uuid := private.me();
begin
  if hash is null then raise exception 'no_key'; end if;
  if uid is null then
    insert into public.profiles (display_name) values (btrim(p_name)) returning id into uid;
    insert into private.player_keys values (hash, uid);
  else
    update public.profiles set display_name = btrim(p_name) where id = uid;
  end if;
  return uid;
end $$;

create function public.get_word_today() returns jsonb
  language plpgsql security definer set search_path = '' as $$
begin
  if private.me() is null then raise exception 'not_signed_in'; end if;
  return private.word_state(private.me(), private.lagos_today());
end $$;

create function public.submit_guess(p_day date, p_guess text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  today date := private.lagos_today();
  guess text := upper(p_guess);
  g public.word_games;
  w private.words;
  mark text;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_day is distinct from today then raise exception 'day_changed'; end if;
  if guess is null or guess !~ '^[A-Z]{5}$' then raise exception 'bad_guess'; end if;

  w := private.word_for(today);
  insert into public.word_games (user_id, day) values (uid, today)
    on conflict do nothing;
  select * into g from public.word_games
    where user_id = uid and day = today for update;
  if g.status <> 'playing' then raise exception 'game_over'; end if;

  mark := private.score(w.word, guess);
  update public.word_games set
    guesses = g.guesses || guess,
    marks = g.marks || mark,
    status = case
      when mark = 'ggggg' then 'won'
      when cardinality(g.guesses) + 1 >= 6 then 'lost'
      else 'playing' end
    where user_id = uid and day = today;

  return private.word_state(uid, today);
end $$;

create function public.get_word_streak() returns jsonb
  language sql stable security definer set search_path = '' as $$
  with runs as (
    select max(day) as last_day, count(*)::int as len
    from (
      select day, day - (row_number() over (order by day))::int as grp
      from public.word_games
      where user_id = private.me() and status = 'won'
    ) s
    group by grp
  )
  select jsonb_build_object(
    'current', coalesce((
      select len from runs
      where last_day >= private.lagos_today() - 1
        and not exists (
          select 1 from public.word_games
          where user_id = private.me() and day = private.lagos_today() and status = 'lost')
      order by last_day desc limit 1), 0),
    'best', coalesce((select max(len) from runs), 0))
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.me() to anon;
revoke execute on function
  public.whoami(), public.register(text), public.get_word_today(),
  public.submit_guess(date, text), public.get_word_streak()
  from public, authenticated;
grant execute on function
  public.whoami(), public.register(text), public.get_word_today(),
  public.submit_guess(date, text), public.get_word_streak()
  to anon;
