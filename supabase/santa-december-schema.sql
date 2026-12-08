-- =====================================================================
-- Santa in December: bookings for 1 to 31 December (not Christmas Eve), working like Christmas Eve.
-- Pages: /christmas/december (booking) and
-- /christmas/december-admin (team).
--
-- Runs in the same "Santa Booking" Supabase project as santa-schema.sql, AFTER it
-- (it uses only that file's team logins: admins, is_admin(), is_owner() and current_actor(),
-- so one sign in works for both admins).
-- Nothing else is shared: December has its OWN areas (dec_areas) and its OWN activity
-- log (dec_activity_log). Changes on one side never show up on the other.
--
-- Add-only: it creates its own dec_* tables and functions and never changes, moves
-- or deletes anything that belongs to Christmas Eve. Safe to run again at any time:
-- on the live project it changes nothing and keeps every row.
-- =====================================================================


-- ---------- Sequences ------------------------------------------------

-- Request references D1001, D1002, ... (Christmas Eve uses S-numbers.)
create sequence if not exists dec_ref_seq start 1001;


-- ---------- Tables ---------------------------------------------------

-- The season's settings: always exactly one row (id = 1). The timing works like Christmas Eve:
-- fixed time slots, a number of places per car in each slot, cars with their own hours.
create table if not exists dec_settings (
  id               int primary key default 1 check (id = 1),
  season_year      int     not null default 2026,        -- bookings cover 1 to 31 December of this year
  start_time       time    not null default '17:00',     -- every car's hours unless a day's settings change them
  end_time         time    not null default '21:00',
  slot_minutes     int     not null default 30 check (slot_minutes between 5 and 240),
  default_capacity int     not null default 1  check (default_capacity >= 0),   -- visits a car can do in one slot
  cutoff_days      int     not null default 3  check (cutoff_days >= 0),        -- online booking closes this many days before
  requests_open    boolean not null default true,        -- master on/off switch for the booking page
  contact_phone    text    not null default ''
);

-- Days the team has closed (open = false). No row = running.
create table if not exists dec_days (
  day        date primary key,
  open       boolean not null default true
);

-- December's own area list (the booking form's dropdown), managed in the December admin's Setup.
create table if not exists dec_areas (
  id      serial primary key,
  name_en text    not null,
  active  boolean not null default true,   -- off = hidden from the booking page, kept on old visits
  sort    int     not null default 0
);

-- December's cars (just names: Car 1, Car 2, ...). Every day runs Car 1 on the season's hours
-- unless that day's settings say otherwise (dec_day_cars). Areas don't pick a car: more cars
-- just means more places at each time.
create table if not exists dec_cars (
  id         serial primary key,
  name       text    not null default '',
  sort       int     not null default 0
);


-- A day's own cars (its settings): the cars running that day, with driver, phone and hours.
-- Empty hours mean the season's hours. A day with no rows runs Car 1 on the season's hours.
create table if not exists dec_day_cars (
  day        date not null,
  car_id     int  not null references dec_cars(id) on delete cascade,
  driver     text not null default '',
  phone      text not null default '',
  start_time time,               -- this car's hours that day; null = the season's hours
  end_time   time,
  primary key (day, car_id)
);

-- A day's own areas (its settings): the only areas that day takes bookings from.
-- A day with no rows takes every area.
create table if not exists dec_day_areas (
  day     date not null,
  area_id int  not null references dec_areas(id) on delete cascade,
  primary key (day, area_id)
);

-- Per day + lane + slot: other number of places and/or blocked. car_key is the car's id on a
-- day with two or more running cars, and 0 for the single lane of a one-car day.
create table if not exists dec_slot_overrides (
  day       date not null,
  car_key   int  not null default 0,
  slot_time time not null,
  capacity  int  check (capacity >= 0),          -- null = the season's places per slot
  blocked   boolean not null default false,
  primary key (day, car_key, slot_time)
);

create table if not exists dec_visits (
  id              uuid primary key default gen_random_uuid(),
  ref             text unique not null default ('D' || nextval('dec_ref_seq')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      text not null default 'Website',
  day             date not null,
  preferred_time  time,                     -- the time they booked on the website (kept if the team moves them)
  visit_time      time,                     -- their place on the schedule (held from booking, even while "To call")
  until_time      time,                     -- optional end (events)
  car_id          int references dec_cars(id) on delete set null,
  status          text not null default 'new' check (status in ('new','confirmed','done','cancelled')),
  kind            text not null default 'home' check (kind in ('home','event')),
  name            text not null,
  phone           text not null,
  area_id         int references dec_areas(id) on delete set null,
  maps_link       text not null default '',
  address_details text not null default '',
  notes           text not null default '',  -- from the family / organiser
  team_notes      text not null default '',  -- team only
  reminded_at     timestamptz,               -- when the "tomorrow" WhatsApp reminder was sent
  pay_plan        text check (pay_plan in ('cash','cliq','transfer')),           -- how they said they'd pay (booking form)
  pay_method      text check (pay_method in ('cash','cliq','transfer','none')),  -- how they paid (asked when the booking is closed)
  amount          numeric                    -- how much they paid (JD)
);
alter table dec_visits add column if not exists pay_method text check (pay_method in ('cash','cliq','transfer','none'));
alter table dec_visits add column if not exists amount numeric;
alter table dec_visits add column if not exists pay_plan text check (pay_plan in ('cash','cliq','transfer'));
create index if not exists dec_visits_day_idx on dec_visits (day);
create index if not exists dec_visits_status_idx on dec_visits (status);

-- Once, for databases from before 7 December 2026, when Setup had usual cars with their own
-- driver, phone and hours, and days could have their own hours: the usual car's hours become
-- the season's hours, each day's cars keep the driver, phone and hours they had, then those
-- old columns go. Does nothing on a new database or a second run.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'dec_cars' and column_name = 'start_time') then
    execute $m$
      update dec_settings s set start_time = coalesce(k.start_time, s.start_time), end_time = coalesce(k.end_time, s.end_time)
      from (select start_time, end_time from dec_cars order by usual desc, sort, id limit 1) k where s.id = 1;
      update dec_day_cars dc set driver = case when dc.driver = '' then k.driver else dc.driver end,
                                 phone = case when dc.phone = '' then k.phone else dc.phone end,
                                 start_time = coalesce(dc.start_time, k.start_time),
                                 end_time = coalesce(dc.end_time, k.end_time)
      from dec_cars k where k.id = dc.car_id;
      alter table dec_cars drop column usual, drop column driver, drop column phone, drop column start_time, drop column end_time;
    $m$;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'dec_days' and column_name = 'start_time') then
    alter table dec_days drop column start_time, drop column end_time;
  end if;
end $$;

-- December's own activity log (Christmas Eve keeps activity_log to itself).
create table if not exists dec_activity_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      text not null,
  action     text not null,
  entity     text not null,
  entity_id  text,
  label      text,
  changes    jsonb
);

-- Every change to a visit: {field: [old, new]} and who made it.
create table if not exists dec_visit_history (
  id        bigserial primary key,
  visit_id  uuid not null references dec_visits(id) on delete cascade,
  at        timestamptz not null default now(),
  by_name   text not null,
  changes   jsonb not null
);


-- ---------- Helper functions -----------------------------------------

-- Today in Amman.
create or replace function dec_today() returns date
language sql stable as $$
  select (now() at time zone 'Asia/Amman')::date;
$$;


-- ---------- Timing (the same logic as Christmas Eve, per day) -------

-- Minutes from midnight.
create or replace function dec_min(t time) returns int
language sql immutable as $$
  select (extract(hour from t) * 60 + extract(minute from t))::int;
$$;

-- The day's lanes: each running car when there are two or more, else one lane (key 0)
-- using the only car's hours if it has its own, else the day's hours. Every day runs one car
-- (the first of December's cars) unless the team ticks more for it.
create or replace function dec_lanes(p_day date)
returns table (car_key int, car_id int, a int, z int)
language sql stable security definer set search_path = public as $$
  with s as (select * from dec_settings where id = 1),
  -- The day's own cars, or Car 1 if the day has none. Empty hours = the season's.
  c as (select k.id, k.sort, dc.start_time, dc.end_time
        from dec_day_cars dc join dec_cars k on k.id = dc.car_id where dc.day = p_day
        union all
        select * from (select id, sort, null::time, null::time from dec_cars order by sort, id limit 1) m
        where not exists (select 1 from dec_day_cars dc join dec_cars k on k.id = dc.car_id where dc.day = p_day)),
  h as (select c.id, c.sort, dec_min(coalesce(c.start_time, s.start_time)) as a, dec_min(coalesce(c.end_time, s.end_time)) as z from c, s)
  select h.id, h.id, h.a, h.z from h where (select count(*) from h) >= 2
  union all
  select 0, h.id, h.a, h.z from (select * from h order by sort, id limit 1) h where (select count(*) from c) < 2;
$$;

-- Every slot start of the day, in minutes.
create or replace function dec_slot_list(p_day date) returns setof int
language sql stable security definer set search_path = public as $$
  select g from (select min(a) as a, max(z) as z from dec_lanes(p_day)) l
  cross join dec_settings s
  cross join generate_series(l.a, l.z - s.slot_minutes, s.slot_minutes) g
  where s.id = 1
  order by g;
$$;

-- Free places a lane has in a slot (0 if blocked or outside the car's hours).
-- A visit holds every slot from its time until its "until" (events), else one slot.
create or replace function dec_lane_free(p_day date, p_key int, p_m int) returns int
language sql stable security definer set search_path = public as $$
  select case
    when l.car_key is null or coalesce(o.blocked, false) then 0
    when p_m < l.a or p_m + s.slot_minutes > l.z then 0
    else greatest(0, coalesce(o.capacity, s.default_capacity) - (
      select count(*) from dec_visits v
      where v.day = p_day and v.status in ('new','confirmed','done') and v.visit_time is not null
        and (p_key = 0 or v.car_id = p_key)
        and dec_min(v.visit_time) < p_m + s.slot_minutes
        and coalesce(dec_min(v.until_time), dec_min(v.visit_time) + s.slot_minutes) > p_m))::int
  end
  from dec_settings s
  left join dec_lanes(p_day) l on l.car_key = p_key
  left join dec_slot_overrides o on o.day = p_day and o.car_key = p_key and dec_min(o.slot_time) = p_m
  where s.id = 1;
$$;

-- Does this day take bookings from this area? (Yes when the day has no area list.)
create or replace function dec_day_takes(p_day date, p_area int) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from dec_day_areas where day = p_day)
      or exists (select 1 from dec_day_areas where day = p_day and area_id = p_area);
$$;

-- The lane the website books at a time, or null if no car has room (or the day doesn't take
-- this area): any running car with room, preferring one that already has this area at nearby
-- times (then that day), then the one with the most room, then the one with fewer visits that day.
create or replace function dec_home_lane(p_day date, p_m int, p_area int) returns int
language sql stable security definer set search_path = public as $$
  select l.car_key from dec_lanes(p_day) l
  where dec_lane_free(p_day, l.car_key, p_m) > 0 and dec_day_takes(p_day, p_area)
  -- Soft preference: keep an area together in one car (nearby times first), then the freest car.
  order by exists(select 1 from dec_visits v where v.day = p_day and v.car_id = l.car_key and v.area_id = p_area
              and v.status in ('new','confirmed','done') and v.visit_time is not null
              and abs(dec_min(v.visit_time) - p_m) <= 90) desc,
           exists(select 1 from dec_visits v where v.day = p_day and v.car_id = l.car_key and v.area_id = p_area
              and v.status in ('new','confirmed','done') and v.visit_time is not null) desc,
           dec_lane_free(p_day, l.car_key, p_m) desc,
           (select count(*) from dec_visits v where v.day = p_day and v.car_id = l.car_key
              and v.status in ('new','confirmed','done')),
           l.car_key
  limit 1;
$$;


-- ---------- Public functions (the booking page) ----------------------

-- Everything the booking page needs: the season, areas, and each day's state:
--   eve     the 24th (Christmas Eve has its own form)
--   past    already gone
--   closed  the team isn't running that day
--   call    inside the cutoff: call instead
--   full    no free time left
--   few     two places or fewer left
--   open
create or replace function dec_public_config() returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select * from dec_settings where id = 1),
  t as (select dec_today() as today),
  d as (
    select g::date as day
    from s, generate_series(make_date(s.season_year, 12, 1), make_date(s.season_year, 12, 31), interval '1 day') g
  ),
  info as (
    select d.day, coalesce(x.open, true) as open,
           case when coalesce(x.open, true) and d.day - t.today >= s.cutoff_days and extract(day from d.day) <> 24
                then (select coalesce(sum(dec_lane_free(d.day, l.car_key, m)), 0)
                      from dec_lanes(d.day) l cross join dec_slot_list(d.day) m)
           end as free
    from d cross join s cross join t left join dec_days x on x.day = d.day
  )
  select jsonb_build_object(
    'year', s.season_year,
    'open', s.requests_open,
    'contact_phone', s.contact_phone,
    'cutoff_days', s.cutoff_days,
    'slot_minutes', s.slot_minutes,
    'today', t.today,
    'areas', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'en', name_en) order by name_en = 'Other', name_en), '[]')
              from dec_areas where active),
    'days', (select jsonb_agg(jsonb_build_object(
               'day', i.day,
               'areas', (select jsonb_agg(a.area_id order by a.area_id) from dec_day_areas a where a.day = i.day),
               'state', case
                 when extract(day from i.day) = 24 then 'eve'
                 when i.day < t.today then 'past'
                 when not i.open then 'closed'
                 when i.day - t.today < s.cutoff_days then 'call'
                 when i.free = 0 then 'full'
                 when i.free <= 2 then 'few'
                 else 'open' end) order by i.day)
             from info i)
  ) from s, t;
$$;

-- Which times are free on a day (a time is free if any running car has a place then).
create or replace function dec_public_slots(p_day date, p_area int)
returns table (slot text, available boolean)
language sql stable security definer set search_path = public as $$
  select to_char(time '00:00' + make_interval(mins => m), 'HH24:MI'), dec_home_lane(p_day, m, p_area) is not null
  from dec_slot_list(p_day) m order by m;
$$;

-- Book a visit. Returns {ok, ref, day, time} or {ok:false, reason, suggestions}.
-- The booking holds its place straight away (status "To call") until the team calls to confirm.
drop function if exists dec_public_book(text, text, text, text, text, int, text, text, text);
create or replace function dec_public_book(
  p_day text, p_slot text, p_kind text, p_name text, p_phone text, p_area int,
  p_maps_link text, p_address text, p_notes text, p_pay text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  s       dec_settings;
  v_day   date;
  v_slot  time;
  v_m     int;
  v_key   int;
  v_car   int;
  v_ref   text;
  v_sugg  jsonb;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
begin
  -- One booking at a time, so two families can't take the same last place.
  perform pg_advisory_xact_lock(725);

  select * into s from dec_settings where id = 1;
  if not found or not s.requests_open then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;

  begin
    v_day := p_day::date;
    v_slot := p_slot::time;
  exception when others then
    return jsonb_build_object('ok', false, 'reason', 'slot');
  end;
  if v_day is null or v_day < make_date(s.season_year, 12, 1) or v_day > make_date(s.season_year, 12, 31)
     or extract(day from v_day) = 24 then
    return jsonb_build_object('ok', false, 'reason', 'day');
  end if;
  -- The cutoff (this also covers days that have passed).
  if v_day - dec_today() < s.cutoff_days then
    return jsonb_build_object('ok', false, 'reason', 'call');
  end if;
  if not coalesce((select open from dec_days where day = v_day), true) then
    return jsonb_build_object('ok', false, 'reason', 'day_closed');
  end if;

  if length(trim(coalesce(p_name, ''))) < 2 then
    return jsonb_build_object('ok', false, 'reason', 'name');
  end if;
  if v_phone !~ '^(\+?962|0)?7[789][0-9]{7}$' then
    return jsonb_build_object('ok', false, 'reason', 'phone');
  end if;
  if length(p_name) > 100 or length(coalesce(p_maps_link, '')) > 500
     or length(coalesce(p_address, '')) > 300 or length(coalesce(p_notes, '')) > 1000 then
    return jsonb_build_object('ok', false, 'reason', 'long');
  end if;
  if coalesce(p_kind, '') not in ('home', 'event') then
    return jsonb_build_object('ok', false, 'reason', 'kind');
  end if;
  if coalesce(p_pay, '') not in ('cash', 'cliq', 'transfer') then
    return jsonb_build_object('ok', false, 'reason', 'pay');
  end if;
  if not exists (select 1 from dec_areas where id = p_area and active) then
    return jsonb_build_object('ok', false, 'reason', 'area');
  end if;
  if not dec_day_takes(v_day, p_area) then
    return jsonb_build_object('ok', false, 'reason', 'area_day');
  end if;
  if length(trim(coalesce(p_maps_link, ''))) < 8
     or trim(p_maps_link) !~* '(google\.[a-z.]+/maps|maps\.google|goo\.gl|maps\.app)' then
    return jsonb_build_object('ok', false, 'reason', 'maps');
  end if;

  v_m := dec_min(v_slot);
  if v_m not in (select dec_slot_list(v_day)) then
    return jsonb_build_object('ok', false, 'reason', 'slot');
  end if;

  -- Light abuse guard: at most 30 website bookings in any 10 minutes.
  if (select count(*) from dec_visits where created_at > now() - interval '10 minutes' and updated_by = 'Website') >= 30 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  -- The same phone can book different days, but not the same day twice.
  if exists (select 1 from dec_visits
             where day = v_day and status in ('new', 'confirmed')
               and regexp_replace(phone, '[^0-9]', '', 'g') ~ (right(regexp_replace(v_phone, '[^0-9]', '', 'g'), 9) || '$')) then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end if;

  v_key := dec_home_lane(v_day, v_m, p_area);
  if v_key is null then
    select coalesce(jsonb_agg(x.t), '[]') into v_sugg from (
      select to_char(time '00:00' + make_interval(mins => m), 'HH24:MI') t from dec_slot_list(v_day) m
      where dec_home_lane(v_day, m, p_area) is not null
      order by abs(m - v_m), m
      limit 3) x;
    return jsonb_build_object('ok', false, 'reason', 'full', 'suggestions', v_sugg);
  end if;
  select car_id into v_car from dec_lanes(v_day) where car_key = v_key;

  insert into dec_visits (day, preferred_time, visit_time, car_id, kind, name, phone, area_id, maps_link, address_details, notes, pay_plan)
  values (v_day, v_slot, v_slot, v_car, p_kind, trim(p_name), v_phone, p_area, trim(p_maps_link),
          coalesce(trim(p_address), ''), coalesce(trim(p_notes), ''), p_pay)
  returning ref into v_ref;

  return jsonb_build_object('ok', true, 'ref', v_ref, 'day', v_day, 'time', to_char(v_slot, 'HH24:MI'));
end;
$$;


-- ---------- Trigger functions ----------------------------------------
-- Their own copies, so the Christmas Eve triggers are never edited.

-- Visits: "updated_by" and the visit history always use the real person.
create or replace function dec_visit_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  diff jsonb := '{}';
  k text;
begin
  new.updated_at := now();
  new.updated_by := current_actor();
  if tg_op = 'INSERT' then
    return new;
  end if;
  for k in select jsonb_object_keys(to_jsonb(new)) loop
    if k not in ('updated_at', 'updated_by') and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
      diff := diff || jsonb_build_object(k, jsonb_build_array(to_jsonb(old) -> k, to_jsonb(new) -> k));
    end if;
  end loop;
  if diff <> '{}' then
    insert into dec_visit_history (visit_id, by_name, changes) values (new.id, new.updated_by, diff);
  end if;
  return new;
end;
$$;

-- Activity log entries for December, in December's own log.
create or replace function dec_log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  ent  text  := tg_argv[0];
  rec  jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  diff jsonb;
  k    text;
begin
  if tg_op = 'UPDATE' then
    diff := '{}';
    for k in select jsonb_object_keys(to_jsonb(new)) loop
      if k not in ('updated_at', 'updated_by') and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_array(to_jsonb(old) -> k, to_jsonb(new) -> k));
      end if;
    end loop;
    if diff = '{}' then return new; end if;
  else
    diff := rec;
  end if;

  insert into dec_activity_log (actor, action, entity, entity_id, label, changes)
  values (
    current_actor(),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
    ent,
    coalesce(rec ->> 'id', rec ->> 'day'),
    case ent
      when 'december visit'    then concat_ws(' · ', rec ->> 'ref', rec ->> 'name')
      when 'december day'      then to_char((rec ->> 'day')::date, 'FMDay FMDD Month')
      when 'december car'      then rec ->> 'name'
      when 'december day car'  then concat((select name from dec_cars where id = (rec ->> 'car_id')::int), ' on ', to_char((rec ->> 'day')::date, 'FMDD Mon'))
      when 'december area'     then rec ->> 'name_en'
      when 'december day area' then concat((select name_en from dec_areas where id = (rec ->> 'area_id')::int), ' on ', to_char((rec ->> 'day')::date, 'FMDD Mon'))
      when 'december time slot' then concat(to_char((rec ->> 'day')::date, 'FMDD Mon'), ' ', left(rec ->> 'slot_time', 5))
      when 'december settings' then 'December settings'
    end,
    diff);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;


-- ---------- Required rows --------------------------------------------

insert into dec_settings (id) values (1) on conflict (id) do nothing;
-- December's areas start as a copy of Christmas Eve's list (once, only while December's is empty).
-- After this the two lists are separate: changes to one never touch the other.
do $$
begin
  if to_regclass('public.areas') is not null and not exists (select 1 from dec_areas) then
    execute 'insert into dec_areas (name_en, active, sort) select name_en, active, sort from areas order by name_en';
  end if;
end $$;
-- Car 1, which every day runs unless the team adds more cars on that day.
insert into dec_cars (name, sort) select 'Car 1', 1 where not exists (select 1 from dec_cars);


-- ---------- Triggers -------------------------------------------------

drop trigger if exists dec_visits_history on dec_visits;
create trigger dec_visits_history before insert or update on dec_visits
  for each row execute function dec_visit_change();

drop trigger if exists dec_log_visits on dec_visits;
drop trigger if exists dec_log_days on dec_days;
drop trigger if exists dec_log_cars on dec_cars;
drop trigger if exists dec_log_settings on dec_settings;
drop trigger if exists dec_log_areas on dec_areas;
drop trigger if exists dec_log_overrides on dec_slot_overrides;
drop trigger if exists dec_log_day_cars on dec_day_cars;
create trigger dec_log_visits   after insert or update or delete on dec_visits   for each row execute function dec_log_activity('december visit');
create trigger dec_log_days     after insert or update or delete on dec_days     for each row execute function dec_log_activity('december day');
create trigger dec_log_cars     after insert or update or delete on dec_cars     for each row execute function dec_log_activity('december car');
create trigger dec_log_areas    after insert or update or delete on dec_areas    for each row execute function dec_log_activity('december area');
create trigger dec_log_day_cars after insert or update or delete on dec_day_cars for each row execute function dec_log_activity('december day car');
drop trigger if exists dec_log_day_areas on dec_day_areas;
create trigger dec_log_day_areas after insert or update or delete on dec_day_areas for each row execute function dec_log_activity('december day area');
create trigger dec_log_overrides after insert or update or delete on dec_slot_overrides for each row execute function dec_log_activity('december time slot');
create trigger dec_log_settings after insert or update or delete on dec_settings for each row execute function dec_log_activity('december settings');


-- ---------- Row level security and policies --------------------------
-- The public reaches the data only through dec_public_config, dec_public_slots and dec_public_book.

alter table dec_settings      enable row level security;
alter table dec_areas         enable row level security;
alter table dec_day_cars      enable row level security;
alter table dec_day_areas     enable row level security;
alter table dec_slot_overrides enable row level security;
alter table dec_activity_log  enable row level security;
alter table dec_days          enable row level security;
alter table dec_cars          enable row level security;
alter table dec_visits        enable row level security;
alter table dec_visit_history enable row level security;

drop policy if exists admin_all on dec_settings;
drop policy if exists admin_all on dec_areas;
drop policy if exists admin_all on dec_day_cars;
drop policy if exists admin_all on dec_day_areas;
drop policy if exists admin_all on dec_slot_overrides;
drop policy if exists admin_all on dec_activity_log;
drop policy if exists admin_all on dec_days;
drop policy if exists admin_all on dec_cars;
drop policy if exists admin_all on dec_visits;
drop policy if exists admin_all on dec_visit_history;
create policy admin_all on dec_activity_log  for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_areas         for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_day_cars      for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_day_areas     for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_slot_overrides for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_settings      for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_days          for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_cars          for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_visits        for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_visit_history for all to authenticated using (is_admin()) with check (is_admin());


-- ---------- Grants ---------------------------------------------------

grant usage on sequence dec_ref_seq to authenticated;
grant usage, select on sequence dec_cars_id_seq to authenticated;
grant usage, select on sequence dec_areas_id_seq to authenticated;
grant usage, select on sequence dec_activity_log_id_seq to authenticated;

revoke execute on function dec_today()          from public, anon, authenticated;
revoke execute on function dec_visit_change()   from public, anon, authenticated;
revoke execute on function dec_log_activity()   from public, anon, authenticated;

revoke execute on function dec_lanes(date)                 from public, anon, authenticated;
revoke execute on function dec_slot_list(date)             from public, anon, authenticated;
revoke execute on function dec_lane_free(date, int, int)   from public, anon, authenticated;
revoke execute on function dec_home_lane(date, int, int)   from public, anon, authenticated;
revoke execute on function dec_day_takes(date, int)        from public, anon, authenticated;

revoke execute on function dec_public_config() from public;
revoke execute on function dec_public_slots(date, int) from public;
revoke execute on function dec_public_book(text, text, text, text, text, int, text, text, text, text) from public;
grant execute on function dec_public_config() to anon, authenticated;
grant execute on function dec_public_slots(date, int) to anon, authenticated;
grant execute on function dec_public_book(text, text, text, text, text, int, text, text, text, text) to anon, authenticated;


-- ---------- Realtime -------------------------------------------------

-- Live updates in the December admin when requests come in.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dec_visits') then
    alter publication supabase_realtime add table public.dec_visits;
  end if;
end $$;


-- ---------- 2026: bookings taken before the website --------------------

-- The 14 confirmed bookings from the December sheet, added once (they're marked
-- "(Imported from the December sheet)" in their team notes). On the live project they're
-- already in, so this part does nothing. If any booking doesn't fit, nothing is changed.
--   * 10 Dec: Car 1 starts at 2:00 PM for an event at a workplace; 2:30 to 4:30 PM are blocked
--     so the website still offers families 5:00 PM onwards.
--   * 23 Dec: two cars. Car 1 works until 9:30 PM for a 9:00 PM visit.
--   * Times between the half-hours (6:15, 8:15) take up both half-hours.
do $$
declare
  c1 int;
  c2 int;
  y  int := 2026;
  bad text;
begin
  -- Once only: skip if already imported, if this isn't the 2026 season, or if there are no areas yet.
  if exists (select 1 from dec_visits where team_notes like '%(Imported from the December sheet)%')
     or (select season_year from dec_settings where id = 1) <> y
     or not exists (select 1 from dec_areas) then
    return;
  end if;

  select id into c1 from dec_cars order by sort, id limit 1;
  if c1 is null then raise exception 'Car 1 is missing: run santa-december-schema.sql first.'; end if;
  select id into c2 from dec_cars where id <> c1 order by sort, id limit 1;
  if c2 is null then
    insert into dec_cars (name, sort) values ('Car 2', 2) returning id into c2;
  end if;

  -- 10 Dec: Car 1 from 2:00 PM, with 2:30 to 4:30 PM blocked.
  insert into dec_day_cars (day, car_id, start_time) values (make_date(y, 12, 10), c1, '14:00')
    on conflict (day, car_id) do update set start_time = excluded.start_time;
  insert into dec_slot_overrides (day, car_key, slot_time, blocked)
  select make_date(y, 12, 10), 0, t::time, true from unnest(array['14:30','15:00','15:30','16:00','16:30']) t
    on conflict (day, car_key, slot_time) do update set blocked = true;

  -- 23 Dec: Car 1 until 9:30 PM, and Car 2.
  insert into dec_day_cars (day, car_id, end_time) values (make_date(y, 12, 23), c1, '21:30')
    on conflict (day, car_id) do update set end_time = excluded.end_time;
  insert into dec_day_cars (day, car_id) values (make_date(y, 12, 23), c2)
    on conflict (day, car_id) do nothing;

  -- The bookings.
  insert into dec_visits (day, preferred_time, visit_time, car_id, status, kind, name, phone, area_id, address_details, team_notes)
  select make_date(y, 12, v.d), v.t::time, v.t::time, case when v.car = 2 then c2 else c1 end, 'confirmed', v.kind, v.name, v.phone,
         (select id from dec_areas where lower(name_en) = lower(v.area)), v.addr,
         trim(v.note || ' (Imported from the December sheet)')
  from (values
    (10, '14:00', 1, 'event', 'Areej Sawalha (work)', '0798750633', 'Swefieh',       '',       ''),
    (10, '18:00', 1, 'event', 'Rasha Qaqish',          '0796238311', 'Khalda',        '',       ''),
    (13, '17:00', 1, 'event', 'Rasha Batshon',         '0776005585', 'Abdoun',        '',       ''),
    (19, '17:30', 1, 'home',  'Leema Sunna',           '0796831836', '7th Circle',    '',       ''),
    (19, '18:15', 1, 'home',  'Steve Abu Khader',      '0795958963', 'Marj Al Hamam', '',       ''),
    (19, '20:15', 1, 'home',  'Niveen Dababneh',       '0795577071', 'Other',         'Next to Antika Cafe', 'Area not known: the house is next to Antika Cafe.'),
    (21, '18:00', 1, 'home',  'Ibrahim Jouaneh',       '0796294851', 'Rabieh',        '',       ''),
    (23, '18:30', 1, 'home',  'Jumana Shnoudi',        '0790180841', 'Deir Ghbar',    '',       ''),
    (23, '19:00', 1, 'home',  'Jack Armani',           '0795720539', 'Shmeisani',     '',       ''),
    (23, '19:00', 2, 'home',  'Diala Petro',           '0799790308', 'Naour',         '',       ''),
    (23, '19:30', 1, 'home',  'Areej Sawalha',         '0798750633', 'Marj Al Hamam', '',       ''),
    (23, '20:00', 1, 'home',  'Muthafar Batarseh',     '0791461145', 'Marj Al Hamam', '',       ''),
    (23, '20:00', 2, 'home',  'Maryana Haddad',        '0777079848', 'Jubeiha',       '',       ''),
    (23, '21:00', 1, 'home',  'Sally Samaan',          '0790246557', 'Abdoun',        '',       '')
  ) as v(d, t, car, kind, name, phone, area, addr, note);

  -- Every area must have been found.
  select string_agg(name, ', ') into bad from dec_visits
  where team_notes like '%(Imported from the December sheet)%' and area_id is null;
  if bad is not null then raise exception 'Area not found for: %. Nothing was changed.', bad; end if;

  -- No time may hold more visits than it has places, and every visit must be inside its car's hours.
  with s as (select slot_minutes as step, default_capacity as cap from dec_settings where id = 1),
  -- Each imported visit, its lane (the car on a day with two or more cars, else 0) and every half-hour it covers.
  held as (
    select v.id, v.name, v.day, v.visit_time,
           case when (select count(*) from dec_lanes(v.day)) >= 2 then v.car_id else 0 end as lane, g.m
    from dec_visits v, s,
         generate_series((dec_min(v.visit_time) / s.step) * s.step,
                         coalesce(dec_min(v.until_time), dec_min(v.visit_time) + s.step) - 1, s.step) g(m)
    where v.team_notes like '%(Imported from the December sheet)%'),
  room as (
    select h.*,
           -- places at that time: 0 if outside the car's hours or blocked
           case when not exists (select 1 from dec_lanes(h.day) l where l.car_key = h.lane and h.m >= l.a and h.m + s.step <= l.z) then 0
                when coalesce((select o.blocked from dec_slot_overrides o where o.day = h.day and o.car_key = h.lane and dec_min(o.slot_time) = h.m), false) then 0
                else coalesce((select o.capacity from dec_slot_overrides o where o.day = h.day and o.car_key = h.lane and dec_min(o.slot_time) = h.m), s.cap) end as places,
           (select count(*) from dec_visits x
            where x.day = h.day and x.status in ('new','confirmed','done') and x.visit_time is not null
              and (h.lane = 0 or x.car_id = h.lane)
              and dec_min(x.visit_time) < h.m + s.step
              and coalesce(dec_min(x.until_time), dec_min(x.visit_time) + s.step) > h.m) as used
    from held h, s)
  select string_agg(distinct name || ' (' || to_char(day, 'FMDD Mon') || ' ' || to_char(visit_time, 'HH24:MI') || ')', ', ') into bad
  from room where used > places;
  if bad is not null then raise exception 'These don''t fit (clash or outside the hours): %. Nothing was changed.', bad; end if;

end $$;
