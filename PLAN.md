# Our Small Thing: plan and schema

Status: approved and built. See README.md.

**Game 1 was redesigned after approval** as Yarn Am (`supabase/migrations/20261214000003_yarn.sql`); the Pidgin Word grid described below no longer exists.

**Changed after approval:** there is no sign-in. Each browser sends a secret `x-player-key` header, `private.me()` turns it into a player id, and the access rules below use that. `supabase/migrations` is the current schema.

## Screens

| Route | What it does |
|---|---|
| (first visit) | Nickname only; the browser makes its own secret key |
| `/` | Home: today's two games and your streak |
| `/word` | Board, keyboard, meaning and example, share button |
| `/gist` | Pairing, today's question, waiting state, reveal, marking |
| `/gist/history` | Past days |

## Rules

- "Today" is always `(now() at time zone 'Africa/Lagos')::date`, decided by the database.
- Every submit sends the day the screen was showing. If Lagos has passed midnight, it is rejected and the screen reloads.
- Word streak: consecutive days solved. It stays alive until a full day is missed or a game is lost.
- Each person belongs to one pair.
- Gist answers and guesses are submitted together and cannot be edited.
- If only one person answers before midnight, that day shows as missed. The answer stays visible to its author only.
- If the 30 words or questions run out, the least recently used one repeats.

## Schema

`private` is not exposed through the API, so the browser cannot query it.

```sql
create schema private;

-- Content (never readable directly)
create table private.words (
  id           serial primary key,
  word         text not null unique check (word ~ '^[A-Z]{5}$'),
  meaning      text not null,
  example      text not null
);

create table private.daily_words (
  day          date primary key,
  word_id      int  not null references private.words
);

create table private.questions (
  id           serial primary key,
  body         text not null unique
);

-- People
create table public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 30),
  created_at   timestamptz not null default now()
);

-- Pidgin Word
create table public.word_games (
  user_id      uuid not null references public.profiles on delete cascade,
  day          date not null,
  guesses      text[] not null default '{}',
  marks        text[] not null default '{}',  -- e.g. 'gyxxg'
  status       text not null default 'playing'
               check (status in ('playing','won','lost')),
  primary key (user_id, day),
  check (cardinality(guesses) <= 6)
);

-- Our Gist
create table public.pairs (
  id           uuid primary key default gen_random_uuid(),
  invite_code  text not null unique,
  created_at   timestamptz not null default now()
);

create table public.pair_members (
  pair_id      uuid not null references public.pairs on delete cascade,
  user_id      uuid not null unique references public.profiles on delete cascade,
  seat         smallint not null check (seat in (1,2)),
  primary key (pair_id, user_id),
  unique (pair_id, seat)                     -- at most two people
);

create table public.gist_days (
  pair_id      uuid not null references public.pairs on delete cascade,
  day          date not null,
  question     text not null,                -- copied, so history never changes
  primary key (pair_id, day)
);

create table public.gist_answers (
  pair_id      uuid not null,
  day          date not null,
  user_id      uuid not null references public.profiles on delete cascade,
  self_answer  text not null check (char_length(self_answer) between 1 and 280),
  guess        text not null check (char_length(guess) between 1 and 280),
  created_at   timestamptz not null default now(),
  primary key (pair_id, day, user_id),
  foreign key (pair_id, day) references public.gist_days on delete cascade
);

-- marker_id says whether their partner's guess about them was right
create table public.gist_marks (
  pair_id      uuid not null,
  day          date not null,
  marker_id    uuid not null references public.profiles on delete cascade,
  correct      boolean not null,
  primary key (pair_id, day, marker_id),
  foreign key (pair_id, day) references public.gist_days on delete cascade
);
```

## Access rules (RLS on every public table)

| Table | Can read | Can write |
|---|---|---|
| `profiles` | yourself and your partner | your own name |
| `word_games` | your own rows | only through `submit_guess` |
| `pairs`, `pair_members` | your own pair | only through `create_pair`, `join_pair` |
| `gist_days` | your pair | only through `get_gist_today` |
| `gist_answers` | your own; your partner's **once both have submitted** | only through `submit_gist` |
| `gist_marks` | your pair | your own mark, once both have submitted |

The reveal rule:

```sql
create policy read_answers on public.gist_answers for select using (
  private.is_member(pair_id)
  and (user_id = auth.uid() or private.both_submitted(pair_id, day))
);
```

`both_submitted` is a `security definer` function, which avoids the policy querying its own table recursively.

## Functions

| Function | Returns |
|---|---|
| `get_word_today()` | your guesses and marks; answer, meaning and example **only if finished** |
| `submit_guess(day, guess)` | the same, after scoring (repeated letters handled properly) |
| `get_word_streak()` | current and best streak |
| `create_pair()`, `join_pair(code)` | your pair and its invite code |
| `get_gist_today()` | question, your answer, whether your partner has submitted (yes/no only) |
| `submit_gist(day, self_answer, guess)` | the updated state |

## Build stages, each tested before the next

1. Scaffold, design system, sign-in.
2. Word migrations, scoring function, seed words. Tests: repeated letters, six-guess limit, no answer before the game ends, Lagos midnight.
3. Word screens, streaks, emoji share.
4. Gist migrations and RLS. Tests with two real users: A cannot read B's answer before both submit (direct table query, filters, functions); an outsider reads nothing.
5. Gist screens and history.
6. Polish on a phone-sized screen, then setup and deployment steps.

## Design

Cream paper background, deep indigo text, tomato and marigold accents, Ankara-inspired patterns, chunky rounded tiles, a friendly display font, and short Pidgin touches in the copy.
