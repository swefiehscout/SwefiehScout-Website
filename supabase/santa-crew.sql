-- =====================================================================
-- Santa: each car's details and crew (Christmas Eve and December), for the printed car package.
--
-- Runs in the "Santa Booking" Supabase project AFTER santa-schema.sql and
-- santa-december-schema.sql. Add-only: two new tables and their own log functions; it never
-- changes an existing table, function or row. Safe to run again at any time.
--
--   eve_car_crew  per Christmas Eve car: the vehicle, the driver's role, and up to 4 more people with roles
--   dec_car_crew  the same per December day and car
-- The driver's name stays where it is (the car, or the day's car); with the driver a car has at most 5 people.
-- people is a list like [{"name": "George", "role": "Santa"}, {"name": "Maya", "role": "Elf"}]
-- =====================================================================


-- ---------- Tables ---------------------------------------------------

create table if not exists eve_car_crew (
  car_id     int primary key references cars(id) on delete cascade,
  vehicle    text  not null default '',
  driver_role text not null default '',
  people     jsonb not null default '[]' check (jsonb_typeof(people) = 'array' and jsonb_array_length(people) <= 4),
  updated_at timestamptz not null default now()
);

create table if not exists dec_car_crew (
  day        date not null,
  car_id     int  not null references dec_cars(id) on delete cascade,
  vehicle    text  not null default '',
  driver_role text not null default '',
  people     jsonb not null default '[]' check (jsonb_typeof(people) = 'array' and jsonb_array_length(people) <= 4),
  updated_at timestamptz not null default now(),
  primary key (day, car_id)
);


-- ---------- Activity log ---------------------------------------------

create or replace function eve_crew_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and new.vehicle is not distinct from old.vehicle and new.driver_role is not distinct from old.driver_role and new.people is not distinct from old.people then return new; end if;
  insert into activity_log (actor, action, entity, entity_id, label, changes)
  values (current_actor(),
          case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
          'car crew', rec ->> 'car_id',
          (select name from cars where id = (rec ->> 'car_id')::int),
          jsonb_build_object('vehicle', rec -> 'vehicle', 'driver_role', rec -> 'driver_role', 'people', rec -> 'people'));
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function dec_crew_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and new.vehicle is not distinct from old.vehicle and new.driver_role is not distinct from old.driver_role and new.people is not distinct from old.people then return new; end if;
  insert into dec_activity_log (actor, action, entity, entity_id, label, changes)
  values (current_actor(),
          case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
          'december car crew', rec ->> 'day',
          concat((select name from dec_cars where id = (rec ->> 'car_id')::int), ' on ', to_char((rec ->> 'day')::date, 'FMDD Mon')),
          jsonb_build_object('vehicle', rec -> 'vehicle', 'driver_role', rec -> 'driver_role', 'people', rec -> 'people'));
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists eve_car_crew_log on eve_car_crew;
create trigger eve_car_crew_log after insert or update or delete on eve_car_crew
  for each row execute function eve_crew_log();
drop trigger if exists dec_car_crew_log on dec_car_crew;
create trigger dec_car_crew_log after insert or update or delete on dec_car_crew
  for each row execute function dec_crew_log();


-- ---------- Row level security ---------------------------------------
-- The team only.

alter table eve_car_crew enable row level security;
alter table dec_car_crew enable row level security;
drop policy if exists admin_all on eve_car_crew;
drop policy if exists admin_all on dec_car_crew;
create policy admin_all on eve_car_crew for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_car_crew for all to authenticated using (is_admin()) with check (is_admin());

revoke execute on function eve_crew_log() from public, anon, authenticated;
revoke execute on function dec_crew_log() from public, anon, authenticated;
