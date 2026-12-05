# Santa in December: final plan

Agreed 5 December 2026. Nothing is built yet.

## 1. What it is

A request-based booking tool for Santa visits on every December day except Christmas Eve.

- Covers **1 to 30 December**. The **24th** stays with the Christmas Eve system and always links to it.
- Families and organisers send a **request**. The team calls them, then confirms the time (and the car on busy days).
- Works the same for a day with **1 visit** or **10 visits and 3 cars**.
- Covers **homes and events** (companies, schools, churches, parties).
- **English only** for now, like Christmas Eve. Arabic later for both.
- Completely separate from Christmas Eve: its own sign-up page, its own admin page, its own database tables.

## 2. Rules

- **Dates:** 1 to 30 December, without the 24th.
- **Cutoff:** a day stops taking online requests **3 days before** it. Requests for 15 December close at the end of 12 December (Amman time). After that the day shows **"Call us"** with the contact phone. The database checks this, not only the page.
- **Daily limit:** each day has a maximum number of requests. **To call** and **Confirmed** both count, so a day can't be overfilled while calls are still being made. When the limit is reached the day shows **Full**.
- **Visit length:** families give a **preferred time** only. The team can add an optional **"until"** time to any visit (for example 7:30 to 9:00 PM for a company). Homes can be left without one.
- **Money:** not in the tool for now; it depends on the event. The team writes what was agreed in the visit's team notes.
- **References:** **D1001, D1002, ...**, never mixed up with the Christmas Eve S-numbers.
- **Repeat requests:** the same phone can request **different days** (companies may book more than one), but not the **same day twice**.
- **Next year:** the year and dates come from Setup. Next December the team just opens it again. This year's visits stay as history and never mix with next year's.

## 3. Public pages

### 3a. Christmas page (existing, small change)

Two clear choices:

- **Christmas Eve, 24 December:** the current booking form.
- **Other December days, 1 to 30 December:** the new request page.

### 3b. December request page (new, `/santa/december`)

Its own name and look ("Santa in December") so nobody confuses it with Christmas Eve.

**Step 1: Choose a day.** A December calendar where each day shows one of:

- **Open**
- **Few left** (one place remaining)
- **Full**
- **Call us** (inside the 3-day cutoff)
- **Closed** (a day the team isn't running, or a day that has passed)
- **Christmas Eve** (the 24th, links to the Christmas Eve form)

On phones it is a compact grid with large tap targets.

**Step 2: Choose a time.** Preferred times every 30 minutes within that day's hours, plus **"I'm flexible"**. A short line explains: "This is your preferred time. We'll call to confirm."

**Step 3: Your details.**

- Full name
- Mobile (Jordanian number, same check as Christmas Eve)
- Type of visit: **Home** or **Event**
- Area (same area list as Christmas Eve)
- Google Maps link
- Building, floor and directions
- Notes, with grey example text, for example:
  - "e.g. Company party, about 40 children, Santa for 1 hour"
  - "e.g. Two children, Maria (5) and George (3), gifts are with the doorman"

No other event questions: the team calls for the rest.

**Step 4: Request received.**

- "Your request number is **D1012**. Requested: Tuesday 16 December, around 7:30 PM. We'll call you to confirm."
- Contact phone shown.
- **Send another request** button.

**Closed states:**

- Before the team opens December requests: "Requests open soon."
- After 30 December: "Thank you, see you next year."

### 3c. Contact page

Shared with Christmas Eve. No change.

## 4. Team side (new admin page, `/santa/december-admin`)

- Same logins as Christmas Eve.
- A switch at the top of both admin pages: **Christmas Eve** / **December days**.
- Opens on the **Calendar**.
- Phone first, like the Christmas Eve admin.

### Tab 1: Calendar (home screen)

- Month grid, 1 to 30 December. Each day shows:
  - counts, for example **"3 confirmed · 1 to call"**
  - number of cars, when more than one
  - closed days greyed out
  - the 24th marked "Christmas Eve"
- Colour shows how full each day is, so busy days stand out.
- On phones: a **list of days** instead of a tiny grid, no sideways scrolling.
- Tap a day to open the Day view.

### Tab 2: To call (daily work list)

- Every new request from every day, oldest first.
- Each shows: date, preferred time, name, area, Home or Event, notes.
- Buttons:
  - **Call**
  - **WhatsApp**, with a ready-made message ("Hello, this is the Orthodox Scouts about your Santa visit on Tuesday 16 December...")
  - **Confirm** (set time, optional "until", and car)
  - **Move to another day**
  - **Cancel**
- Count badge on the tab.

### Tab 3: Day view (opening a day)

**Day settings strip at the top:**

- Open / Closed
- Hours (for the public time choices)
- Daily limit
- Cars today: **1 by default**. Each car has a name, driver and phone.

**Visits:**

- **1-car day:** one list in time order. No car choices shown at all.
- **Several cars:** one column per car, plus an **Unassigned** column for confirmed visits without a car. On phones the columns become car chips to tap between. Each visit shows its area to make grouping easy (Swefieh and Abdoun in Car 1, Khalda in Car 2).

**Each visit:**

- Status: **To call**, **Confirmed**, **Done**, **Cancelled**
- Time and optional "until"
- Car
- Team notes
- **Open in Google Maps** button
- **Mark done**
- History of changes
- A visit with no Maps link shows **"No location yet, call the family"**

**Warnings (they flag, they never block):**

- Two visits in the same car that overlap (using "until" when set, otherwise the exact same time).
- Confirmed visits with no car on a day with several cars.
- The day is over its limit.

**Add visit:** for phone bookings, including inside the 3-day cutoff. In the admin the Maps link is **optional**.

### Tab 4: Tomorrow

- Tomorrow's confirmed visits.
- One-tap **WhatsApp reminder** for each family: "Santa visits you tomorrow at 7:30 PM." Sent by the team, nothing automatic.
- Shows which reminders have already been sent.

### Tab 5: Sheets (per day)

- Pick a day and a car: stops in time order with time, name, phone, area, directions link and notes.
- **WhatsApp message for the driver**, print one car or all cars for the day.
- **No map** for December (families give a Maps link, not a pin, and short links can't be placed on a map).

### Search (on every tab)

- By **name, phone or D-number**, across all days.
- For "I booked, which day was it?" calls.

### Tab 6: Excel export

- All of the month's visits in one spreadsheet, for records and for the money side later.

### Tab 7: Setup

- Default hours for the public time choices (for example 4:00 to 10:00 PM)
- Default daily limit
- Days not running (tap to close)
- **Requests open:** master on/off switch for the public page
- Contact phone shown to families
- Year / season (for next December)
- Areas come from the Christmas Eve area list: one place to edit them.

### Tab 8: Activity log (owners only)

- Same as Christmas Eve: who changed what, and when.
- Entries labelled **"December visit"**.

### Demo mode (owners only)

- **Demo mode** button, only owners see it, like Christmas Eve.
- Fills a sample December in the browser only:
  - quiet days with one home visit
  - a busy 23rd with 3 cars and about 10 visits
  - a 2-hour company event
  - requests waiting in To call
  - a few visits with no Maps link
  - past days marked Done
- Everything works (confirm, move, cancel, cars, WhatsApp, reminders, sheets, search, export). Real data is never touched.
- "Demo preview" tag on screen; **Exit demo** returns to real data.

## 5. Life of a request

1. **To call:** the family sends a request.
2. The team calls, then:
   - **Confirmed:** time set, and a car on busy days.
   - **Moved:** to another agreed day (stays confirmed or goes back to To call).
   - **Cancelled:** frees the place on that day.
3. **Tomorrow:** reminder sent by WhatsApp.
4. **Done:** the visit happened.

Past days become read-only history.

## 6. Behind the scenes

- Same **Santa Supabase project** and logins, with **new tables of its own**:
  - December days: date, open, hours, limit
  - Cars per day: day, name, driver, phone
  - Visit requests: reference, day, preferred time, confirmed time, until time, car, status, name, phone, area, Maps link, address, Home or Event, notes, team notes, reminder sent
  - Request history
  - December settings: year, default hours, default limit, requests open, contact phone
- Its own SQL file. **Add-only**: it never changes, moves or deletes anything in the Christmas Eve tables.
- Its own database functions and triggers; the Christmas Eve ones are not edited.
- Families can only send requests and see which days are open (same protection as Christmas Eve).
- Abuse limits: cutoff checked in the database, a cap on requests in a short time, no repeat request for the same day from the same phone.
- All times in Amman time.

## 7. Effect on what already exists

- **Christmas Eve booking, admin and database:** unchanged.
- **Christmas page:** one added choice, "Other December days".
- **Christmas Eve admin:** one added link at the top to switch to December days.
- **Areas:** read by the December tool, edited only in Christmas Eve Setup (changes apply to both).
- **Activity log:** December entries appear there, labelled "December visit".

## 8. Deliberately left out (to keep it simple)

- Money and donations (team notes only for now)
- Automatic emails or texts (WhatsApp by the team)
- Waitlists (a Full day says "Full, call us")
- Fixed visit lengths and automatic car picking (the team decides, the tool warns)
- Route map
- Arabic (later, together with Christmas Eve)

## 9. Build order

1. Database tables and public functions
2. Public request page
3. Admin: Calendar, To call, Day view, Search
4. Admin: Tomorrow, Sheets, Excel, Setup, Activity log
5. Demo mode
6. Christmas page link and the admin switch between the two systems
7. Testing on phones, then one real test request (deleted afterwards)
8. **Existing bookings added last** (1 to 4 December as Done, the rest as Confirmed or To call). For each: date, time (and until, if known), name, phone, area, notes, car on busy days. Maps link optional.

## 10. Note on timing

Today is 5 December. With the 3-day cutoff, the public page can take requests from **9 December** onwards. Earlier days are by phone only and are entered with **Add visit**.
