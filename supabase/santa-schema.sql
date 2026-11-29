-- =====================================================================
-- Santa Booking: complete database schema (separate "Santa Booking" Supabase project)
--
-- One file with the final state of everything the Santa pages (public/santa/) need.
-- Safe to run at any time in Supabase > SQL Editor:
--   * on the live project it changes nothing and keeps every row;
--   * on a brand-new project it creates everything, plus starter cars and areas.
-- It never drops a table and never deletes or overwrites data.
--
-- On a brand-new project, afterwards:
--   1. Authentication > Providers > Email: turn off "Allow new users to sign up".
--   2. Create the owner login (Authentication > Users > Add user), add it to the
--      admins table with a name and tick is_owner.
--   3. Copy the Project URL and publishable key into public/santa/config.js.
--   4. Add the team with the "Adding team members" script at the end of this file.
-- =====================================================================


-- ---------- Extensions -----------------------------------------------
-- None needed: gen_random_uuid() is built in. (the team script at the end uses pgcrypto,
-- which Supabase installs in the "extensions" schema by default.)


-- ---------- Sequences ------------------------------------------------

-- Booking references S1001, S1002, ...
create sequence if not exists booking_ref_seq start 1001;


-- ---------- Tables ---------------------------------------------------
-- Each table is created in full on a new project. The "add column if not exists"
-- lines bring an older copy up to date and do nothing when the column is there.

-- The night's settings: always exactly one row (id = 1).
create table if not exists settings (
  id              int primary key default 1 check (id = 1),
  event_date      date    not null default '2026-12-24',
  start_time      time    not null default '15:00',
  end_time        time    not null default '22:30',
  slot_minutes    int     not null default 30 check (slot_minutes between 5 and 240),
  default_capacity int    not null default 1  check (default_capacity >= 0),
  cutoff_hours    int     not null default 48 check (cutoff_hours >= 0),
  borrow_km       numeric not null default 5,      -- how far another car may travel to take a booking
  booking_open    boolean not null default true,   -- master on/off switch for the public form
  contact_phone   text    not null default '',
  cliq_alias      text    not null default '',
  price_note      text    not null default ''
);
alter table settings add column if not exists event_date       date    not null default '2026-12-24';
alter table settings add column if not exists start_time       time    not null default '15:00';
alter table settings add column if not exists end_time         time    not null default '22:30';
alter table settings add column if not exists slot_minutes     int     not null default 30;
alter table settings add column if not exists default_capacity int     not null default 1;
alter table settings add column if not exists cutoff_hours     int     not null default 48;
alter table settings add column if not exists borrow_km        numeric not null default 5;
alter table settings add column if not exists booking_open     boolean not null default true;
alter table settings add column if not exists contact_phone    text    not null default '';
alter table settings add column if not exists cliq_alias       text    not null default '';
alter table settings add column if not exists price_note       text    not null default '';

create table if not exists cars (
  id      serial primary key,
  name    text    not null,
  driver  text    not null default '',
  phone   text    not null default '',
  active  boolean not null default true,
  sort    int     not null default 0,
  start_time time,   -- this car's own hours; null = the night's hours
  end_time   time
);
alter table cars add column if not exists driver     text    not null default '';
alter table cars add column if not exists phone      text    not null default '';
alter table cars add column if not exists active     boolean not null default true;
alter table cars add column if not exists sort       int     not null default 0;
alter table cars add column if not exists start_time time;
alter table cars add column if not exists end_time   time;

create table if not exists areas (
  id      serial primary key,
  name_en text    not null,
  name_ar text    not null default '',
  car_id  int     references cars(id) on delete set null,   -- home car for this area
  car2_id int     references cars(id) on delete set null,   -- optional second car sharing it
  lat     double precision,
  lng     double precision,
  active  boolean not null default true,
  sort    int     not null default 0
);
alter table areas add column if not exists name_ar text    not null default '';
alter table areas add column if not exists car_id  int;
alter table areas add column if not exists car2_id int;
alter table areas add column if not exists lat     double precision;
alter table areas add column if not exists lng     double precision;
alter table areas add column if not exists active  boolean not null default true;
alter table areas add column if not exists sort    int     not null default 0;

-- Per car + slot: override capacity and/or block it.
create table if not exists slot_overrides (
  car_id    int  not null references cars(id) on delete cascade,
  slot_time time not null,
  capacity  int  check (capacity >= 0),          -- null = use default_capacity
  blocked   boolean not null default false,
  primary key (car_id, slot_time)
);
alter table slot_overrides add column if not exists capacity int;
alter table slot_overrides add column if not exists blocked  boolean not null default false;

create table if not exists bookings (
  id              uuid primary key default gen_random_uuid(),
  ref             text unique not null default ('S' || nextval('booking_ref_seq')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      text not null default 'Website',
  name            text not null,
  phone           text not null,
  email           text not null default '',
  area_id         int references areas(id) on delete set null,
  lat             double precision,
  lng             double precision,
  maps_link       text not null default '',
  address_details text not null default '',
  gift_message    text not null default '',
  notes           text not null default '',
  payment_method  text not null default 'cash' check (payment_method in ('cash','cliq','transfer')),  -- how they said they'd donate
  paid            boolean not null default false,   -- donation received
  amount          numeric,                          -- donation received (JD)
  donation_method text check (donation_method in ('cash','cliq','transfer')),  -- how they actually donated
  collected_by    int references cars(id) on delete set null,                  -- car that collected it
  preferred_time  time not null,            -- what the family asked for
  slot_time       time,                     -- what they got (null while on waitlist)
  car_id          int references cars(id) on delete set null,
  status          text not null default 'new'
                  check (status in ('new','confirmed','done','cancelled','waitlist')),
  admin_notes     text not null default '',
  lang            text not null default 'en'
);
alter table bookings add column if not exists created_at      timestamptz not null default now();
alter table bookings add column if not exists updated_at      timestamptz not null default now();
alter table bookings add column if not exists updated_by      text not null default 'Website';
alter table bookings add column if not exists email           text not null default '';
alter table bookings add column if not exists area_id         int;
alter table bookings add column if not exists lat             double precision;
alter table bookings add column if not exists lng             double precision;
alter table bookings add column if not exists maps_link       text not null default '';
alter table bookings add column if not exists address_details text not null default '';
alter table bookings add column if not exists gift_message    text not null default '';
alter table bookings add column if not exists notes           text not null default '';
alter table bookings add column if not exists payment_method  text not null default 'cash';
alter table bookings add column if not exists paid            boolean not null default false;
alter table bookings add column if not exists amount          numeric;
alter table bookings add column if not exists donation_method text;
alter table bookings add column if not exists collected_by    int;
alter table bookings add column if not exists slot_time       time;
alter table bookings add column if not exists car_id          int;
alter table bookings add column if not exists status          text not null default 'new';
alter table bookings add column if not exists admin_notes     text not null default '';
alter table bookings add column if not exists lang            text not null default 'en';
-- The first version defaulted to 'public form'. The value is never used (the history
-- trigger always fills in who made the change), so this only tidies the column.
alter table bookings alter column updated_by set default 'Website';

-- Every change to a booking: {field: [old, new]} and who made it.
create table if not exists booking_history (
  id          bigserial primary key,
  booking_id  uuid not null references bookings(id) on delete cascade,
  at          timestamptz not null default now(),
  by_name     text not null,
  changes     jsonb not null
);

-- Messages from the Contact page.
create table if not exists messages (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text not null,
  phone      text not null default '',
  email      text not null default '',
  message    text not null,
  handled    boolean not null default false
);
alter table messages add column if not exists created_at timestamptz not null default now();
alter table messages add column if not exists phone      text not null default '';
alter table messages add column if not exists email      text not null default '';
alter table messages add column if not exists handled    boolean not null default false;

-- Contact messages that look like spam. Only the team can read them.
create table if not exists messages_spam (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name       text not null default '',
  phone      text not null default '',
  email      text not null default '',
  message    text not null default '',
  reason     text not null default ''
);

-- Team members allowed into the admin page, one row per person (login email,
-- real name). Owners can also read the Activity log. Rows are added in the
-- Supabase dashboard or with the team script at the end of this file, never from the website.
create table if not exists admins (
  email    text primary key,
  name     text,
  is_owner boolean not null default false
);
alter table admins add column if not exists name     text;
alter table admins add column if not exists is_owner boolean not null default false;

-- Activity log: every change, who made it and when. Read-only for everyone.
create table if not exists activity_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      text not null,              -- team member's name, or 'Website' for families
  action     text not null,              -- created / changed / deleted / signed in / exported ...
  entity     text not null,              -- booking / car / area / settings / time slot / message / team
  entity_id  text,
  label      text,                       -- e.g. "S1003 · Haddad family"
  changes    jsonb                       -- {field: [old, new]} for changes; the full record for created/deleted
);


-- ---------- Constraints ----------------------------------------------
-- The tables above already have these on a new project. This only adds one that
-- is missing from an older copy (same name Postgres gives it). If existing rows
-- break the rule it is added as NOT VALID: new rows are checked, old rows are kept.

do $$
declare r record;
begin
  for r in select * from (values
    ('settings',        'settings_id_check',               'check (id = 1)'),
    ('settings',        'settings_slot_minutes_check',     'check (slot_minutes between 5 and 240)'),
    ('settings',        'settings_default_capacity_check', 'check (default_capacity >= 0)'),
    ('settings',        'settings_cutoff_hours_check',     'check (cutoff_hours >= 0)'),
    ('areas',           'areas_car_id_fkey',               'foreign key (car_id) references cars(id) on delete set null'),
    ('areas',           'areas_car2_id_fkey',              'foreign key (car2_id) references cars(id) on delete set null'),
    ('slot_overrides',  'slot_overrides_car_id_fkey',      'foreign key (car_id) references cars(id) on delete cascade'),
    ('slot_overrides',  'slot_overrides_capacity_check',   'check (capacity >= 0)'),
    ('bookings',        'bookings_area_id_fkey',           'foreign key (area_id) references areas(id) on delete set null'),
    ('bookings',        'bookings_collected_by_fkey',      'foreign key (collected_by) references cars(id) on delete set null'),
    ('bookings',        'bookings_car_id_fkey',            'foreign key (car_id) references cars(id) on delete set null'),
    ('bookings',        'bookings_payment_method_check',   'check (payment_method in (''cash'',''cliq'',''transfer''))'),
    ('bookings',        'bookings_donation_method_check',  'check (donation_method in (''cash'',''cliq'',''transfer''))'),
    ('bookings',        'bookings_status_check',           'check (status in (''new'',''confirmed'',''done'',''cancelled'',''waitlist''))'),
    ('booking_history', 'booking_history_booking_id_fkey', 'foreign key (booking_id) references bookings(id) on delete cascade')
  ) v(tbl, con, def) loop
    if not exists (select 1 from pg_constraint
                   where conrelid = format('public.%I', r.tbl)::regclass and conname = r.con) then
      begin
        execute format('alter table public.%I add constraint %I %s', r.tbl, r.con, r.def);
      exception when others then
        execute format('alter table public.%I add constraint %I %s not valid', r.tbl, r.con, r.def);
      end;
    end if;
  end loop;
end $$;


-- ---------- Indexes --------------------------------------------------

create index if not exists bookings_car_id_slot_time_idx on bookings (car_id, slot_time);
create index if not exists bookings_status_idx on bookings (status);
create index if not exists activity_log_at on activity_log (at desc);


-- ---------- Helper functions -----------------------------------------

-- Is the signed-in user on the team?
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where lower(email) = lower(auth.jwt() ->> 'email'));
$$;

-- Is the signed-in user an owner? (Only owners can read the Activity log.)
create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where lower(email) = lower(auth.jwt() ->> 'email') and is_owner);
$$;

-- Distance in km between two points.
create or replace function km(lat1 double precision, lng1 double precision,
                              lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select case when lat1 is null or lat2 is null then null else
    6371 * 2 * asin(sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
  end;
$$;

-- Minutes into the evening. Times before 06:00 count as after midnight (00:30 -> 24:30).
create or replace function tmin(t time) returns int
language sql immutable as $$
  select (extract(hour from t) * 60 + extract(minute from t))::int
         + case when t < time '06:00' then 1440 else 0 end;
$$;

-- The night's span in minutes, widened by any car with longer hours.
create or replace function night_span(out a int, out z int, out step int)
language sql stable security definer set search_path = public as $$
  select least(tmin(s.start_time), coalesce((select min(tmin(start_time)) from cars where active and start_time is not null), tmin(s.start_time))),
         greatest(tmin(s.end_time), coalesce((select max(tmin(end_time)) from cars where active and end_time is not null), tmin(s.end_time))),
         s.slot_minutes
  from settings s where s.id = 1;
$$;

-- All slot start times of the night, in order.
create or replace function slot_list() returns setof time
language sql stable security definer set search_path = public as $$
  select (time '00:00' + make_interval(mins => g % 1440))::time
  from night_span() n, generate_series(n.a, n.z - n.step, n.step) g
  order by g;
$$;

-- Free places a car has in a slot (0 if blocked / inactive).
create or replace function car_free(p_car int, p_slot time) returns int
language sql stable security definer set search_path = public as $$
  select case
    when not c.active or coalesce(o.blocked, false) then 0
    when tmin(p_slot) < tmin(coalesce(c.start_time, s.start_time))
      or tmin(p_slot) + s.slot_minutes > tmin(coalesce(c.end_time, s.end_time)) then 0
    else greatest(0, coalesce(o.capacity, s.default_capacity) - (
      select count(*) from bookings b
      where b.car_id = p_car and b.slot_time = p_slot
        and b.status in ('new','confirmed','done')))::int
  end
  from cars c
  cross join settings s
  left join slot_overrides o on o.car_id = c.id and o.slot_time = p_slot
  where c.id = p_car and s.id = 1;
$$;

-- How far a car would be from a point at a given slot:
-- distance to its stop just before / just after, else to the centre of its home areas.
create or replace function car_distance(p_car int, p_slot time,
                                        p_lat double precision, p_lng double precision)
returns double precision
language sql stable security definer set search_path = public as $$
  with s as (select slot_minutes from settings where id = 1),
  near_stops as (
    select km(p_lat, p_lng, coalesce(b.lat, a.lat), coalesce(b.lng, a.lng)) d
    from bookings b left join areas a on a.id = b.area_id, s
    where b.car_id = p_car
      and b.status in ('new','confirmed','done')
      and b.slot_time in (p_slot - make_interval(mins => s.slot_minutes),
                          p_slot + make_interval(mins => s.slot_minutes))
  ),
  zone as (
    select km(p_lat, p_lng, avg(lat), avg(lng)) d
    from areas where p_car in (car_id, car2_id) and lat is not null
  )
  select coalesce((select min(d) from near_stops), (select d from zone));
$$;

-- The website only books an area's own cars, so busy areas can't take other areas' places.
-- With two cars: the one with more room at that time, then the one with fewer visits that night.
create or replace function home_car(p_slot time, p_area int) returns int
language sql stable security definer set search_path = public as $$
  select c.id
  from areas a join cars c on c.id in (a.car_id, a.car2_id)
  where a.id = p_area and car_free(c.id, p_slot) > 0
  order by car_free(c.id, p_slot) desc,
           (select count(*) from bookings b where b.car_id = c.id and b.status in ('new','confirmed','done')),
           c.sort, c.id
  limit 1;
$$;

-- Choose a car for a booking, or null if none fits. Not used by the website or the admin page
-- today (the admin page works out suggestions itself); kept for use from the SQL Editor.
-- 1) the area's own car(s) if one has room,
-- 2) else the closest other car with room, within borrow_km.
create or replace function pick_car(p_slot time, p_area int,
                                    p_lat double precision, p_lng double precision)
returns int
language plpgsql stable security definer set search_path = public as $$
declare
  v_home int;
  v_home2 int;
  v_lat double precision := p_lat;
  v_lng double precision := p_lng;
  v_borrow numeric;
  v_car int;
begin
  select car_id, car2_id, coalesce(v_lat, lat), coalesce(v_lng, lng)
    into v_home, v_home2, v_lat, v_lng from areas where id = p_area;
  select borrow_km into v_borrow from settings where id = 1;

  v_car := home_car(p_slot, p_area);
  if v_car is not null then
    return v_car;
  end if;

  if v_lat is null then
    -- No location at all: any car with room, least busy first.
    select c.id into v_car from cars c
    where c.active and car_free(c.id, p_slot) > 0
    order by (select count(*) from bookings b where b.car_id = c.id
              and b.status in ('new','confirmed','done')), c.sort, c.id
    limit 1;
    return v_car;
  end if;

  select c.id into v_car from cars c
  where c.active and c.id is distinct from v_home and c.id is distinct from v_home2
    and car_free(c.id, p_slot) > 0
    and coalesce(car_distance(c.id, p_slot, v_lat, v_lng), 0) <= v_borrow
  order by coalesce(car_distance(c.id, p_slot, v_lat, v_lng), 999), c.sort, c.id
  limit 1;
  return v_car;
end;
$$;

-- Open for bookings: the switch is on and it's before the cutoff (Amman time).
create or replace function bookings_open() returns boolean
language sql stable as $$
  select s.booking_open and
         now() < ((s.event_date + s.start_time) at time zone 'Asia/Amman')
                 - make_interval(hours => s.cutoff_hours)
  from settings s where s.id = 1;
$$;

-- Spam check for Contact messages. Returns why a message looks like spam, or null.
create or replace function message_spam_reason(p_message text)
returns text
language sql immutable set search_path = public as $$
  select case
    -- links other than Google Maps (families sometimes paste their map link)
    when regexp_replace(coalesce(p_message, ''),
           '(https?://)?(www\.)?(maps\.app\.goo\.gl|goo\.gl/maps|maps\.google\.[a-z.]+|google\.[a-z.]+/maps)[^[:space:]]*',
           '', 'gi') ~* '(https?://|www\.)' then 'link'
    -- Cyrillic, Chinese, Japanese or Korean script
    when coalesce(p_message, '') ~ '[Ѐ-ӿ぀-ヿ㐀-鿿가-힯]' then 'script'
    else null
  end;
$$;

-- Who is making this request, decided by the database (never by the browser):
--   a signed-in team member: their name from "admins"
--   the public website: 'Website'
--   the Supabase dashboard: 'Supabase dashboard'
create or replace function current_actor() returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.jwt() ->> 'email' is not null then
      coalesce((select nullif(trim(name), '') from admins where lower(email) = lower(auth.jwt() ->> 'email')),
               auth.jwt() ->> 'email')
    when coalesce(current_setting('request.headers', true), '') = '' then 'Supabase dashboard'
    else 'Website'
  end;
$$;


-- ---------- Public functions (booking form and Contact page) ----------

create or replace function public_config() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'event_date', s.event_date,
    'slot_minutes', s.slot_minutes,
    'start_time', (select to_char(time '00:00' + make_interval(mins => a % 1440), 'HH24:MI') from night_span()),
    'end_time', (select to_char(time '00:00' + make_interval(mins => z % 1440), 'HH24:MI') from night_span()),
    'open', bookings_open(),
    'contact_phone', s.contact_phone,
    'cliq_alias', s.cliq_alias,
    'price_note', s.price_note,
    'areas', (select coalesce(jsonb_agg(jsonb_build_object(
                'id', id, 'en', name_en, 'ar', name_ar, 'lat', lat, 'lng', lng)
                order by sort, name_en), '[]') from areas where active)
  ) from settings s where s.id = 1;
$$;

-- Which slots are bookable in this family's area (its home car only; the pin doesn't matter).
create or replace function public_availability(p_area int,
                                               p_lat double precision default null,
                                               p_lng double precision default null)
returns table (slot text, available boolean)
language sql stable security definer set search_path = public as $$
  select to_char(t, 'HH24:MI'), home_car(t, p_area) is not null
  from slot_list() t order by tmin(t);
$$;

-- Create a booking. Returns {ok, ref, slot} or {ok:false, reason, suggestions}.
create or replace function public_book(
  p_name text, p_phone text, p_email text, p_area int,
  p_lat double precision, p_lng double precision,
  p_maps_link text, p_address text, p_gift text, p_notes text,
  p_payment text, p_slot text, p_waitlist boolean, p_lang text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_slot time;
  v_car int;
  v_ref text;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  v_sugg jsonb;
begin
  -- One booking at a time, so two families can't grab the same last place.
  perform pg_advisory_xact_lock(724);

  if not bookings_open() then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then
    return jsonb_build_object('ok', false, 'reason', 'name');
  end if;
  if v_phone !~ '^(\+?962|0)?7[789][0-9]{7}$' then
    return jsonb_build_object('ok', false, 'reason', 'phone');
  end if;
  if length(p_name) > 100 or length(coalesce(p_email, '')) > 200 or length(coalesce(p_maps_link, '')) > 500
     or length(coalesce(p_address, '')) > 300 or length(coalesce(p_gift, '')) > 600 or length(coalesce(p_notes, '')) > 600 then
    return jsonb_build_object('ok', false, 'reason', 'long');
  end if;
  -- Light abuse guard: at most 40 website bookings in any 10 minutes.
  if (select count(*) from bookings where created_at > now() - interval '10 minutes') >= 40 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  if not exists (select 1 from areas where id = p_area and active) then
    return jsonb_build_object('ok', false, 'reason', 'area');
  end if;
  if coalesce(p_payment, '') not in ('cash','cliq','transfer') then
    return jsonb_build_object('ok', false, 'reason', 'payment');
  end if;
  -- Every booking needs a map pin inside Jordan and a Google Maps link.
  if p_lat is null or p_lng is null or p_lat not between 29 and 33.5 or p_lng not between 34.8 and 39.5
     or length(trim(coalesce(p_maps_link, ''))) < 8 then
    return jsonb_build_object('ok', false, 'reason', 'pin');
  end if;
  begin
    v_slot := p_slot::time;
  exception when others then
    return jsonb_build_object('ok', false, 'reason', 'slot');
  end;
  if v_slot not in (select slot_list()) then
    return jsonb_build_object('ok', false, 'reason', 'slot');
  end if;
  -- Same phone already holds an active booking.
  if exists (select 1 from bookings
             where regexp_replace(phone, '[^0-9]', '', 'g') ~ (right(regexp_replace(v_phone, '[^0-9]', '', 'g'), 9) || '$')
               and status in ('new','confirmed','waitlist')) then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end if;

  -- If the time turned out to be free after all, book it rather than waitlisting them.
  v_car := home_car(v_slot, p_area);
  if not coalesce(p_waitlist, false) then
    if v_car is null then
      select coalesce(jsonb_agg(x.s), '[]') into v_sugg from (
        select to_char(t, 'HH24:MI') s from slot_list() t
        where home_car(t, p_area) is not null
        order by abs(tmin(t) - tmin(v_slot)), tmin(t)
        limit 3) x;
      return jsonb_build_object('ok', false, 'reason', 'full', 'suggestions', v_sugg);
    end if;
  end if;

  insert into bookings (name, phone, email, area_id, lat, lng, maps_link, address_details,
                        gift_message, notes, payment_method, preferred_time, slot_time,
                        car_id, status, lang)
  values (trim(p_name), v_phone, coalesce(trim(p_email), ''), p_area, p_lat, p_lng,
          coalesce(trim(p_maps_link), ''), coalesce(trim(p_address), ''),
          coalesce(trim(p_gift), ''), coalesce(trim(p_notes), ''),
          p_payment,
          v_slot,
          case when v_car is null then null else v_slot end,
          v_car,
          case when v_car is null then 'waitlist' else 'new' end,
          case when p_lang = 'ar' then 'ar' else 'en' end)
  returning ref into v_ref;

  return jsonb_build_object('ok', true, 'ref', v_ref,
                            'waitlist', v_car is null, 'slot', to_char(v_slot, 'HH24:MI'));
end;
$$;

-- The Contact form. Spam goes to messages_spam; the sender always sees "sent".
-- Spam: no page timer, hidden "website" field filled, sent within 3 seconds,
-- links other than Google Maps, Cyrillic/CJK script, or the same text within 24 hours.
-- The same phone or email can send at most 3 messages an hour.
-- (The first version took 4 arguments; it is removed so every message gets checked.)
drop function if exists public_message(text, text, text, text);
create or replace function public_message(
  p_name text, p_phone text, p_email text, p_message text,
  p_website text default null, p_elapsed_ms int default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_name    text := trim(coalesce(p_name, ''));
  v_phone   text := trim(coalesce(p_phone, ''));
  v_email   text := lower(trim(coalesce(p_email, '')));
  v_message text := trim(coalesce(p_message, ''));
  v_digits  text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_reason  text;
begin
  if length(v_name) < 2 or length(v_message) < 2 then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if length(v_message) > 4000 or length(v_name) > 120 or length(v_phone) > 40 or length(v_email) > 200 then
    return jsonb_build_object('ok', false, 'reason', 'long');
  end if;

  -- Overall cap (as before): at most 20 messages in any 10 minutes.
  if (select count(*) from messages where created_at > now() - interval '10 minutes') >= 20 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;

  -- Same phone or email: at most 3 messages an hour.
  if (length(v_digits) >= 7 and (select count(*) from messages
        where created_at > now() - interval '1 hour'
          and regexp_replace(phone, '[^0-9]', '', 'g') = v_digits) >= 3)
     or (v_email <> '' and (select count(*) from messages
        where created_at > now() - interval '1 hour' and lower(email) = v_email) >= 3) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;

  v_reason := case
    when p_elapsed_ms is null then 'not from the page'
    when coalesce(trim(p_website), '') <> '' then 'hidden field filled'
    when p_elapsed_ms < 3000 then 'sent too fast'
    else message_spam_reason(v_message)
  end;
  if v_reason is null and exists (select 1 from messages
       where created_at > now() - interval '24 hours' and message = v_message) then
    v_reason := 'duplicate';
  end if;

  if v_reason is not null then
    -- Keep at most 2,000 spam rows a day so a flood can't fill the database.
    if (select count(*) from messages_spam where created_at > now() - interval '24 hours') < 2000 then
      insert into messages_spam (name, phone, email, message, reason)
      values (left(v_name, 120), left(v_phone, 40), left(v_email, 200), left(v_message, 4000), v_reason);
    end if;
    return jsonb_build_object('ok', true);   -- looks "sent" to the sender
  end if;

  insert into messages (name, phone, email, message)
  values (v_name, v_phone, v_email, v_message);
  return jsonb_build_object('ok', true);
end;
$$;

-- Admin helper: suggest a car for a booking. Not called by the admin page today; kept for the SQL Editor.
create or replace function admin_suggest_car(p_booking uuid, p_slot text)
returns int
language plpgsql stable security definer set search_path = public as $$
declare b bookings;
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  select * into b from bookings where id = p_booking;
  return pick_car(p_slot::time, b.area_id, b.lat, b.lng);
end;
$$;


-- ---------- Trigger functions ----------------------------------------

-- Bookings: "updated_by" and the booking history always use the real person.
create or replace function log_booking_change() returns trigger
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
    insert into booking_history (booking_id, by_name, changes) values (new.id, new.updated_by, diff);
  end if;
  return new;
end;
$$;

-- Activity log entry for every insert / update / delete. tg_argv[0] is the kind of record.
create or replace function log_activity() returns trigger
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

  insert into activity_log (actor, action, entity, entity_id, label, changes)
  values (
    current_actor(),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
    ent,
    coalesce(rec ->> 'id', rec ->> 'email'),
    case ent
      when 'booking'     then concat_ws(' · ', rec ->> 'ref', rec ->> 'name')
      when 'car'         then rec ->> 'name'
      when 'area'        then rec ->> 'name_en'
      when 'settings'    then 'Night settings'
      when 'time slot'   then concat((select name from cars where id = (rec ->> 'car_id')::int), ' at ', left(rec ->> 'slot_time', 5))
      when 'message'     then concat('Message from ', rec ->> 'name')
      when 'team member' then coalesce(nullif(rec ->> 'name', ''), rec ->> 'email')
    end,
    diff);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Activity log: sign-in / export entries get the real name and time, whatever the browser sends.
create or replace function stamp_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.actor := current_actor();
  new.at := now();
  return new;
end;
$$;


-- ---------- Required rows and starter data ---------------------------
-- Placed before the triggers so a new project's starter rows don't fill the Activity log.

-- The single settings row the whole app reads.
insert into settings (id) values (1) on conflict (id) do nothing;

-- Starter cars and Amman areas (from seed.sql), for a brand-new project only.
-- Skipped as soon as the database has any car, area, booking or log entry,
-- so it never adds back something the team deleted. Edit them later in Admin > Setup.
-- Area coordinates are approximate neighbourhood centres.
do $$
begin
  if exists (select 1 from cars) or exists (select 1 from areas)
     or exists (select 1 from bookings) or exists (select 1 from activity_log) then
    return;
  end if;

  insert into cars (id, name, sort) values
    (1, 'Car 1', 1), (2, 'Car 2', 2), (3, 'Car 3', 3), (4, 'Car 4', 4),
    (5, 'Car 5', 5), (6, 'Car 6', 6), (7, 'Car 7', 7), (8, 'Car 8', 8);
  perform setval(pg_get_serial_sequence('public.cars', 'id'), 8);

  -- Zones follow last year's car routes.
  insert into areas (name_en, car_id, lat, lng, sort) values
    ('1st Circle', 6, 31.9515, 35.9239, 1),
    ('2nd Circle', 6, 31.954, 35.918, 2),
    ('3rd Circle', 6, 31.9563, 35.9106, 3),
    ('4th Circle', 2, 31.958, 35.902, 4),
    ('5th Circle', 2, 31.961, 35.8935, 5),
    ('6th Circle', 2, 31.966, 35.884, 6),
    ('7th Circle', 5, 31.969, 35.874, 7),
    ('8th Circle', 5, 31.972, 35.858, 8),
    ('Abdali', 6, 31.964, 35.91, 10),
    ('Abdoun', 1, 31.943, 35.889, 10),
    ('Airport Road', 3, 31.9, 35.9, 10),
    ('Al Bnayat', 3, 31.899, 35.864, 10),
    ('Al Madina St', 7, 31.99, 35.865, 10),
    ('Bayader Wadi Al Seer', 8, 31.953, 35.835, 10),
    ('Dabouq', 4, 31.99, 35.81, 10),
    ('Dahiyat Al Ameer Rashed', 5, 31.996, 35.862, 10),
    ('Dahiyat Al Rasheed', 7, 32.012, 35.862, 10),
    ('Dahiyet Al Hussein', 1, 31.972, 35.886, 10),
    ('Deir Ghbar', 1, 31.953, 35.858, 10),
    ('Downtown / Al Balad', 6, 31.952, 35.934, 10),
    ('Dwar Al Nahda', 8, 31.952, 35.825, 10),
    ('Gardens', 7, 31.989, 35.877, 10),
    ('Jabal Al Hussein', 6, 31.974, 35.92, 10),
    ('Jabal Al Webdeh', 6, 31.958, 35.922, 10),
    ('Jabal Amman', 6, 31.952, 35.918, 10),
    ('Jandaweel', 8, 31.96, 35.85, 10),
    ('Jubeiha', 7, 32.026, 35.867, 10),
    ('Khalda', 4, 31.998, 35.846, 10),
    ('Kilo', 5, 32.01, 35.85, 10),
    ('Korsi', 4, 31.983, 35.836, 10),
    ('Marj Al Hamam', 3, 31.887, 35.836, 10),
    ('Mecca St', 7, 31.98, 35.865, 10),
    ('Dahiyet Al Nakheel', 3, 31.9, 35.85, 10),
    ('Naour', 3, 31.875, 35.83, 10),
    ('Rabieh', 5, 31.98, 35.88, 10),
    ('Shmeisani', 6, 31.972, 35.9, 10),
    ('Swefieh', 1, 31.955, 35.865, 10),
    ('Thuhair', 8, 31.97, 35.825, 10),
    ('Tla'' Al Ali', 7, 32.003, 35.865, 10),
    ('Um Al Kondom', 3, 31.885, 35.82, 10),
    ('Um Al Sumaq', 4, 31.981, 35.85, 10),
    ('Um Uthaina', 2, 31.967, 35.88, 10),
    ('University St', 7, 32.015, 35.872, 10),
    ('Wadi Al Seer', 8, 31.955, 35.815, 10),
    ('Yasmeen', 3, 31.918, 35.905, 10),
    ('Other', null, null, null, 99);
end $$;


-- ---------- Triggers -------------------------------------------------

drop trigger if exists bookings_history on bookings;
create trigger bookings_history before insert or update on bookings
  for each row execute function log_booking_change();

drop trigger if exists log_bookings on bookings;
drop trigger if exists log_cars on cars;
drop trigger if exists log_areas on areas;
drop trigger if exists log_settings on settings;
drop trigger if exists log_slots on slot_overrides;
drop trigger if exists log_messages on messages;
drop trigger if exists log_admins on admins;
create trigger log_bookings after insert or update or delete on bookings       for each row execute function log_activity('booking');
create trigger log_cars     after insert or update or delete on cars           for each row execute function log_activity('car');
create trigger log_areas    after insert or update or delete on areas          for each row execute function log_activity('area');
create trigger log_settings after insert or update or delete on settings       for each row execute function log_activity('settings');
create trigger log_slots    after insert or update or delete on slot_overrides for each row execute function log_activity('time slot');
create trigger log_messages after insert or update or delete on messages       for each row execute function log_activity('message');
create trigger log_admins   after insert or update or delete on admins         for each row execute function log_activity('team member');

drop trigger if exists stamp_activity on activity_log;
create trigger stamp_activity before insert on activity_log for each row execute function stamp_activity();


-- ---------- Row level security and policies --------------------------
-- The public reaches the data only through the public_* functions.
-- Everything else needs a team login (a row in admins).

alter table settings        enable row level security;
alter table cars            enable row level security;
alter table areas           enable row level security;
alter table slot_overrides  enable row level security;
alter table bookings        enable row level security;
alter table booking_history enable row level security;
alter table messages        enable row level security;
alter table messages_spam   enable row level security;
alter table admins          enable row level security;
alter table activity_log    enable row level security;

drop policy if exists admin_all on settings;
drop policy if exists admin_all on cars;
drop policy if exists admin_all on areas;
drop policy if exists admin_all on slot_overrides;
drop policy if exists admin_all on bookings;
drop policy if exists admin_all on booking_history;
drop policy if exists admin_all on messages;
drop policy if exists admin_all on messages_spam;
drop policy if exists admin_read on admins;
drop policy if exists log_read on activity_log;
drop policy if exists log_add on activity_log;

create policy admin_all on settings        for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on cars            for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on areas           for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on slot_overrides  for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on bookings        for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on booking_history for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on messages        for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on messages_spam   for all to authenticated using (is_admin()) with check (is_admin());
-- The team list: the team can read it; it is changed only from the Supabase dashboard.
create policy admin_read on admins         for select to authenticated using (is_admin());
-- Activity log: only owners read it; the team can add its own sign-in / export entries.
create policy log_read on activity_log for select to authenticated using (is_owner());
create policy log_add  on activity_log for insert to authenticated
  with check (is_admin() and entity = 'team' and action in ('signed in', 'signed out', 'exported', 'printed', 'copied'));


-- ---------- Grants ---------------------------------------------------

-- Nobody can change the team list or edit/delete log entries through the API.
revoke insert, update, delete on admins from anon, authenticated;
revoke update, delete, truncate on activity_log from anon, authenticated;

grant usage on sequence booking_ref_seq to authenticated;
grant usage, select on sequence activity_log_id_seq to authenticated;

-- Functions: only these can be called from the website; everything else runs inside them.
-- Each function loses only the access it shouldn't have, so access that is already
-- right is left exactly as it is.
revoke execute on function km(double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke execute on function tmin(time)                     from public, anon, authenticated;
revoke execute on function night_span()                   from public, anon, authenticated;
revoke execute on function slot_list()                    from public, anon, authenticated;
revoke execute on function car_free(int, time)            from public, anon, authenticated;
revoke execute on function car_distance(int, time, double precision, double precision) from public, anon, authenticated;
revoke execute on function home_car(time, int)            from public, anon, authenticated;
revoke execute on function pick_car(time, int, double precision, double precision) from public, anon, authenticated;
revoke execute on function bookings_open()                from public, anon, authenticated;
revoke execute on function message_spam_reason(text)      from public, anon, authenticated;
revoke execute on function current_actor()                from public, anon, authenticated;
revoke execute on function log_booking_change()           from public, anon, authenticated;
revoke execute on function log_activity()                 from public, anon, authenticated;
revoke execute on function stamp_activity()               from public, anon, authenticated;

-- Team only (signed in, and the function itself checks the admins list).
revoke execute on function is_admin()                     from public, anon;
revoke execute on function is_owner()                     from public, anon;
revoke execute on function admin_suggest_car(uuid, text)  from public, anon;
grant execute on function is_admin()                      to authenticated;
grant execute on function is_owner()                      to authenticated;
grant execute on function admin_suggest_car(uuid, text)   to authenticated;

-- The website (anyone).
revoke execute on function public_config()                from public;
revoke execute on function public_availability(int, double precision, double precision) from public;
revoke execute on function public_book(text, text, text, int, double precision, double precision,
  text, text, text, text, text, text, boolean, text)      from public;
revoke execute on function public_message(text, text, text, text, text, int) from public;
grant execute on function public_config()                 to anon, authenticated;
grant execute on function public_availability(int, double precision, double precision) to anon, authenticated;
grant execute on function public_book(text, text, text, int, double precision, double precision,
  text, text, text, text, text, text, boolean, text)      to anon, authenticated;
grant execute on function public_message(text, text, text, text, text, int) to anon, authenticated;


-- ---------- Realtime -------------------------------------------------

-- Live updates in the admin dashboard when bookings change.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bookings') then
    alter publication supabase_realtime add table public.bookings;
  end if;
end $$;


-- =====================================================================
-- Adding team members (not part of the schema, and switched off so running
-- this file never adds anyone). To use it: copy everything below into a new
-- SQL Editor tab, remove the "-- " at the start of each line, replace the
-- example rows with the real people (username, real name, and a password or
-- null to have one made up), then Run. The result shows what to send each
-- person. Someone who already has a login keeps their password; only their
-- name is updated.
-- =====================================================================
-- drop table if exists pg_temp.new_team;
-- create temp table new_team (username text, name text, password text, result text);
--
-- -- Replace these example rows with the real people before running.
-- insert into new_team (username, name, password) values
--   ('example1', 'Example Person One', null),
--   ('example2', 'Example Person Two', null);
--
-- -- ---------- nothing to change below this line ----------
--
-- do $$
-- declare
--   chars constant text := 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';  -- no 0/O, 1/l/I
--   p   record;
--   em  text;
--   pw  text;
--   uid uuid;
-- begin
--   if exists (select 1 from new_team where username like 'example%') then
--     raise exception 'Replace the example rows at the top with the real people first.';
--   end if;
--   for p in select * from new_team loop
--     em := lower(trim(p.username)) || '@santa.team';
--
--     if exists (select 1 from auth.users where lower(email) = em) then
--       update new_team set password = '(unchanged)', result = 'already had a login' where username = p.username;
--     else
--       pw  := coalesce(p.password, (select string_agg(substr(chars, 1 + floor(random() * length(chars))::int, 1), '')
--                                    from generate_series(1, 10)));
--       uid := gen_random_uuid();
--
--       insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
--                               raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
--                               confirmation_token, recovery_token, email_change, email_change_token_new)
--       values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
--               extensions.crypt(pw, extensions.gen_salt('bf')), now(),
--               '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
--
--       insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
--       values (gen_random_uuid(), uid, uid::text,
--               jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true),
--               'email', now(), now(), now());
--
--       update new_team set password = pw, result = 'added' where username = p.username;
--     end if;
--
--     insert into admins (email, name) values (em, trim(p.name))
--       on conflict (email) do update set name = excluded.name;
--   end loop;
-- end $$;
--
-- select username, password, name, result from new_team order by username;
--
