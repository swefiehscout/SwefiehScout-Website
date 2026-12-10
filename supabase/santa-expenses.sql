-- =====================================================================
-- Santa: expenses (Christmas Eve and December), for net income on the Donations pages.
--
-- Runs in the "Santa Booking" Supabase project AFTER santa-schema.sql and
-- santa-december-schema.sql. Add-only: it creates two new tables and their own
-- log functions, and never changes an existing table, function or row.
-- Safe to run again at any time.
--
--   eve_expenses  one total per Christmas Eve car
--   dec_expenses  one total per December day and car
-- =====================================================================


-- ---------- Tables ---------------------------------------------------

create table if not exists eve_expenses (
  car_id     int primary key references cars(id) on delete cascade,
  amount     numeric not null check (amount >= 0),     -- JD
  updated_at timestamptz not null default now()
);

create table if not exists dec_expenses (
  day        date not null,
  car_id     int  not null references dec_cars(id) on delete cascade,
  amount     numeric not null check (amount >= 0),     -- JD
  updated_at timestamptz not null default now(),
  primary key (day, car_id)
);


-- ---------- Activity log ---------------------------------------------
-- Each side writes to its own log, the same way as everything else.

create or replace function eve_expense_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and new.amount is not distinct from old.amount then return new; end if;
  insert into activity_log (actor, action, entity, entity_id, label, changes)
  values (current_actor(),
          case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
          'expense', rec ->> 'car_id',
          (select name from cars where id = (rec ->> 'car_id')::int),
          case when tg_op = 'UPDATE' then jsonb_build_object('amount', jsonb_build_array(old.amount, new.amount))
               else jsonb_build_object('amount', rec -> 'amount') end);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function dec_expense_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and new.amount is not distinct from old.amount then return new; end if;
  insert into dec_activity_log (actor, action, entity, entity_id, label, changes)
  values (current_actor(),
          case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
          'december expense', rec ->> 'day',
          concat((select name from dec_cars where id = (rec ->> 'car_id')::int), ' on ', to_char((rec ->> 'day')::date, 'FMDD Mon')),
          case when tg_op = 'UPDATE' then jsonb_build_object('amount', jsonb_build_array(old.amount, new.amount))
               else jsonb_build_object('amount', rec -> 'amount') end);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists eve_expenses_log on eve_expenses;
create trigger eve_expenses_log after insert or update or delete on eve_expenses
  for each row execute function eve_expense_log();
drop trigger if exists dec_expenses_log on dec_expenses;
create trigger dec_expenses_log after insert or update or delete on dec_expenses
  for each row execute function dec_expense_log();


-- ---------- Row level security ---------------------------------------
-- The team only (the public never sees expenses).

alter table eve_expenses enable row level security;
alter table dec_expenses enable row level security;
drop policy if exists admin_all on eve_expenses;
drop policy if exists admin_all on dec_expenses;
create policy admin_all on eve_expenses for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_all on dec_expenses for all to authenticated using (is_admin()) with check (is_admin());

revoke execute on function eve_expense_log() from public, anon, authenticated;
revoke execute on function dec_expense_log() from public, anon, authenticated;
