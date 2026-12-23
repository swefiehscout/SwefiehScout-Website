-- =====================================================================
-- Santa: the Christmas letter (Christmas Eve only), sent on WhatsApp the day before.
--
-- Runs in the "Santa Booking" Supabase project AFTER santa-schema.sql. Add-only: one new table and
-- its own log function; it never changes an existing table, function or row. Safe to run again.
--
--   eve_letters  one row per booking that was sent the letter: how many times and when.
-- Who sent it goes to the activity log (owners see it there); the team only sees "Sent".
-- Undo deletes the row.
-- =====================================================================

create table if not exists eve_letters (
  booking_id uuid primary key references bookings(id) on delete cascade,
  sends      int  not null default 1 check (sends >= 1),
  sent_at    timestamptz not null default now()
);

create or replace function eve_letter_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into activity_log (actor, action, entity, entity_id, label, changes)
  values (current_actor(),
          case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
          'christmas letter', rec ->> 'booking_id',
          (select concat(ref, ' · ', name) from bookings where id = (rec ->> 'booking_id')::uuid),
          jsonb_build_object('sends', rec -> 'sends'));
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists eve_letters_log on eve_letters;
create trigger eve_letters_log after insert or update or delete on eve_letters
  for each row execute function eve_letter_log();

-- The team only.
alter table eve_letters enable row level security;
drop policy if exists admin_all on eve_letters;
create policy admin_all on eve_letters for all to authenticated using (is_admin()) with check (is_admin());

revoke execute on function eve_letter_log() from public, anon, authenticated;
