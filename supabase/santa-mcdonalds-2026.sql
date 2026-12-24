-- =====================================================================
-- Santa 2026: the McDonald's Santa Tour (8 branches), 24 and 25 December.
--
-- Run once in the "Santa Booking" Supabase project › SQL Editor.
-- Safe to run again: anything already there (same name) is skipped.
--
-- 24 December goes in the CHRISTMAS EVE tool, on its own car "McDonald's"
-- (6:00 to 9:00 PM), so no family loses a place. Its empty slots in between
-- (7:00 and 8:00 PM) are blocked. Christmas Eve works in 30 minute slots, so
-- Gosheh (6:45 to 7:00 PM) sits in the 6:30 PM slot; its exact time is in the note.
--
--   Swefieh   6:00 to 6:30 PM    Gosheh   6:45 to 7:00 PM
--   Fuhais    7:30 to 8:15 PM    Khalda   8:30 to 9:00 PM
--
-- 25 December goes in the DECEMBER tool as Events (with their end time), on
-- that day's first car, and the 25th is made sure to be open.
--
--   Madaba    6:00 to 6:30 PM    Abdoun   6:45 to 7:00 PM
--   QR St.    7:30 to 8:15 PM    Madina   8:30 to 9:00 PM
--
-- All Confirmed, no amount yet: record the money on each tool's Donations page.
-- The contact number is the team phone. Addresses are from public listings:
-- the drivers should check them on the Maps link.
-- =====================================================================

do $$
declare
  e       record;
  v_car   int;
  v_area  int;
  v_phone text;
  v_new   int;
begin
  -- ---------- 24 December: Christmas Eve tool ----------
  v_phone := coalesce(nullif((select contact_phone from settings where id = 1), ''), '-');

  select id into v_car from cars where name = 'McDonald''s';
  if v_car is null then
    insert into cars (name, active, sort, start_time, end_time)
    values ('McDonald''s', true, coalesce((select max(sort) from cars), 0) + 1, '18:00', '21:00')
    returning id into v_car;
    raise notice 'Christmas Eve: added the car McDonald''s';
  end if;
  insert into slot_overrides (car_id, slot_time, blocked) values (v_car, '19:00', true), (v_car, '20:00', true)
  on conflict (car_id, slot_time) do nothing;

  for e in select * from (values
      ('18:00'::time, 'McDonald''s Swefieh', 'Swefieh',    'McDonald''s, Sweifieh', 'Santa Tour, 6:00 to 6:30 PM'),
      ('18:30'::time, 'McDonald''s Gosheh',  '7th Circle', 'McDonald''s, Abdullah Ghosheh St, Jaber Complex, 7th Circle', 'Santa Tour, 6:45 to 7:00 PM (in the 6:30 PM slot)'),
      ('19:30'::time, 'McDonald''s Fuhais',  'Fuhais',     'McDonald''s, Princess Tasneem St, Al Fuhais', 'Santa Tour, 7:30 to 8:15 PM'),
      ('20:30'::time, 'McDonald''s Khalda',  'Khalda',     'McDonald''s, Wasfi Al Tal St (Gardens St), Khalda', 'Santa Tour, 8:30 to 9:00 PM')
    ) as t(at, name, area, address, note)
  loop
    v_area := coalesce((select id from areas where lower(name_en) = lower(e.area) limit 1),
                       (select id from areas where name_en = 'Other' limit 1));
    insert into bookings (name, phone, area_id, maps_link, address_details, admin_notes, preferred_time, slot_time, car_id, status)
    select e.name, v_phone, v_area,
           'https://www.google.com/maps/search/?api=1&query=' || replace(e.address, ' ', '+'),
           e.address, e.note, e.at, e.at, v_car, 'confirmed'
    where not exists (select 1 from bookings where lower(name) = lower(e.name));
    get diagnostics v_new = row_count;
    raise notice '24 Dec, %: %', e.name, case when v_new > 0 then 'added' else 'already there, skipped' end;
  end loop;

  -- ---------- 25 December: December tool ----------
  v_phone := coalesce(nullif((select contact_phone from dec_settings where id = 1), ''), '-');
  -- The 25th stays open (a closed day hides its visits from booking).
  update dec_days set open = true where day = '2026-12-25' and open = false;
  v_car := coalesce(
    (select dc.car_id from dec_day_cars dc join dec_cars c on c.id = dc.car_id
      where dc.day = '2026-12-25' order by c.sort, c.id limit 1),
    (select id from dec_cars order by sort, id limit 1));

  for e in select * from (values
      ('18:00'::time, '18:30'::time, 'McDonald''s Madaba', 'Madaba',        'McDonald''s, Madaba City Mall, Madaba'),
      ('18:45'::time, '19:00'::time, 'McDonald''s Abdoun', 'Abdoun',        'McDonald''s, Abdoun Corridor St, Abdoun'),
      ('19:30'::time, '20:15'::time, 'McDonald''s QR St.', 'University St', 'McDonald''s, Queen Rania St, near the University of Jordan'),
      ('20:30'::time, '21:00'::time, 'McDonald''s Madina', 'Al Madina St',  'McDonald''s, Al Madina Al Munawwara St, next to the Holiday Inn')
    ) as t(at, till, name, area, address)
  loop
    v_area := coalesce((select id from dec_areas where lower(name_en) = lower(e.area) limit 1),
                       (select id from dec_areas where name_en = 'Other' limit 1));
    insert into dec_visits (day, preferred_time, visit_time, until_time, car_id, status, kind, name, phone, area_id,
                            maps_link, address_details, team_notes)
    select '2026-12-25', e.at, e.at, e.till, v_car, 'confirmed', 'event', e.name, v_phone, v_area,
           'https://www.google.com/maps/search/?api=1&query=' || replace(e.address, ' ', '+'),
           e.address, 'McDonald''s Santa Tour'
    where not exists (select 1 from dec_visits where day = '2026-12-25' and lower(name) = lower(e.name));
    get diagnostics v_new = row_count;
    raise notice '25 Dec, %: %', e.name, case when v_new > 0 then 'added' else 'already there, skipped' end;
  end loop;
end $$;

-- Check: all eight, with their day, time, car and area.
select '24 Dec' as day, b.slot_time as time, b.name, c.name as car, a.name_en as area, b.status
  from bookings b left join cars c on c.id = b.car_id left join areas a on a.id = b.area_id
 where b.name like 'McDonald''s %'
union all
select '25 Dec', v.visit_time, v.name, c.name, a.name_en, v.status
  from dec_visits v left join dec_cars c on c.id = v.car_id left join dec_areas a on a.id = v.area_id
 where v.day = '2026-12-25' and v.name like 'McDonald''s %'
order by 1, 2;
