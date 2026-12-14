create table private.questions (
  id   serial primary key,
  body text not null unique
);
alter table private.questions enable row level security;

create table public.pairs (
  id          uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  created_at  timestamptz not null default now()
);
create table public.pair_members (
  pair_id uuid not null references public.pairs on delete cascade,
  user_id uuid not null unique references public.profiles on delete cascade,
  seat    smallint not null check (seat in (1,2)),
  primary key (pair_id, user_id),
  unique (pair_id, seat)
);
create table public.gist_days (
  pair_id  uuid not null references public.pairs on delete cascade,
  day      date not null,
  question text not null,
  primary key (pair_id, day)
);
create table public.gist_answers (
  pair_id     uuid not null,
  day         date not null,
  user_id     uuid not null references public.profiles on delete cascade,
  self_answer text not null check (char_length(self_answer) between 1 and 280),
  guess       text not null check (char_length(guess) between 1 and 280),
  created_at  timestamptz not null default now(),
  primary key (pair_id, day, user_id),
  foreign key (pair_id, day) references public.gist_days on delete cascade
);
create table public.gist_marks (
  pair_id   uuid not null,
  day       date not null,
  marker_id uuid not null references public.profiles on delete cascade,
  correct   boolean not null,
  primary key (pair_id, day, marker_id),
  foreign key (pair_id, day) references public.gist_days on delete cascade
);

create function private.is_member(p_pair uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pair_members
                 where pair_id = p_pair and user_id = private.me()) $$;

create function private.is_partner(p_user uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pair_members me
    join public.pair_members them using (pair_id)
    where me.user_id = private.me() and them.user_id = p_user) $$;

create function private.both_submitted(p_pair uuid, p_day date) returns boolean
  language sql stable security definer set search_path = '' as $$
  select count(*) = 2 from public.gist_answers
  where pair_id = p_pair and day = p_day $$;

revoke execute on function
  private.is_member(uuid), private.is_partner(uuid), private.both_submitted(uuid, date)
  from public, authenticated;
grant execute on function
  private.is_member(uuid), private.is_partner(uuid), private.both_submitted(uuid, date)
  to anon;

alter table public.pairs enable row level security;
alter table public.pair_members enable row level security;
alter table public.gist_days enable row level security;
alter table public.gist_answers enable row level security;
alter table public.gist_marks enable row level security;

revoke all on public.pairs, public.pair_members, public.gist_days,
  public.gist_answers, public.gist_marks from anon, authenticated;
grant select on public.pairs, public.pair_members, public.gist_days,
  public.gist_answers, public.gist_marks to anon;
grant insert, update on public.gist_marks to anon;

create policy read_profiles on public.profiles for select to anon
  using (id = private.me() or private.is_partner(id));
create policy read_pair on public.pairs for select to anon
  using (private.is_member(id));
create policy read_members on public.pair_members for select to anon
  using (private.is_member(pair_id));
create policy read_days on public.gist_days for select to anon
  using (private.is_member(pair_id));

-- THE reveal rule: your partner's row is invisible until both rows exist.
create policy read_answers on public.gist_answers for select to anon
  using (private.is_member(pair_id)
         and (user_id = private.me() or private.both_submitted(pair_id, day)));

create policy read_marks on public.gist_marks for select to anon
  using (private.is_member(pair_id));
create policy insert_mark on public.gist_marks for insert to anon
  with check (marker_id = private.me() and private.is_member(pair_id)
              and private.both_submitted(pair_id, day));
create policy update_mark on public.gist_marks for update to anon
  using (marker_id = private.me())
  with check (marker_id = private.me() and private.is_member(pair_id)
              and private.both_submitted(pair_id, day));

create function public.create_pair() returns void
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
  new_id uuid;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.pair_members where user_id = uid) then return; end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * 32)::int, 1), '')
      into code from generate_series(1, 6);
    insert into public.pairs (invite_code) values (code)
      on conflict (invite_code) do nothing returning id into new_id;
    exit when new_id is not null;
  end loop;
  insert into public.pair_members values (new_id, uid, 1);
end $$;

create function public.join_pair(p_code text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  target uuid;
  mine uuid;
  free_seat smallint;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select id into target from public.pairs
    where invite_code = upper(btrim(p_code)) for update;
  if target is null then raise exception 'bad_code'; end if;

  select pair_id into mine from public.pair_members where user_id = uid;
  if mine = target then return; end if;
  if (select count(*) from public.pair_members where pair_id = target) >= 2 then
    raise exception 'pair_full';
  end if;
  if mine is not null then
    if (select count(*) from public.pair_members where pair_id = mine) > 1 then
      raise exception 'already_paired';
    end if;
    delete from public.pairs where id = mine;  -- abandon an unused invite
  end if;

  select s into free_seat from generate_series(1, 2) s
    where s not in (select seat from public.pair_members where pair_id = target)
    limit 1;
  insert into public.pair_members values (target, uid, free_seat);
end $$;

create function public.get_gist_today() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  today date := private.lagos_today();
  p public.pairs;
  partner uuid;
  partner_name text;
  q text;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  select pr.* into p from public.pairs pr
    join public.pair_members m on m.pair_id = pr.id where m.user_id = uid;
  if p.id is null then
    return jsonb_build_object('day', today, 'pairId', null);
  end if;
  select m.user_id, pf.display_name into partner, partner_name
    from public.pair_members m join public.profiles pf on pf.id = m.user_id
    where m.pair_id = p.id and m.user_id <> uid;
  if partner is null then
    return jsonb_build_object('day', today, 'pairId', p.id,
      'inviteCode', p.invite_code, 'partnerName', null);
  end if;

  if not exists (select 1 from public.gist_days where pair_id = p.id and day = today) then
    insert into public.gist_days (pair_id, day, question)
    select p.id, today, c.body
    from private.questions c
    left join public.gist_days d on d.pair_id = p.id and d.question = c.body
    group by c.id
    order by max(d.day) asc nulls first, random()
    limit 1
    on conflict do nothing;
  end if;
  select question into q from public.gist_days where pair_id = p.id and day = today;
  if q is null then raise exception 'no_questions'; end if;

  return jsonb_build_object(
    'day', today, 'pairId', p.id, 'inviteCode', p.invite_code,
    'partnerId', partner, 'partnerName', partner_name, 'question', q,
    -- a yes/no only; the text stays behind RLS
    'partnerSubmitted', exists (select 1 from public.gist_answers
      where pair_id = p.id and day = today and user_id = partner));
end $$;

create function public.submit_gist(p_day date, p_self text, p_guess text) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.me();
  today date := private.lagos_today();
  pair uuid;
begin
  if uid is null then raise exception 'not_signed_in'; end if;
  if p_day is distinct from today then raise exception 'day_changed'; end if;
  select pair_id into pair from public.pair_members where user_id = uid;
  -- a gist_days row only exists once the pair has two people
  if not exists (select 1 from public.gist_days where pair_id = pair and day = today) then
    raise exception 'not_ready';
  end if;
  insert into public.gist_answers (pair_id, day, user_id, self_answer, guess)
    values (pair, today, uid, btrim(p_self), btrim(p_guess))
    on conflict do nothing;
  if not found then raise exception 'already_submitted'; end if;
end $$;

revoke execute on function
  public.create_pair(), public.join_pair(text), public.get_gist_today(),
  public.submit_gist(date, text, text) from public, authenticated;
grant execute on function
  public.create_pair(), public.join_pair(text), public.get_gist_today(),
  public.submit_gist(date, text, text) to anon;
