-- Pidgin Word becomes "Yarn Am": guess the missing word in a sentence, not a letter grid.
-- Games played under the old rules (test plays) are removed.
delete from public.word_games;

drop function public.get_word_today();
drop function public.submit_guess(date, text);
drop function private.word_state(uuid, date);
drop function private.score(text, text);

update private.words set meaning = 'Small party snacks.' where word = 'CHOPS';  -- old text gave the word away

-- A puzzle one partner writes for the other. Private: only functions can read it.
create table private.sent_puzzles (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references public.profiles on delete cascade,
  recipient_id  uuid not null references public.profiles on delete cascade,
  word          text not null check (word ~ '^[A-Z]{3,12}$'),
  sentence      text not null check (char_length(sentence) between 1 and 200),
  hint          text not null check (char_length(hint) between 1 and 200),
  note          text not null check (char_length(note) between 1 and 500),
  delivered_day date,  -- null while waiting for the recipient's next new puzzle
  created_at    timestamptz not null default now()
);
create unique index one_waiting_puzzle on private.sent_puzzles (author_id) where delivered_day is null;
alter table private.sent_puzzles enable row level security;

alter table public.word_games
  drop column marks,
  drop constraint word_games_guesses_check,
  add constraint word_games_guesses_check check (cardinality(guesses) <= 4),
  add column puzzle_id uuid references private.sent_puzzles on delete cascade,
  add column word_id int references private.words;
-- The browser no longer reads this table directly.
drop policy read_own_games on public.word_games;
revoke all on public.word_games from anon, authenticated;

create function private.partner_of(p_user uuid) returns uuid
  language sql stable security definer set search_path = '' as $$
  select them.user_id from public.pair_members me
  join public.pair_members them on them.pair_id = me.pair_id and them.user_id <> me.user_id
  where me.user_id = p_user $$;

-- What the caller may see of a game. Clues unlock one miss at a time.
create function private.yarn_state(p_user uuid, p_day date) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  g public.word_games;
  s private.sent_puzzles;
  w private.words;
  answer text;
  sentence text;
  hint text;
  misses int;
  done boolean;
begin
  select * into g from public.word_games where user_id = p_user and day = p_day;
  if g.puzzle_id is not null then
    select * into s from private.sent_puzzles where id = g.puzzle_id;
    answer := s.word; sentence := s.sentence; hint := s.hint;
  else
    select * into w from private.words where id = g.word_id;
    answer := w.word; sentence := w.example; hint := w.meaning;
  end if;
  done := g.status <> 'playing';
  misses := cardinality(g.guesses) - case when g.status = 'won' then 1 else 0 end;

  return jsonb_strip_nulls(jsonb_build_object(
    'day', p_day,
    'from', (select display_name from public.profiles where id = s.author_id),
    'sentence', regexp_replace(sentence, answer, '___', 'gi'),
    'length', char_length(answer),
    'guesses', to_jsonb(g.guesses),
    'status', g.status,
    'hint', case when done or misses >= 1 then hint end,
    'firstLetter', case when done or misses >= 2 then left(answer, 1) end,
    'lastLetter', case when done or misses >= 3 then right(answer, 1) end,
    'answer', case when done then answer end,
    'note', case when g.status = 'won' then s.note end));
end $$;

-- Gives the caller today's puzzle, choosing it the first time: a waiting one from
-- their partner if there is one, otherwise the word of the day.
create function private.open_yarn(p_user uuid, p_day date) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  sent uuid;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  if exists (select 1 from public.word_games where user_id = p_user and day = p_day) then
    return;
  end if;
  update private.sent_puzzles set delivered_day = p_day
    where recipient_id = p_user and delivered_day is null
      and author_id = private.partner_of(p_user)
    returning id into sent;
  insert into public.word_games (user_id, day, puzzle_id, word_id)
    values (p_user, p_day, sent,
            case when sent is null then (private.word_for(p_day)).id end);
end $$;

create function public.get_yarn() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.me(); today date := private.lagos_today();
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  perform private.open_yarn(uid, today);
  return private.yarn_state(uid, today);
end $$;

-- For the home screen. Does not open the puzzle, so a partner can still send one.
create function public.peek_yarn() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  today date := private.lagos_today();
  g public.word_games;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select * into g from public.word_games where user_id = uid and day = today;
  return jsonb_build_object(
    'status', coalesce(g.status, 'new'),
    'used', coalesce(cardinality(g.guesses), 0),
    'from', (select p.display_name from private.sent_puzzles s
             join public.profiles p on p.id = s.author_id
             where case when g.user_id is null
                   then s.recipient_id = uid and s.delivered_day is null
                        and s.author_id = private.partner_of(uid)
                   else s.id = g.puzzle_id end
             limit 1));
end $$;

create function public.guess_yarn(p_day date, p_guess text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  today date := private.lagos_today();
  guess text := upper(btrim(p_guess));
  g public.word_games;
  answer text;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_day is distinct from today then raise exception 'day_changed'; end if;
  perform private.open_yarn(uid, today);
  select * into g from public.word_games where user_id = uid and day = today for update;
  if g.status <> 'playing' then raise exception 'game_over'; end if;
  select coalesce(
    (select word from private.sent_puzzles where id = g.puzzle_id),
    (select word from private.words where id = g.word_id)) into answer;
  if guess is null or guess !~ '^[A-Z]+$' or char_length(guess) <> char_length(answer) then
    raise exception 'bad_length';
  end if;

  update public.word_games set
    guesses = g.guesses || guess,
    status = case
      when guess = answer then 'won'
      when cardinality(g.guesses) + 1 >= 4 then 'lost'
      else 'playing' end
    where user_id = uid and day = today;
  return private.yarn_state(uid, today);
end $$;

-- Writes, or replaces, the puzzle waiting for the caller's partner.
create function public.send_yarn(p_word text, p_sentence text, p_hint text, p_note text)
  returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  partner uuid;
  w text := upper(btrim(p_word));
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  partner := private.partner_of(uid);
  if partner is null then raise exception 'no_partner'; end if;
  if w is null or w !~ '^[A-Z]{3,12}$' then raise exception 'bad_word'; end if;
  if strpos(upper(p_sentence), w) = 0 then raise exception 'word_missing'; end if;
  if strpos(upper(p_hint), w) > 0 then raise exception 'gives_away'; end if;
  insert into private.sent_puzzles (author_id, recipient_id, word, sentence, hint, note)
    values (uid, partner, w, btrim(p_sentence), btrim(p_hint), btrim(p_note))
    on conflict (author_id) where delivered_day is null do update set
      recipient_id = excluded.recipient_id, word = excluded.word,
      sentence = excluded.sentence, hint = excluded.hint, note = excluded.note;
end $$;

-- The caller's own side: what is waiting, how the last one went, and notes they have opened.
create function public.get_mailbox() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.me();
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  return jsonb_build_object(
    'partnerName', (select display_name from public.profiles where id = private.partner_of(uid)),
    'waiting', (select jsonb_build_object('word', word, 'sentence', sentence, 'hint', hint, 'note', note)
                from private.sent_puzzles where author_id = uid and delivered_day is null),
    'last', (select jsonb_build_object('word', s.word, 'day', s.delivered_day,
                    'status', g.status, 'guesses', to_jsonb(g.guesses))
             from private.sent_puzzles s
             join public.word_games g on g.puzzle_id = s.id and g.user_id = s.recipient_id
             where s.author_id = uid order by s.delivered_day desc limit 1),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day, 'word', s.word, 'note', s.note,
                       'from', p.display_name) order by g.day desc)
      from public.word_games g
      join private.sent_puzzles s on s.id = g.puzzle_id
      join public.profiles p on p.id = s.author_id
      where g.user_id = uid and g.status = 'won'), '[]'));
end $$;

revoke execute on function
  private.partner_of(uuid), private.yarn_state(uuid, date), private.open_yarn(uuid, date)
  from public, anon, authenticated;
revoke execute on function
  public.get_yarn(), public.peek_yarn(), public.guess_yarn(date, text),
  public.send_yarn(text, text, text, text), public.get_mailbox()
  from public, authenticated;
grant execute on function
  public.get_yarn(), public.peek_yarn(), public.guess_yarn(date, text),
  public.send_yarn(text, text, text, text), public.get_mailbox()
  to anon;
