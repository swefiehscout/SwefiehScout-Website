# Santa in December

How the December booking tool works (December 2026). It mirrors the Christmas Eve admin and never changes Christmas Eve's tables or logic.

## Pages

| Page | What it is |
|---|---|
| `/christmas` | Two choices: Christmas Eve (24th) or other December days |
| `/christmas/december` | The booking form for families and events |
| `/christmas/december-admin` | The team's admin (same sign-in as Christmas Eve) |
| `/christmas/christmas-eve`, `/christmas/admin` | Christmas Eve, moved under /christmas (old /santa links redirect) |

Code: `public/santa/december.js` (form), `december-admin.js` and `.css` (admin), `december-timing.js` (times, shared by admin and demo), `december-demo.js` (demo mode).
Database: `supabase/santa-december-schema.sql`, in the same Santa Supabase project, after `santa-schema.sql`. Safe to run again; it adds only `dec_*` tables and functions.

## Rules

- **Dates:** 1 to 31 December. The 24th always links to Christmas Eve. Days can be switched off in Setup (this year the 25th and 31st).
- **Requests:** families pick a day, a free time, home or event, area, details and how they will pay (cash, CliQ or transfer). Every request starts as **To call**; the team calls and confirms. No waitlist: taken times can't be chosen.
- **Cutoff:** online booking closes a set number of days before (Setup, default 3). Inside that the day says to phone.
- **References:** D1001, D1002, ... (Christmas Eve uses S-numbers).

## Times and cars

- Times work like Christmas Eve: fixed slots (Setup, default 30 minutes), a number of places per car in each slot (default 1).
- **Usual cars** (Setup) run every day, each with its own driver, phone and hours. A car with no hours of its own follows the season's hours.
- **This day's settings** (button on each day): change that day's hours, a car's driver or hours, or add and remove cars. Only differences from Setup are saved; **Back to usual** clears them.
- With one car, a time is free if that car has a place. With two or more, it's free if any car has one; the admin picks the car with the most room.
- A visit holds its slot; an event with an "until" time holds every slot until then; a time between slots (6:15) holds both.
- Single times can be blocked or given more places from the day's schedule.

## Areas

December has its own area list (started as a copy of Christmas Eve's). Areas are only the form's dropdown and the driver's information. They never decide the car. Always A to Z, with Other last.

## Payments

To mark a booking **Visited** or **Cancelled**, the team records how they paid (cash, CliQ, transfer or didn't pay) and the amount. The Excel export (it asks first) has a Payments sheet.

## Admin

- **Calendar:** one cell per day: the date, a badge (Full, places left, phone only, not running), and a green tag with how many are booked. Weekends (Fri and Sat) soft blue, past days grey, Christmas Day green and gold.
- **Day:** the schedule by car, drag to move, tap for details, quick add.
- **Bookings, search, driver sheets, Excel, activity log**, like Christmas Eve.
- **Demo mode:** automatic on localhost with sample data. `?live=1` switches to the real database (it stays live), `?demo=1` goes back.

## 2026 data

The 14 confirmed bookings taken before the website are in the schema file's last section (added once, marked "Imported from the December sheet" in team notes).

## Later

- 2027: extend to November, December and January.
- Arabic and English, including Arabic area names.
