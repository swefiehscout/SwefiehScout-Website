-- Swefieh Scout, website database (Leaders Workspace, Admin console, /join).
--
-- The complete schema in one file. It replaces the 27 step-by-step files
-- that used to live in supabase/website/ and describes the final state.
--
-- Safe to run at any time, as many times as you like:
--   * On the live database it changes nothing and keeps every row.
--   * On a brand-new Supabase project it creates everything.
-- Everything uses "if not exists", "create or replace" or a guard, and the
-- whole file runs as one transaction (all or nothing).
--
-- After the first run on a NEW project: sign up through the site with your
-- own email, then run this once to become the first admin:
--   update profiles set role = 'admin' where id =
--     (select id from auth.users where email = 'YOUR_EMAIL_HERE');

begin;

-- ============================================================
-- 1. Extensions
-- None needed: gen_random_uuid() is built into Postgres 13+.
-- ============================================================

-- ============================================================
-- 2. Sequences for member codes
-- member_code_seq: scouts, "TGOS&G-0001". leader_code_seq: leaders,
-- "TGOS&G-L-0001". Numbers only ever climb; a deleted number is not reused.
-- ============================================================
create sequence if not exists member_code_seq;
create sequence if not exists leader_code_seq;

-- ============================================================
-- 3. Tables
-- Each table is created with all its final columns. The "add column if
-- not exists" lines after it only matter for an older database that is
-- missing a column added later; on the live and on a new database they
-- do nothing.
-- ============================================================

-- ---------- Accounts ----------

-- profiles: one row per leader/admin, created automatically at signup
-- (handle_new_user) as 'pending' until an admin approves them.
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null default 'pending' check (role in ('pending', 'leader', 'admin')),
  groups text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Leaders Roster fields (admin-edited).
  phone text,
  email text,                      -- copied from auth.users at signup
  national_id text,
  birth_date date,
  emergency_contact_relation text,
  emergency_contact_phone text,
  has_allergies boolean not null default false,
  allergy_detail text,
  notes text,
  active boolean not null default true,   -- archive flag, not access
  member_code text,                -- "TGOS&G-L-0001", set on approval
  member_since date                -- when they really joined
);
alter table profiles add column if not exists phone text;
alter table profiles add column if not exists email text;
alter table profiles add column if not exists national_id text;
alter table profiles add column if not exists birth_date date;
alter table profiles add column if not exists emergency_contact_relation text;
alter table profiles add column if not exists emergency_contact_phone text;
alter table profiles add column if not exists has_allergies boolean not null default false;
alter table profiles add column if not exists allergy_detail text;
alter table profiles add column if not exists notes text;
alter table profiles add column if not exists active boolean not null default true;
alter table profiles add column if not exists member_code text;
alter table profiles add column if not exists member_since date;

-- device_sessions: the app's own list of devices a leader is signed in
-- on, so one can be signed out from the Account menu.
create table if not exists device_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_label text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

-- ---------- Rosters, attendance, fees ----------

-- members: each group's roster of scouts (and Music's band members).
create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  full_name text not null,
  birth_date date,
  guardian1_relation text check (guardian1_relation in ('Mother', 'Father', 'Other')),
  guardian1_phone text,
  guardian2_relation text check (guardian2_relation in ('Mother', 'Father', 'Other')),
  guardian2_phone text,
  has_allergies boolean not null default false,
  allergy_detail text,
  notes text,
  active boolean not null default true,
  -- 'inactive' when auto-archived after 3 months without attendance;
  -- null for a manual archive. Cleared on restore.
  archived_reason text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  phone text,                      -- the member's own phone
  -- "Copied from" link when a troop scout is added to Music's roster.
  source_member_id uuid references members(id) on delete set null,
  email text,
  national_id text,                -- the member's or a parent's ID
  member_code text                 -- "TGOS&G-0001", set on insert
);
alter table members add column if not exists phone text;
alter table members add column if not exists source_member_id uuid references members(id) on delete set null;
alter table members add column if not exists email text;
alter table members add column if not exists national_id text;
alter table members add column if not exists member_code text;

-- attendance: one row per member per meeting date.
create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  date date not null,
  member_id uuid not null references members(id) on delete cascade,
  present boolean not null default false,
  note text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (group_key, date, member_id)
);

-- leader_attendance: the Leaders group's attendance of leaders (accounts,
-- not scouts) at a Leaders Meeting or at a troop's meeting.
create table if not exists leader_attendance (
  id uuid primary key default gen_random_uuid(),
  group_key text not null default 'Leaders',
  meeting_type text not null,
  date date not null,
  leader_id uuid not null references profiles(id) on delete cascade,
  present boolean not null default false,
  note text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (group_key, meeting_type, date, leader_id)
);

-- group_settings: per-group settings, the monthly fee per period
-- ({"2026-09": 10}) and every editable category list.
create table if not exists group_settings (
  group_key text primary key,
  monthly_fee_defaults jsonb not null default '{}',
  expense_categories text[] not null default '{}',
  income_categories text[] not null default '{}',
  -- Curriculum's activity bank: [{id, en, ar}, ...].
  activity_bank jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  inventory_categories text[] not null default '{}',
  event_type_categories text[] not null default '{}',
  event_cost_categories text[] not null default '{}',
  event_location_categories text[] not null default '{}',
  sponsor_type_categories text[] not null default '{}',
  pr_contact_categories text[] not null default '{}',
  pr_library_categories text[] not null default '{}',
  content_platform_categories text[] not null default '{}',
  content_type_categories text[] not null default '{}'
);
alter table group_settings add column if not exists inventory_categories text[] not null default '{}';
alter table group_settings add column if not exists event_type_categories text[] not null default '{}';
alter table group_settings add column if not exists event_cost_categories text[] not null default '{}';
alter table group_settings add column if not exists event_location_categories text[] not null default '{}';
alter table group_settings add column if not exists sponsor_type_categories text[] not null default '{}';
alter table group_settings add column if not exists pr_contact_categories text[] not null default '{}';
alter table group_settings add column if not exists pr_library_categories text[] not null default '{}';
alter table group_settings add column if not exists content_platform_categories text[] not null default '{}';
alter table group_settings add column if not exists content_type_categories text[] not null default '{}';

-- fee_payments: one row per member per month ('YYYY-MM').
create table if not exists fee_payments (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  member_id uuid not null references members(id) on delete cascade,
  period text not null,
  amount numeric(10, 2),
  paid boolean not null default false,
  paid_on date,
  note text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (group_key, member_id, period)
);

-- join_requests: the public /join form (through submit_join_request).
-- Approving copies the row into members and marks it approved.
create table if not exists join_requests (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  full_name text not null,
  birth_date date,
  guardian1_relation text check (guardian1_relation in ('Mother', 'Father', 'Other')),
  guardian1_phone text,
  guardian2_relation text check (guardian2_relation in ('Mother', 'Father', 'Other')),
  guardian2_phone text,
  has_allergies boolean not null default false,
  allergy_detail text,
  notes text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  phone text,
  email text,
  national_id text
);
alter table join_requests add column if not exists phone text;
alter table join_requests add column if not exists email text;
alter table join_requests add column if not exists national_id text;
-- Only the name is required now (guardian1_phone used to be not null).
alter table join_requests alter column guardian1_phone drop not null;

-- ---------- Music: events and inventory ----------

-- event_bookings: Music's wedding/event bookings. The money fields stay
-- null until the event is done.
create table if not exists event_bookings (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  event_type text not null,
  first_name text not null,
  last_name text not null,
  phone text not null,
  email text,
  event_date date not null,
  event_time time,
  location text,
  attendees jsonb not null default '[]',   -- [{member_id, took_car}, ...]
  notes text,
  amount_received numeric(10, 2),
  pay_rate_per_member numeric(10, 2),
  transport_rate_per_member numeric(10, 2),
  completed_by uuid references auth.users(id),
  completed_by_name text,
  completed_at timestamptz,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  payment_method text check (payment_method in ('Cliq', 'Cash', 'Check', 'Other'))
);
alter table event_bookings add column if not exists payment_method text check (payment_method in ('Cliq', 'Cash', 'Check', 'Other'));

-- event_costs: one-off extra costs logged against a booking.
create table if not exists event_costs (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  event_id uuid not null references event_bookings(id) on delete cascade,
  category text not null,
  description text,
  amount numeric(10, 2) not null,
  cost_date date not null,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now()
);

-- inventory_items: instruments and equipment.
create table if not exists inventory_items (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  name text not null,
  category text,
  quantity integer not null default 1,
  condition text not null default 'good' check (condition in ('excellent', 'good', 'fair', 'poor', 'needs_repair')),
  assigned_to uuid references members(id) on delete set null,
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- vendors: each group's own private vendor list.
create table if not exists vendors (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  name text not null,
  category text,
  phone text not null,
  email text,
  location text,
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- inventory_maintenance: repairs/maintenance logged against an item.
create table if not exists inventory_maintenance (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  item_id uuid not null references inventory_items(id) on delete cascade,
  performed_on date not null,
  performed_by text not null,
  description text not null,
  cost numeric(10, 2),
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  vendor_id uuid references vendors(id) on delete set null
);
alter table inventory_maintenance add column if not exists vendor_id uuid references vendors(id) on delete set null;

-- inventory_adjustments: dated quantity changes (lost, restocked, ...).
create table if not exists inventory_adjustments (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  item_id uuid not null references inventory_items(id) on delete cascade,
  adjusted_on date not null,
  previous_quantity integer not null,
  new_quantity integer not null,
  reason text not null,
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now()
);

-- ---------- Finance ----------

-- finance_entries: each group's income/expense ledger. The *_id links
-- point at whatever posted the entry automatically (a paid fee, an
-- event, an event cost, a maintenance cost); deleting that removes it.
create table if not exists finance_entries (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  entry_type text not null check (entry_type in ('income', 'expense')),
  category text,
  amount numeric(10, 2) not null,
  entry_date date not null,
  description text,
  fee_payment_id uuid references fee_payments(id) on delete cascade,
  receipt_path text,               -- file in the 'documents' bucket
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  created_by_name text,
  event_id uuid references event_bookings(id) on delete cascade,
  event_entry_kind text check (event_entry_kind in ('income', 'wages', 'transport')),
  event_cost_id uuid references event_costs(id) on delete cascade,
  maintenance_log_id uuid references inventory_maintenance(id) on delete cascade
);
alter table finance_entries add column if not exists created_by_name text;
alter table finance_entries add column if not exists event_id uuid references event_bookings(id) on delete cascade;
alter table finance_entries add column if not exists event_entry_kind text check (event_entry_kind in ('income', 'wages', 'transport'));
alter table finance_entries add column if not exists event_cost_id uuid references event_costs(id) on delete cascade;
alter table finance_entries add column if not exists maintenance_log_id uuid references inventory_maintenance(id) on delete cascade;

-- org_finance_settings: one row (id 'org') with the bank opening balance.
create table if not exists org_finance_settings (
  id text primary key default 'org',
  opening_balance numeric(12, 2) not null default 0,
  opening_balance_date date not null default current_date,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  updated_by_name text,
  constraint org_finance_settings_singleton check (id = 'org')
);
alter table org_finance_settings add column if not exists updated_by_name text;

-- finance_reconciliations: Admin > Finance > Bank checks, what the bank
-- app showed next to what the system expected.
create table if not exists finance_reconciliations (
  id uuid primary key default gen_random_uuid(),
  as_of_date date not null,
  statement_balance numeric(12, 2) not null,
  system_balance numeric(12, 2) not null,
  difference numeric(12, 2) not null,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  created_by_name text
);
alter table finance_reconciliations add column if not exists created_by_name text;

-- cash_box_log: each group's cash box history (opening, count, to_bank,
-- from_bank). Never income or expenses. See src/lib/workspace/cash-box.ts.
create table if not exists cash_box_log (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  kind text not null check (kind in ('opening', 'count', 'to_bank', 'from_bank')),
  amount numeric(12, 2) not null check (amount >= 0),
  expected_balance numeric(12, 2),
  event_date date not null default current_date,
  note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  updated_by_name text
);
alter table cash_box_log add column if not exists updated_at timestamptz;
alter table cash_box_log add column if not exists updated_by_name text;

-- finance_audit_log: every add/edit/delete on the money tables, written
-- by triggers (log_finance_change). group_key is null for the org-level
-- bank tables. Read-only from the app.
create table if not exists finance_audit_log (
  id uuid primary key default gen_random_uuid(),
  table_name text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  row_id text,
  group_key text,
  old_data jsonb,
  new_data jsonb,
  changed_by uuid default auth.uid(),
  changed_by_name text,
  changed_at timestamptz not null default now()
);

-- ---------- Libraries and directories ----------

-- documents: each group's own file library (files in the 'documents'
-- bucket under "<group_key>/...").
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  category text not null default 'general',
  title text not null,
  file_path text not null,
  file_type text,
  size_bytes bigint,
  uploaded_by uuid references auth.users(id),
  uploaded_at timestamptz not null default now(),
  uploaded_by_name text
);
alter table documents add column if not exists uploaded_by_name text;

-- shared_documents + shared_document_groups: the Admin Shared Library,
-- one file shown to the groups it is ticked for (files under "shared/").
create table if not exists shared_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  file_path text not null,
  file_type text,
  size_bytes bigint,
  uploaded_by uuid references auth.users(id),
  uploaded_by_name text,
  uploaded_at timestamptz not null default now()
);

create table if not exists shared_document_groups (
  shared_document_id uuid not null references shared_documents(id) on delete cascade,
  group_key text not null,
  primary key (shared_document_id, group_key)
);

-- shared_vendors + shared_vendor_groups: same idea for vendors.
create table if not exists shared_vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  phone text not null,
  email text,
  location text,
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists shared_vendor_groups (
  shared_vendor_id uuid not null references shared_vendors(id) on delete cascade,
  group_key text not null,
  primary key (shared_vendor_id, group_key)
);

-- ---------- Curriculum and meetings ----------

-- curriculum_meetings: one row per troop meeting date.
create table if not exists curriculum_meetings (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  date date not null,
  theme text,
  notes text,
  activities jsonb not null default '[]'::jsonb,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  attachment_path text,            -- file in the 'documents' bucket
  materials_needed text,
  actual_notes text,               -- how the meeting actually went
  unique (group_key, date)
);
alter table curriculum_meetings add column if not exists attachment_path text;
alter table curriculum_meetings add column if not exists materials_needed text;
alter table curriculum_meetings add column if not exists actual_notes text;

-- meeting_notes: General's notes of what a meeting discussed/decided.
create table if not exists meeting_notes (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  meeting_date date not null,
  title text not null,
  notes text not null,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Social Media and Public Relations ----------

-- sponsors: Public Relations sponsor tracking (no money fields).
create table if not exists sponsors (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  name text not null,
  contact_person text,
  phone text not null,
  email text,
  type text,
  status text not null default 'prospective' check (status in ('active', 'past', 'prospective')),
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- pr_contacts: community and church contacts.
create table if not exists pr_contacts (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  name text not null,
  role text,
  organization text,
  phone text not null,
  email text,
  category text,
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- content_items: Social Media's Content Calendar.
create table if not exists content_items (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  title text not null,
  platform text,
  content_type text,
  status text not null default 'idea' check (status in ('idea', 'drafting', 'scheduled', 'posted')),
  scheduled_date date,
  scheduled_time time,
  caption text,
  attachment_path text,            -- file in the 'documents' bucket
  link_url text,                   -- the live post, once posted
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- credentials: Social Media's login vault (plain text, group-scoped).
create table if not exists credentials (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  service_name text not null,
  username text,
  password text,
  url text,
  notes text,
  created_by uuid references auth.users(id),
  created_by_name text,
  updated_by uuid references auth.users(id),
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Shared Calendar ----------

-- shared_calendar_events: the org-wide calendar (no group_key). One row
-- is a whole repeating series; occurrences are worked out in the app.
create table if not exists shared_calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  event_date date not null,
  event_time time,
  event_end_time time,
  notes text,
  recurrence_unit text check (recurrence_unit in ('day', 'week', 'month', 'year')),  -- null = no repeat
  recurrence_interval integer not null default 1,
  recurrence_days integer[],       -- weekdays 0=Sun..6=Sat, weekly only
  recurrence_end_type text not null default 'never' check (recurrence_end_type in ('never', 'on_date', 'after_count')),
  recurrence_end_date date,
  recurrence_end_count integer,
  recurrence_exceptions date[] not null default '{}',
  color text,                      -- a SC_EVENT_COLORS key, null = default
  created_by uuid references auth.users(id),
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table shared_calendar_events add column if not exists event_end_time time;
alter table shared_calendar_events add column if not exists recurrence_unit text check (recurrence_unit in ('day', 'week', 'month', 'year'));
alter table shared_calendar_events add column if not exists recurrence_interval integer not null default 1;
alter table shared_calendar_events add column if not exists recurrence_days integer[];
alter table shared_calendar_events add column if not exists recurrence_end_type text not null default 'never' check (recurrence_end_type in ('never', 'on_date', 'after_count'));
alter table shared_calendar_events add column if not exists recurrence_end_date date;
alter table shared_calendar_events add column if not exists recurrence_end_count integer;
alter table shared_calendar_events add column if not exists recurrence_exceptions date[] not null default '{}';
alter table shared_calendar_events add column if not exists color text;

-- shared_calendar_change_requests: a note asking the event's creator
-- (or an admin) to change or remove an entry.
create table if not exists shared_calendar_change_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references shared_calendar_events(id) on delete cascade,
  message text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  requested_by uuid references auth.users(id),
  requested_by_name text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by_name text
);

-- ---------- Leader assessment (admin only) ----------

-- leader_functions: the rubric (e.g. Curriculum Planning).
create table if not exists leader_functions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

-- leader_assessments: one dated 1-5 rating of a leader on one function.
-- function_name keeps the name if the function is later removed.
create table if not exists leader_assessments (
  id uuid primary key default gen_random_uuid(),
  leader_id uuid not null references profiles(id) on delete cascade,
  function_id uuid references leader_functions(id) on delete set null,
  function_name text not null,
  rating integer not null check (rating between 1 and 5),
  notes text,
  assessed_date date not null default current_date,
  assessed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 4. Indexes
-- ============================================================
create unique index if not exists members_member_code_key on members (member_code);
create unique index if not exists profiles_member_code_key on profiles (member_code);
create index if not exists device_sessions_user_id_idx on device_sessions (user_id);
create index if not exists leader_assessments_leader_idx on leader_assessments (leader_id);
create index if not exists leader_assessments_function_idx on leader_assessments (function_id);
create index if not exists cash_box_log_group_idx on cash_box_log (group_key, event_date);
create index if not exists finance_audit_log_group_idx on finance_audit_log (group_key, changed_at desc);

-- ============================================================
-- 5. Functions
-- All SECURITY DEFINER functions have a fixed search_path.
-- ============================================================

-- ---------- Access helpers (used by RLS policies) ----------
-- SECURITY DEFINER so they can read profiles without hitting its own RLS.

create or replace function is_admin()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- Admin, or a leader assigned to group g.
create or replace function has_group_access(g text)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid()
      and role in ('admin', 'leader')
      and (role = 'admin' or g = any(groups))
  );
$$;

-- Any approved account (leader or admin), whatever its groups.
create or replace function is_approved_leader()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from profiles where id = auth.uid() and role in ('admin', 'leader')
  );
$$;

-- Admin, or a leader who leads at least one group (not a Support Leader).
create or replace function can_edit_shared_calendar()
returns boolean language sql security definer stable set search_path = public as $$
  select is_admin() or exists (
    select 1 from profiles where id = auth.uid() and role = 'leader' and cardinality(groups) > 0
  );
$$;

-- ---------- Profiles ----------

-- A non-admin may only change their own name; role, groups and every
-- admin-managed field are locked.
create or replace function prevent_self_role_escalation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is null for the dashboard and for sign-up triggers; those are trusted.
  if auth.uid() is not null and not is_admin() then
    if (to_jsonb(new) - 'name' - 'member_code') is distinct from (to_jsonb(old) - 'name' - 'member_code')
       or (old.member_code is not null and new.member_code is distinct from old.member_code) then
      raise exception 'Only an admin can change these profile details';
    end if;
  end if;
  return new;
end;
$$;

-- Creates the pending profile for every new signup.
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, email, role, groups)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    new.email,
    'pending',
    '{}'
  );
  return new;
end;
$$;

-- Name/role/groups directory of approved leaders, without private fields.
create or replace function leader_directory()
returns table (id uuid, name text, role text, groups text[], active boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.role, p.groups, p.active
  from profiles p
  where is_approved_leader() and p.role in ('leader', 'admin')
  order by p.name;
$$;

-- ---------- Member codes ----------

create or replace function next_member_code()
returns text language plpgsql security definer set search_path = public as $$
begin
  return 'TGOS&G-' || lpad(nextval('member_code_seq')::text, 4, '0');
end;
$$;

create or replace function set_member_code()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.member_code is null then
    new.member_code := next_member_code();
  end if;
  return new;
end;
$$;

create or replace function next_leader_code()
returns text language plpgsql security definer set search_path = public as $$
begin
  return 'TGOS&G-L-' || lpad(nextval('leader_code_seq')::text, 4, '0');
end;
$$;

-- A leader gets a code once approved (role leader or admin).
create or replace function set_leader_code()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.member_code is null and new.role in ('leader', 'admin') then
    new.member_code := next_leader_code();
  end if;
  return new;
end;
$$;

-- ---------- Finance audit ----------

create or replace function log_finance_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  rec jsonb;
  who text;
begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  select name into who from profiles where id = auth.uid();
  insert into finance_audit_log (table_name, action, row_id, group_key, old_data, new_data, changed_by, changed_by_name)
  values (
    tg_table_name,
    lower(tg_op),
    rec->>'id',
    rec->>'group_key',
    case when tg_op = 'INSERT' then null else to_jsonb(old) end,
    case when tg_op = 'DELETE' then null else to_jsonb(new) end,
    auth.uid(),
    who
  );
  return null;
end;
$$;

-- ---------- Read-only org-wide views (gated by is_approved_leader) ----------

-- Music bookings for the Shared Calendar, non-sensitive columns only.
create or replace function shared_calendar_music_events()
returns table (id uuid, event_date date, event_time time, event_type text, client_name text)
language sql security definer stable set search_path = public as $$
  select b.id, b.event_date, b.event_time, b.event_type, (b.first_name || ' ' || b.last_name) as client_name
  from event_bookings b
  where is_approved_leader();
$$;

-- Each group's next curriculum meeting (date and theme only).
create or replace function org_next_meetings()
returns table (group_key text, date date, theme text)
language sql security definer stable set search_path = public as $$
  select distinct on (m.group_key) m.group_key, m.date, m.theme
  from curriculum_meetings m
  where is_approved_leader() and m.date >= current_date
  order by m.group_key, m.date asc;
$$;

-- ---------- Public /join form ----------
-- Drops obvious spam (trap field filled, sent within 3 seconds) while
-- still answering "ok", refuses over-long fields, and limits volume:
-- 30 requests per 10 minutes overall, 3 per day per phone number.
create or replace function submit_join_request(
  p_group_key text, p_full_name text, p_phone text, p_birth_date date,
  p_guardian1_relation text, p_guardian1_phone text,
  p_guardian2_relation text, p_guardian2_phone text,
  p_has_allergies boolean, p_allergy_detail text,
  p_email text, p_national_id text, p_notes text,
  p_website text default null, p_elapsed_ms int default null)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_name   text := trim(coalesce(p_full_name, ''));
  v_digits text := right(regexp_replace(coalesce(nullif(trim(p_guardian1_phone), ''), p_phone, ''), '[^0-9]', '', 'g'), 9);
begin
  if p_group_key not in ('Baraem', 'Ashbal-Zahrat', 'Mubtadi', 'Mutaqaddim', 'Jawalah') then
    return jsonb_build_object('ok', false, 'reason', 'group');
  end if;
  if length(v_name) < 2 then
    return jsonb_build_object('ok', false, 'reason', 'name');
  end if;
  if length(v_name) > 120 or length(coalesce(p_phone, '')) > 40 or length(coalesce(p_guardian1_phone, '')) > 40
     or length(coalesce(p_guardian2_phone, '')) > 40 or length(coalesce(p_email, '')) > 200
     or length(coalesce(p_national_id, '')) > 40 or length(coalesce(p_allergy_detail, '')) > 500
     or length(coalesce(p_notes, '')) > 2000 then
    return jsonb_build_object('ok', false, 'reason', 'long');
  end if;

  -- Bots: the hidden trap field is filled in, or the form was sent within 3 seconds.
  -- Pretend it worked so they don't learn anything.
  if coalesce(p_website, '') <> '' or coalesce(p_elapsed_ms, 0) < 3000 then
    return jsonb_build_object('ok', true);
  end if;

  if (select count(*) from join_requests where created_at > now() - interval '10 minutes') >= 30 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  if length(v_digits) >= 7 and (select count(*) from join_requests
        where created_at > now() - interval '1 day'
          and (right(regexp_replace(coalesce(guardian1_phone, ''), '[^0-9]', '', 'g'), 9) = v_digits
               or right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) = v_digits)) >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;

  insert into join_requests (group_key, full_name, phone, birth_date, guardian1_relation, guardian1_phone,
                             guardian2_relation, guardian2_phone, has_allergies, allergy_detail,
                             email, national_id, notes)
  values (p_group_key, v_name, nullif(trim(p_phone), ''), p_birth_date, p_guardian1_relation,
          nullif(trim(p_guardian1_phone), ''), p_guardian2_relation, nullif(trim(p_guardian2_phone), ''),
          coalesce(p_has_allergies, false), nullif(trim(p_allergy_detail), ''),
          nullif(trim(p_email), ''), nullif(trim(p_national_id), ''), nullif(trim(p_notes), ''));
  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- 6. Triggers
-- ============================================================

-- New signup -> pending profile.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Profiles: lock admin-managed fields, give approved leaders a code.
drop trigger if exists trg_prevent_self_role_escalation on profiles;
create trigger trg_prevent_self_role_escalation
  before update on profiles
  for each row execute function prevent_self_role_escalation();

drop trigger if exists set_leader_code_insert on profiles;
create trigger set_leader_code_insert before insert on profiles
  for each row execute function set_leader_code();

drop trigger if exists set_leader_code_update on profiles;
create trigger set_leader_code_update before update on profiles
  for each row execute function set_leader_code();

-- Members: a code on insert.
drop trigger if exists set_member_code on members;
create trigger set_member_code before insert on members
  for each row execute function set_member_code();

-- Money tables -> finance_audit_log.
drop trigger if exists trg_audit_finance_entries on finance_entries;
create trigger trg_audit_finance_entries
  after insert or update or delete on finance_entries
  for each row execute function log_finance_change();

drop trigger if exists trg_audit_cash_box_log on cash_box_log;
create trigger trg_audit_cash_box_log
  after insert or update or delete on cash_box_log
  for each row execute function log_finance_change();

drop trigger if exists trg_audit_finance_reconciliations on finance_reconciliations;
create trigger trg_audit_finance_reconciliations
  after insert or update or delete on finance_reconciliations
  for each row execute function log_finance_change();

drop trigger if exists trg_audit_org_finance_settings on org_finance_settings;
create trigger trg_audit_org_finance_settings
  after update on org_finance_settings
  for each row execute function log_finance_change();

-- ============================================================
-- 7. Row Level Security
-- Most tables: "group access", readable and writable by admins and by
-- leaders of that row's group_key. Old policy names that were replaced
-- along the way are dropped too, so an older database ends up the same.
-- ============================================================

alter table profiles enable row level security;
alter table device_sessions enable row level security;
alter table members enable row level security;
alter table attendance enable row level security;
alter table leader_attendance enable row level security;
alter table group_settings enable row level security;
alter table fee_payments enable row level security;
alter table join_requests enable row level security;
alter table event_bookings enable row level security;
alter table event_costs enable row level security;
alter table inventory_items enable row level security;
alter table vendors enable row level security;
alter table inventory_maintenance enable row level security;
alter table inventory_adjustments enable row level security;
alter table finance_entries enable row level security;
alter table org_finance_settings enable row level security;
alter table finance_reconciliations enable row level security;
alter table cash_box_log enable row level security;
alter table finance_audit_log enable row level security;
alter table documents enable row level security;
alter table shared_documents enable row level security;
alter table shared_document_groups enable row level security;
alter table shared_vendors enable row level security;
alter table shared_vendor_groups enable row level security;
alter table curriculum_meetings enable row level security;
alter table meeting_notes enable row level security;
alter table sponsors enable row level security;
alter table pr_contacts enable row level security;
alter table content_items enable row level security;
alter table credentials enable row level security;
alter table shared_calendar_events enable row level security;
alter table shared_calendar_change_requests enable row level security;
alter table leader_functions enable row level security;
alter table leader_assessments enable row level security;

-- ---------- "group access" tables ----------
do $$
declare t text;
begin
  foreach t in array array[
    'members', 'attendance', 'leader_attendance', 'group_settings', 'fee_payments',
    'finance_entries', 'curriculum_meetings', 'event_bookings', 'event_costs',
    'inventory_items', 'inventory_maintenance', 'inventory_adjustments', 'vendors',
    'sponsors', 'pr_contacts', 'content_items', 'credentials', 'meeting_notes'
  ] loop
    execute format('drop policy if exists "group access" on %I', t);
    execute format('create policy "group access" on %I for all using (has_group_access(group_key)) with check (has_group_access(group_key))', t);
  end loop;
end $$;

-- ---------- profiles ----------
-- Own row or admin. Other leaders use leader_directory() instead.
drop policy if exists "read all profiles" on profiles;
drop policy if exists "read own or approved leader" on profiles;
drop policy if exists "read own or admin" on profiles;
create policy "read own or admin" on profiles
  for select using (auth.uid() = id or is_admin());

-- Which columns may change is enforced by prevent_self_role_escalation.
drop policy if exists "update own name" on profiles;
create policy "update own name" on profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "admin manage profiles" on profiles;
create policy "admin manage profiles" on profiles
  for all using (is_admin()) with check (is_admin());

-- ---------- device_sessions ----------
-- Own devices only; admins can also read everyone's (Activity Log).
drop policy if exists "device_sessions_select_own" on device_sessions;
create policy "device_sessions_select_own" on device_sessions
  for select using (user_id = auth.uid());

drop policy if exists "device_sessions_insert_own" on device_sessions;
create policy "device_sessions_insert_own" on device_sessions
  for insert with check (user_id = auth.uid());

drop policy if exists "device_sessions_update_own" on device_sessions;
create policy "device_sessions_update_own" on device_sessions
  for update using (user_id = auth.uid());

drop policy if exists "device_sessions_select_admin" on device_sessions;
create policy "device_sessions_select_admin" on device_sessions
  for select using (is_admin());

-- ---------- join_requests ----------
-- No insert policy: the public form goes through submit_join_request().
-- Update may move a request to another group (Transfer).
drop policy if exists "anyone can submit" on join_requests;
drop policy if exists "group leaders can update" on join_requests;

drop policy if exists "group leaders can view" on join_requests;
create policy "group leaders can view" on join_requests
  for select using (has_group_access(group_key));

drop policy if exists "group leaders can update or transfer" on join_requests;
create policy "group leaders can update or transfer" on join_requests
  for update using (has_group_access(group_key)) with check (true);

drop policy if exists "group leaders can delete" on join_requests;
create policy "group leaders can delete" on join_requests
  for delete using (has_group_access(group_key));

-- ---------- documents ----------
drop policy if exists "read shared or own group" on documents;
drop policy if exists "admin manage shared docs" on documents;

drop policy if exists "read own group" on documents;
create policy "read own group" on documents
  for select using (has_group_access(group_key));

drop policy if exists "write own group" on documents;
create policy "write own group" on documents
  for insert with check (has_group_access(group_key));

drop policy if exists "update own group" on documents;
create policy "update own group" on documents
  for update using (has_group_access(group_key))
  with check (has_group_access(group_key));

drop policy if exists "delete own group" on documents;
create policy "delete own group" on documents
  for delete using (has_group_access(group_key));

-- ---------- Shared Library and Shared Vendors ----------
-- Admins manage; a leader reads an item shared into one of their groups.
drop policy if exists "admin manage" on shared_document_groups;
create policy "admin manage" on shared_document_groups
  for all using (is_admin()) with check (is_admin());
drop policy if exists "group access read" on shared_document_groups;
create policy "group access read" on shared_document_groups
  for select using (has_group_access(group_key));

drop policy if exists "admin manage" on shared_documents;
create policy "admin manage" on shared_documents
  for all using (is_admin()) with check (is_admin());
drop policy if exists "group access read" on shared_documents;
create policy "group access read" on shared_documents
  for select using (
    exists (
      select 1 from shared_document_groups sdg
      where sdg.shared_document_id = shared_documents.id and has_group_access(sdg.group_key)
    )
  );

drop policy if exists "admin manage" on shared_vendor_groups;
create policy "admin manage" on shared_vendor_groups
  for all using (is_admin()) with check (is_admin());
drop policy if exists "group access read" on shared_vendor_groups;
create policy "group access read" on shared_vendor_groups
  for select using (has_group_access(group_key));

drop policy if exists "admin manage" on shared_vendors;
create policy "admin manage" on shared_vendors
  for all using (is_admin()) with check (is_admin());
drop policy if exists "group access read" on shared_vendors;
create policy "group access read" on shared_vendors
  for select using (
    exists (
      select 1 from shared_vendor_groups svg
      where svg.shared_vendor_id = shared_vendors.id and has_group_access(svg.group_key)
    )
  );

-- ---------- Admin-only tables ----------
drop policy if exists "admin only" on org_finance_settings;
create policy "admin only" on org_finance_settings
  for all using (is_admin()) with check (is_admin());

drop policy if exists "admin only" on finance_reconciliations;
create policy "admin only" on finance_reconciliations
  for all using (is_admin()) with check (is_admin());

drop policy if exists "admin only" on leader_functions;
create policy "admin only" on leader_functions
  for all using (is_admin()) with check (is_admin());

drop policy if exists "admin only" on leader_assessments;
create policy "admin only" on leader_assessments
  for all using (is_admin()) with check (is_admin());

-- ---------- cash_box_log ----------
-- Anyone in the group can fix a row; every change is audited.
drop policy if exists "admin delete" on cash_box_log;

drop policy if exists "group read" on cash_box_log;
create policy "group read" on cash_box_log
  for select using (has_group_access(group_key));
drop policy if exists "group insert" on cash_box_log;
create policy "group insert" on cash_box_log
  for insert with check (has_group_access(group_key));
drop policy if exists "group update" on cash_box_log;
create policy "group update" on cash_box_log
  for update using (has_group_access(group_key)) with check (has_group_access(group_key));
drop policy if exists "group delete" on cash_box_log;
create policy "group delete" on cash_box_log
  for delete using (has_group_access(group_key));

-- ---------- finance_audit_log ----------
-- Read only. Org-level rows (group_key null) are admin only.
drop policy if exists "read own groups" on finance_audit_log;
create policy "read own groups" on finance_audit_log
  for select using (
    (group_key is not null and has_group_access(group_key))
    or (group_key is null and is_admin())
  );

-- ---------- Shared Calendar ----------
-- Everyone approved can see; leaders with a group (or admins) can add or
-- ask for a change; only the creator or an admin can edit or delete.
drop policy if exists "any approved leader can add" on shared_calendar_events;
drop policy if exists "any approved leader can request a change" on shared_calendar_change_requests;

drop policy if exists "any approved leader can view" on shared_calendar_events;
create policy "any approved leader can view" on shared_calendar_events
  for select using (is_approved_leader());

drop policy if exists "leader with a group or admin can add" on shared_calendar_events;
create policy "leader with a group or admin can add" on shared_calendar_events
  for insert with check (can_edit_shared_calendar());

drop policy if exists "creator or admin can edit" on shared_calendar_events;
create policy "creator or admin can edit" on shared_calendar_events
  for update using (created_by = auth.uid() or is_admin());

drop policy if exists "creator or admin can delete" on shared_calendar_events;
create policy "creator or admin can delete" on shared_calendar_events
  for delete using (created_by = auth.uid() or is_admin());

drop policy if exists "requester, event owner, or admin can view" on shared_calendar_change_requests;
create policy "requester, event owner, or admin can view" on shared_calendar_change_requests
  for select using (
    requested_by = auth.uid()
    or is_admin()
    or exists (select 1 from shared_calendar_events e where e.id = event_id and e.created_by = auth.uid())
  );

drop policy if exists "leader with a group or admin can request a change" on shared_calendar_change_requests;
create policy "leader with a group or admin can request a change" on shared_calendar_change_requests
  for insert with check (can_edit_shared_calendar());

drop policy if exists "event owner or admin can resolve" on shared_calendar_change_requests;
create policy "event owner or admin can resolve" on shared_calendar_change_requests
  for update using (
    is_admin()
    or exists (select 1 from shared_calendar_events e where e.id = event_id and e.created_by = auth.uid())
  );

-- ============================================================
-- 8. Function permissions
-- ============================================================
-- Directory: signed-in accounts only.
revoke execute on function leader_directory() from public, anon;
grant execute on function leader_directory() to authenticated;

-- Code helpers: only the triggers (running as the owner) use them.
revoke execute on function next_member_code() from public, anon, authenticated;
revoke execute on function next_leader_code() from public, anon, authenticated;

-- Join form: callable without signing in.
revoke execute on function submit_join_request(text, text, text, date, text, text, text, text, boolean, text, text, text, text, text, int) from public;
grant execute on function submit_join_request(text, text, text, date, text, text, text, text, boolean, text, text, text, text, text, int) to anon, authenticated;

-- ============================================================
-- 9. Storage: the 'documents' bucket
-- Paths are "<group_key>/..." (group libraries, receipts, curriculum and
-- content attachments) or "shared/..." (Admin Shared Library).
-- ============================================================
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

-- Read: leaders of that group, or any approved leader for "shared/".
drop policy if exists "workspace read documents" on storage.objects;
create policy "workspace read documents" on storage.objects
  for select using (
    bucket_id = 'documents' and (
      has_group_access((storage.foldername(name))[1])
      or ((storage.foldername(name))[1] = 'shared' and is_approved_leader())
    )
  );

-- Write/update/delete: leaders of that group (admins: any path).
drop policy if exists "workspace write documents" on storage.objects;
create policy "workspace write documents" on storage.objects
  for insert with check (
    bucket_id = 'documents' and has_group_access((storage.foldername(name))[1])
  );

drop policy if exists "workspace update documents" on storage.objects;
create policy "workspace update documents" on storage.objects
  for update using (
    bucket_id = 'documents' and has_group_access((storage.foldername(name))[1])
  );

drop policy if exists "workspace delete documents" on storage.objects;
create policy "workspace delete documents" on storage.objects
  for delete using (
    bucket_id = 'documents' and has_group_access((storage.foldername(name))[1])
  );

-- ============================================================
-- 10. Realtime
-- The Curriculum page listens for live changes to curriculum_meetings.
-- ============================================================
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'curriculum_meetings') then
    alter publication supabase_realtime add table curriculum_meetings;
  end if;
end $$;

-- ============================================================
-- 11. Starting rows and catch-ups
-- These only ever fill in what is missing; they never overwrite.
-- ============================================================

-- The single org finance settings row.
insert into org_finance_settings (id) values ('org') on conflict (id) do nothing;

-- Make sure the code sequences continue after the highest code already
-- in use. Only moves a sequence forward, never back; on a new database
-- it does nothing, so the first code is 0001.
do $$
declare
  v_max  bigint;
  v_last bigint;
  v_called boolean;
begin
  select coalesce(max(substring(member_code from '^TGOS&G-([0-9]+)$')::bigint), 0)
    into v_max from members;
  select last_value, is_called into v_last, v_called from member_code_seq;
  if v_max > (case when v_called then v_last else 0 end) then
    perform setval('member_code_seq', v_max);
  end if;

  select coalesce(max(substring(member_code from '^TGOS&G-L-([0-9]+)$')::bigint), 0)
    into v_max from profiles;
  select last_value, is_called into v_last, v_called from leader_code_seq;
  if v_max > (case when v_called then v_last else 0 end) then
    perform setval('leader_code_seq', v_max);
  end if;
end $$;

-- Give a code to any member, or approved leader/admin, that has none
-- (oldest first). The triggers already do this for every new row, so
-- normally there is nothing to fill.
do $$
declare r record;
begin
  for r in select id from members where member_code is null order by created_at, id loop
    update members set member_code = next_member_code() where id = r.id;
  end loop;
  for r in select id from profiles where member_code is null and role in ('leader', 'admin') order by created_at, id loop
    update profiles set member_code = next_leader_code() where id = r.id;
  end loop;
end $$;

commit;
