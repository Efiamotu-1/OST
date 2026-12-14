-- Yarn Am: endless rounds instead of one a day, and words in English or Pidgin.

drop function public.get_yarn();
drop function public.peek_yarn();
drop function public.guess_yarn(date, text);
drop function public.send_yarn(text, text, text, text);
drop function public.get_mailbox();
drop function public.get_word_streak();
drop function private.yarn_state(uuid, date);
drop function private.open_yarn(uuid, date);
drop function private.word_for(date);
drop table private.daily_words;

alter table private.words add column language text not null default 'pidgin'
  check (language in ('pidgin','english'));
alter table private.words  -- was exactly five letters
  drop constraint words_word_check,
  add constraint words_word_check check (word ~ '^[A-Z]{3,12}$');

drop index private.one_waiting_puzzle;  -- any number can now queue up
alter table private.sent_puzzles
  add column language text not null default 'pidgin' check (language in ('pidgin','english')),
  add column delivered_at timestamptz;
update private.sent_puzzles set delivered_at = delivered_day where delivered_day is not null;
alter table private.sent_puzzles drop column delivered_day;

-- One row per round. seq gives the order they were played in.
update public.word_games g set status = 'lost'
  where status = 'playing'
    and day < (select max(day) from public.word_games x where x.user_id = g.user_id);
alter table public.word_games
  drop constraint word_games_pkey,
  add column id uuid not null default gen_random_uuid() primary key,
  add column seq bigserial;
alter table public.word_games alter column day set default private.lagos_today();
-- Number existing rounds oldest first (the update above can shuffle their storage order).
with ordered as (select id, row_number() over (order by day) as n from public.word_games)
update public.word_games g set seq = o.n from ordered o where o.id = g.id;
select setval(pg_get_serial_sequence('public.word_games', 'seq'),
              greatest((select max(seq) from public.word_games), 1));
create unique index one_round_in_play on public.word_games (user_id) where status = 'playing';

-- What the caller may see of a round. Clues unlock one miss at a time.
create function private.yarn_state(p_game uuid) returns jsonb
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
  select * into g from public.word_games where id = p_game;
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
    'id', g.id,
    'language', coalesce(s.language, w.language),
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

create function private.latest_game(p_user uuid) returns public.word_games
  language sql stable security definer set search_path = '' as $$
  select * from public.word_games where user_id = p_user order by seq desc limit 1 $$;

-- Starts a round: a puzzle from the partner if one is waiting, otherwise the word
-- this player has never had (or had longest ago).
create function private.new_round(p_user uuid) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  sent uuid;
  word int;
  game uuid;
begin
  update private.sent_puzzles set delivered_at = now()
    where id = (select id from private.sent_puzzles
                where recipient_id = p_user and delivered_at is null
                  and author_id = private.partner_of(p_user)
                order by created_at limit 1)
    returning id into sent;
  if sent is null then
    select w.id into word from private.words w
      left join public.word_games g on g.word_id = w.id and g.user_id = p_user
      group by w.id
      order by max(g.seq) asc nulls first, random()
      limit 1;
    if word is null then raise exception 'no_words'; end if;
  end if;
  insert into public.word_games (user_id, puzzle_id, word_id)
    values (p_user, sent, word) returning id into game;
  return game;
end $$;

-- The round in play, or the last result. Starts the very first round.
create function public.get_yarn() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.me(); game uuid;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  game := (private.latest_game(uid)).id;
  if game is null then game := private.new_round(uid); end if;
  return private.yarn_state(game);
end $$;

-- "Next one". p_after is the finished round on screen, so a double tap starts only one.
create function public.next_yarn(p_after uuid) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.me(); g public.word_games;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text));
  g := private.latest_game(uid);
  if g.id = p_after and g.status <> 'playing' then
    return private.yarn_state(private.new_round(uid));
  end if;
  return private.yarn_state(g.id);
end $$;

create function public.guess_yarn(p_game uuid, p_guess text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  guess text := upper(btrim(p_guess));
  g public.word_games;
  answer text;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select * into g from public.word_games where id = p_game and user_id = uid for update;
  if g.id is null or g.status <> 'playing' then raise exception 'game_over'; end if;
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
    where id = g.id;
  return private.yarn_state(g.id);
end $$;

create function public.give_up_yarn(p_game uuid) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.me();
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  update public.word_games set status = 'lost'
    where id = p_game and user_id = uid and status = 'playing';
  if not found then raise exception 'game_over'; end if;
  return private.yarn_state(p_game);
end $$;

-- For the home screen; starts nothing.
create function public.peek_yarn() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  g public.word_games;
  waiting int;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  g := private.latest_game(uid);
  select count(*) into waiting from private.sent_puzzles
    where recipient_id = uid and delivered_at is null and author_id = private.partner_of(uid);
  return jsonb_build_object(
    'playing', coalesce(g.status = 'playing', false),
    'waiting', waiting,
    'partnerName', (select display_name from public.profiles where id = private.partner_of(uid)));
end $$;

create function public.get_yarn_score() returns jsonb
  language sql stable security definer set search_path = '' as $$
  with done as (
    select seq, status from public.word_games
    where user_id = private.me() and status <> 'playing'
  ), runs as (
    select count(*)::int as len, max(seq) as last
    from (select seq, status,
                 row_number() over (order by seq)
                 - row_number() over (partition by status order by seq) as grp
          from done) x
    where status = 'won' group by grp
  )
  select jsonb_build_object(
    'current', coalesce((select len from runs where last = (select max(seq) from done)), 0),
    'best', coalesce((select max(len) from runs), 0),
    'solved', (select count(*) from done where status = 'won'),
    'played', (select count(*) from done))
$$;

create function public.send_yarn(p_language text, p_word text, p_sentence text, p_hint text, p_note text)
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
  if (select count(*) from private.sent_puzzles
      where author_id = uid and delivered_at is null) >= 20 then
    raise exception 'too_many';
  end if;
  insert into private.sent_puzzles (author_id, recipient_id, language, word, sentence, hint, note)
    values (uid, partner, p_language, w, btrim(p_sentence), btrim(p_hint), btrim(p_note));
end $$;

create function public.get_mailbox() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.me();
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  return jsonb_build_object(
    'partnerName', (select display_name from public.profiles where id = private.partner_of(uid)),
    'waiting', (select count(*) from private.sent_puzzles
                where author_id = uid and delivered_at is null),
    'last', (select jsonb_build_object('word', s.word, 'status', g.status,
                                       'guesses', to_jsonb(g.guesses))
             from private.sent_puzzles s
             join public.word_games g on g.puzzle_id = s.id and g.user_id = s.recipient_id
             where s.author_id = uid order by g.seq desc limit 1),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'day', g.day, 'word', s.word,
                       'note', s.note, 'from', p.display_name) order by g.seq desc)
      from public.word_games g
      join private.sent_puzzles s on s.id = g.puzzle_id
      join public.profiles p on p.id = s.author_id
      where g.user_id = uid and g.status = 'won'), '[]'));
end $$;

revoke execute on function
  private.yarn_state(uuid), private.latest_game(uuid), private.new_round(uuid)
  from public, anon, authenticated;
revoke execute on function
  public.get_yarn(), public.next_yarn(uuid), public.guess_yarn(uuid, text), public.give_up_yarn(uuid),
  public.peek_yarn(), public.get_yarn_score(),
  public.send_yarn(text, text, text, text, text), public.get_mailbox()
  from public, authenticated;
grant execute on function
  public.get_yarn(), public.next_yarn(uuid), public.guess_yarn(uuid, text), public.give_up_yarn(uuid),
  public.peek_yarn(), public.get_yarn_score(),
  public.send_yarn(text, text, text, text, text), public.get_mailbox()
  to anon;

insert into private.words (language, word, meaning, example) values
('english','ADORE','To love very much.','I adore the way you laugh.'),
('english','BLUSH','To turn pink from shyness.','One compliment and I start to blush.'),
('english','CUDDLE','To hold someone close and warm.','Rainy days are made to cuddle.'),
('english','CHERISH','To treasure something dearly.','I will cherish this photo.'),
('english','GIGGLE','A small, silly laugh.','Your message made me giggle in class.'),
('english','SMILE','What your mouth does when you are happy.','Your smile fixed my whole day.'),
('english','HONEY','Sweet food made by bees.','She put honey in her tea.'),
('english','SUNSET','When daylight ends and the sky turns orange.','We stopped to watch the sunset.'),
('english','BREEZE','A gentle wind.','The evening breeze felt so good.'),
('english','PICNIC','A meal eaten outdoors on a mat.','Let us have a picnic in the park.'),
('english','COFFEE','A hot brown drink that wakes you up.','I cannot think before my coffee.'),
('english','PILLOW','You rest your head on it.','I hugged my pillow and slept.'),
('english','BLANKET','A warm cover for the bed.','Stop pulling the whole blanket.'),
('english','CANDLE','Wax with a wick that gives light.','We lit a candle when the power went.'),
('english','LAUGHTER','The sound of people finding things funny.','The room was full of laughter.'),
('english','JOURNEY','Travel from one place to another.','It was a long journey home.'),
('english','PROMISE','Your word that you will do something.','You made a promise to call.'),
('english','SECRET','Something you have not told others.','Can you keep a secret?'),
('english','SURPRISE','Something you did not expect.','I planned a little surprise for you.'),
('english','FRIEND','Someone you like and trust.','You are my favourite friend.'),
('english','MEMORY','Something you remember.','That day is my favourite memory.'),
('english','DREAM','What you see while sleeping.','You showed up in my dream.'),
('english','DANCE','To move your body to music.','Will you dance with me?'),
('english','MELODY','The tune of a song.','That melody is stuck in my head.'),
('english','CHOCOLATE','A sweet brown treat made from cocoa.','I saved you the last piece of chocolate.'),
('english','MANGO','A juicy tropical fruit with a big seed.','Nothing beats a ripe mango.'),
('english','BANANA','A long yellow fruit.','Peel the banana before the bread.'),
('english','ORANGE','A round citrus fruit.','Squeeze the orange into the glass.'),
('english','PEPPER','It makes food hot.','You added too much pepper.'),
('english','KITCHEN','The room where food is cooked.','Meet me in the kitchen.'),
('english','MARKET','Where people go to buy and sell.','Mum sent me to the market.'),
('english','WINDOW','Glass opening in a wall.','Open the window for some air.'),
('english','GARDEN','Where flowers and plants are grown.','The garden looks lovely today.'),
('english','FLOWER','The colourful part of a plant.','I picked a flower for you.'),
('english','BUTTERFLY','An insect with bright wings.','A butterfly landed on my hand.'),
('english','RAINBOW','Coloured arc in the sky after rain.','Look, there is a rainbow.'),
('english','THUNDER','The loud sound during a storm.','The thunder woke me up.'),
('english','MORNING','The first part of the day.','Good morning, sleepyhead.'),
('english','TONIGHT','This evening.','Are you free tonight?'),
('english','WEEKEND','Saturday and Sunday.','What are we doing this weekend?'),
('english','HOLIDAY','A day or period off work.','I need a holiday after this week.'),
('english','BIRTHDAY','The day you celebrate being born.','Happy birthday to my person.'),
('english','PRESENT','A gift.','I wrapped your present myself.'),
('english','LETTER','A written message sent to someone.','She wrote me a long letter.'),
('english','PHONE','You call and text with it.','My phone battery is low.'),
('english','MOVIE','A film.','Pick a movie for us.'),
('english','PUZZLE','A game that tests your thinking.','This puzzle is not easy.'),
('english','BRAVE','Not letting fear stop you.','You were brave to try.'),
('english','GENTLE','Soft and careful.','Be gentle with my heart.'),
('english','CLEVER','Quick to understand.','That was a clever answer.'),
('english','FUNNY','Making people laugh.','You think you are funny.'),
('english','SLEEPY','Ready to doze off.','I am too sleepy to argue.'),
('english','HUNGRY','Wanting food.','I get grumpy when I am hungry.'),
('english','HAPPY','Feeling joy.','Seeing you makes me happy.'),
('english','SHY','Nervous around people.','I was too shy to say hello.'),
('english','CALM','Peaceful and not worried.','Stay calm, we will sort it.'),
('english','TRUST','To believe someone is honest.','I trust you with my snacks.'),
('english','MISS','To feel sad that someone is away.','I miss you already.'),
('english','HUG','Wrapping your arms around someone.','You owe me a hug.'),
('english','STAR','A point of light in the night sky.','Make a wish on that star.')
on conflict (word) do nothing;
