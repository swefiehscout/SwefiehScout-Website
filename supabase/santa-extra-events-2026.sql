-- =====================================================================
-- Santa 2026: three events that were done but never entered in the December tool.
--
-- Run once in the "Santa Booking" Supabase project › SQL Editor.
-- Safe to run again: an event already there (same day and name) is skipped,
-- and its expense is only added when the event itself is added.
--
--   Kan Zaman               11 Dec   600 JD received, 200 JD expenses
--   Boulevard                1 Dec   210 JD received (really 26 Nov, before the tool's season)
--   Thunder Supply Company   1 Dec    60 JD received
--
-- Each one goes in as an Event, Visited, paid in cash (change the method on the
-- Donations page if it was CliQ or a bank transfer), on that day's first car,
-- with the team phone as the contact number.
-- =====================================================================

do $$
declare
  e      record;
  v_car  int;
  v_new  int;
begin
  for e in select * from (values
      ('2026-12-11'::date, '17:00'::time, 'Kan Zaman',              600::numeric, 200::numeric, ''),
      ('2026-12-01'::date, '17:00'::time, 'Boulevard',              210::numeric,   0::numeric, 'The event was on 26 November; entered on 1 December because the tool starts on the 1st.'),
      ('2026-12-01'::date, '18:00'::time, 'Thunder Supply Company',  60::numeric,   0::numeric, '')
    ) as t(day, at, name, amount, expense, note)
  loop
    -- That day's first car (its own settings), else Car 1.
    v_car := coalesce(
      (select dc.car_id from dec_day_cars dc join dec_cars c on c.id = dc.car_id
        where dc.day = e.day order by c.sort, c.id limit 1),
      (select id from dec_cars order by sort, id limit 1));

    insert into dec_visits (day, preferred_time, visit_time, car_id, status, kind, name, phone,
                            team_notes, pay_method, amount)
    select e.day, e.at, e.at, v_car, 'done', 'event', e.name,
           coalesce(nullif((select contact_phone from dec_settings where id = 1), ''), '-'),
           e.note, 'cash', e.amount
    where not exists (select 1 from dec_visits where day = e.day and lower(name) = lower(e.name));
    get diagnostics v_new = row_count;

    -- The expense joins that car's total for the day (one total per day and car).
    if v_new > 0 and e.expense > 0 then
      insert into dec_expenses (day, car_id, amount) values (e.day, v_car, e.expense)
      on conflict (day, car_id) do update set amount = dec_expenses.amount + excluded.amount, updated_at = now();
    end if;

    raise notice '%: %', e.name, case when v_new > 0 then 'added' else 'already there, skipped' end;
  end loop;
end $$;

-- Check: the three events and the expenses on their days.
select day, ref, name, kind, status, pay_method, amount from dec_visits
 where name in ('Kan Zaman', 'Boulevard', 'Thunder Supply Company') order by day, visit_time;
select day, car_id, amount as expenses from dec_expenses where day in ('2026-12-01', '2026-12-11') order by day;
