# Verify CampusConnect against a real Supabase project

A step-by-step checklist for proving the app works on hosted Supabase, not just in the PGlite tests. Use a **disposable test project**, never production. Tick each box as you go.

The PGlite suite (`npx vitest run supabase/schema.test.ts`, 26 tests passing on 2026-12-09) stubs `auth` and `storage` and does not model Supabase's default grants, Auth email, Storage, or a camera. Those are what this checklist covers.

---

## 0. Things to know before starting

These are the issues found while reviewing the code. Details and file references are in [section 10](#10-things-likely-to-break-on-real-supabase).

- `.env.example` is not in the repository, so the README's `cp .env.example .env.local` fails. Create `.env.local` by hand (step 2.1).
- A second signup that reuses a student ID fails with Supabase's generic **"Database error saving new user"**.
- Supabase's built-in email sender allows only a few emails per hour. That is not enough to confirm four or five test accounts.
- Phone cameras only open over **HTTPS**. `http://192.168.x.x:5173` from `npm run dev` will not work on a phone.
- QR check-in only opens **2 hours before** an event starts, and registration closes at the deadline. Use the timed-event recipe in step 7.

---

## 1. Create and configure the test project

- [ ] 1.1 Create a new project in the Supabase dashboard. Note the region and the database password.
- [ ] 1.2 **Automatically expose new tables** can stay on or off. The SQL grants every table it needs explicitly, so it works either way. Supabase is making "off" the default for all projects from Oct 30, 2026.
- [ ] 1.3 **Authentication → Sign In / Providers → Email**: enabled.
- [ ] 1.4 Email confirmation: pick one.
  - **Faster:** turn off *Confirm email* for the test project and test the confirmation flow once at the end (step 4.6).
  - **Realistic:** keep it on and configure custom SMTP (**Authentication → Emails → SMTP Settings**). Without SMTP you will hit the email rate limit after a couple of signups.
- [ ] 1.5 **Authentication → URL Configuration**: set *Site URL* to where you will test (the deployed preview URL, or `http://localhost:5173`). Add `http://localhost:5173/auth/callback` and `https://<your-preview-host>/auth/callback` to *Redirect URLs*.

## 2. Point the app at the project

- [ ] 2.1 Create `.env.local` in the repo root:

  ```dotenv
  VITE_SUPABASE_URL=https://<project-ref>.supabase.co
  VITE_SUPABASE_ANON_KEY=<publishable key (sb_publishable_…) or legacy anon key>
  ```

  Never use the `service_role` or secret key here.
- [ ] 2.2 `npm install && npm run dev`, open `http://localhost:5173`. The login page should **not** show the Student / Student Leader / Organizer demo buttons. If it does, the URL or key isn't being read (the URL must start with `https://`). Restart Vite after editing env files.

## 3. Run the SQL in order

Run each file as its own SQL Editor query, in this order. Each file has its own `begin … commit`, so a failure rolls that file back completely. Stop at the first error.

| # | File | Notes |
|---|------|-------|
| 1 | `supabase/schema.sql` | Fresh project only. Creates the tables, the auth trigger, RLS, RPCs and two storage buckets. |
| 2 | `supabase/migrations/202611190001_organizations_leadership.sql` | Drops and recreates some policies, so the editor will ask you to confirm a "destructive operation". That is expected. |
| 3 | `supabase/migrations/202611190002_event_registration_forms.sql` | |
| 4 | `supabase/migrations/202611190003_organization_join_requests.sql` | |
| 5 | `supabase/migrations/202611190004_promote_waitlist_on_capacity_increase.sql` | |
| 6 | `supabase/migrations/202612010001_walk_in_events.sql` | |
| 7 | `supabase/demo_seed.sql` *(optional)* | Three organizations, six events, one announcement. Do **not** use `public/project/schema.sql`, which is a stale copy (see 10.6). |

- [ ] 3.1 All six files ran with "Success. No rows returned".
- [ ] 3.2 Sanity-check the result:

  ```sql
  -- 12 tables, all with RLS on
  select tablename, rowsecurity from pg_tables where schemaname='public' order by 1;

  -- Buckets
  select id, public, file_size_limit, allowed_mime_types from storage.buckets;

  -- Storage policies: image_read, avatar_insert/update/delete, banner_insert/update/delete
  select policyname from pg_policies where schemaname='storage' and tablename='objects' order by 1;

  -- Auth trigger exists
  select tgname from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal;
  ```

  Expected tables: `announcement_reads, announcements, attendance, events, leadership_history, leadership_nominations, notifications, organization_join_requests, organization_memberships, organizations, profiles, registrations`.
- [ ] 3.3 If an RPC returns "Could not find the function … in the schema cache", run `notify pgrst, 'reload schema';` once.
- [ ] 3.4 Open **Advisors → Security Advisor**. Expect warnings about `security definer` functions callable by `anon` (see 10.4). Note any *errors* such as "RLS disabled".

## 4. Create the test accounts

Use a separate browser profile (or private window) for each account so the sessions don't collide.

| Account | Purpose |
|---------|---------|
| **Admin** | University admin |
| **Leader** | Student who will be appointed leader of one organization |
| **Student A** | Registers first |
| **Student B** | Waitlists |
| **Student C** *(optional)* | Second waitlister and cross-checks |

- [ ] 4.1 Register each at `/register` with a **different student ID**.
- [ ] 4.2 Check every account got a profile with role `student`:

  ```sql
  select u.email, p.full_name, p.student_id, p.role
  from auth.users u join public.profiles p on p.id=u.id order by u.created_at;
  ```
- [ ] 4.3 Promote the admin (README step 3), then log out and back in as admin. The **Manage organizations** link should appear.
- [ ] 4.4 Negative: register another account reusing Student A's student ID. **Currently fails** with "Database error saving new user" and no account is created (10.2). Record what you see.
- [ ] 4.5 Negative: a student can't make themselves admin. This is checked with the SQL impersonation block in step 5.2 (`update public.profiles set role='admin'` must fail with `permission denied for table profiles`).
- [ ] 4.6 If you turned off email confirmation, turn it back on, register one more account, click the email link, and check it lands on `/login` with the "confirmed" state and signs in. Then check an expired or reused link shows the "expired" message.

## 5. Row-level security, per role

### 5.1 Anonymous (no login), using curl or the browser network tab

```sh
URL=https://<project-ref>.supabase.co; KEY=<publishable key>
h=(-H "apikey: $KEY" -H "Authorization: Bearer $KEY")
curl -s "$URL/rest/v1/events?select=id,title&limit=2" "${h[@]}"             # ✅ rows
curl -s "$URL/rest/v1/organizations?select=id,name" "${h[@]}"                # ✅ rows
curl -s -X POST "$URL/rest/v1/rpc/event_counts" "${h[@]}"                    # ✅ counts only
curl -s "$URL/rest/v1/profiles?select=*" "${h[@]}"                           # ❌ 42501 permission denied
curl -s "$URL/rest/v1/registrations?select=*" "${h[@]}"                      # ❌ 42501
curl -s "$URL/rest/v1/notifications?select=*" "${h[@]}"                      # ❌ 42501
curl -s "$URL/rest/v1/announcements?select=*" "${h[@]}"                      # ❌ 42501
curl -s -X POST "$URL/rest/v1/rpc/managed_registrations" "${h[@]}"           # ❌ permission denied
curl -s -X POST "$URL/rest/v1/rpc/register_for_event" "${h[@]}" \
  -H 'Content-Type: application/json' -d '{"p_event_id":"00000000-0000-0000-0000-000000000000"}'  # ❌ permission denied (anon can't reach the 3-argument version)
```

- [ ] Every ✅ returns data and every ❌ is refused.

### 5.2 Signed-in roles, impersonated in the SQL Editor

Paste this block and replace `<USER_ID>` with an id from step 4.2. It rolls back, so nothing is saved.

```sql
begin;
select set_config('request.jwt.claims',
  json_build_object('sub','<USER_ID>','role','authenticated')::text, true);
set local role authenticated;

select count(*) as my_profiles from public.profiles;           -- always 1
select count(*) as visible_regs from public.registrations;     -- only this user's rows
select count(*) as visible_notices from public.notifications;  -- only this user's rows
select count(*) from public.managed_registrations();           -- 0 unless admin/leader of an org with registrations
update public.profiles set role='admin' where id='<USER_ID>';  -- must ERROR: permission denied
rollback;
```

- [ ] **Student**: counts as commented. The `role='admin'` update errors. `insert into public.registrations …` also errors (registration is RPC-only).
- [ ] **Admin**: `select count(*) from public.leadership_history` works. `managed_registrations()` returns every registration.
- [ ] **Leader** (after step 5.3): `managed_registrations()` returns only rows for events of their organization, and the result has **no `qr_token` column**.

### 5.3 Role workflows in the UI

**Admin**
- [ ] Create an organization. Edit its name.
- [ ] Directly appoint **Leader** with a term that includes today (Manila date). Leader gets a notification.
- [ ] Create a campus-wide event (no organization) with a banner upload (step 6).

**Leader** (reload after being appointed)
- [ ] The organization selector shows only their organization.
- [ ] Create an event for their organization with a banner. Edit its venue/time, and registered students get an "Event schedule or venue changed" notification.
- [ ] Open another organization's event: there are no edit, attendance or report controls. Forcing it through the console or SQL (`update public.events set title='x' where id='<other org event>'`) changes **0 rows**.
- [ ] Try to move their event to another organization: refused with "Only university admins may reassign events."
- [ ] Post an organization announcement. Members see it and non-members don't.
- [ ] Nominate Student C. Admin gets a review notification, and Student C has **no** leadership access while it's pending.
- [ ] Review a join request from Student A (step below).

**Students**
- [ ] Student A: **Request to join** the leader's organization. After the leader approves, it shows on Student A's profile.
- [ ] Student A can't see Student B's registrations, tickets or notifications (5.2 covers the database side).
- [ ] Profile edit saves full name, course, year and avatar. There is no way to change `organization` or role.

**Admin follow-ups**
- [ ] Approve one nomination and reject another with a reason. Both nominee and nominator are notified.
- [ ] Edit an appointment so the term ends yesterday. The leader loses access after reloading.
- [ ] Revoke an appointment. The leader is notified and loses access.
- [ ] Archive an organization that has an upcoming event. The event shows as cancelled, registrants are notified, and it appears under **My registrations → Cancelled**.

## 6. Storage uploads

- [ ] 6.1 Student uploads a JPG avatar under 2 MB. It displays after reload. The object path in **Storage → avatars** starts with that user's id.
- [ ] 6.2 Avatar over 2 MB or a GIF/HEIC is rejected in the UI with a clear message (client-side check in `src/lib/upload.ts`).
- [ ] 6.3 Admin uploads a 4 MB PNG event banner. It shows on Discover and the event page while logged out (bucket is public).
- [ ] 6.4 Leader uploads a banner for their own event. It succeeds and the path starts with the leader's id.
- [ ] 6.5 Negative: a plain student can't upload to `event-banners`. Test in the console with the app's client, or confirm the `banner_insert` policy in step 3.2.
- [ ] 6.6 Negative: a student can't write into another user's avatar folder (`avatar_insert` checks the first folder equals `auth.uid()`).
- [ ] 6.7 Note: replacing a banner leaves the old file behind, and leaders can't delete files (10.7).

## 7. Registration, waitlist and QR check-in

**Timed-event recipe:** as Admin or Leader, create an event with **capacity 1**, start **now + 90 min**, registration deadline **now + 60 min**. Check-in is then already open, because it opens 2 h before start, and registration stays open for an hour.

- [ ] 7.1 Student A registers and gets a QR ticket plus a "Registration confirmed" notification.
- [ ] 7.2 Student B tries to register: told it's full and offered the waitlist. Joining gives a "You joined the waitlist" notification.
- [ ] 7.3 Student A cancels. Student B is promoted with a **new** ticket (QR changes) and a "A seat opened for you" notification.
- [ ] 7.4 Raise capacity to 2 while Student C is waitlisted. C is promoted automatically.
- [ ] 7.5 Try lowering capacity below confirmed registrations: blocked.
- [ ] 7.6 *Concurrency (optional):* set capacity 1 and have two students press Register at the same moment from two devices. Exactly one is confirmed and the other is refused or waitlisted.
- [ ] 7.7 Required external form: add a form URL with *required*. Registering without ticking the confirmation is refused. Change the URL, and a confirmation against the old URL is refused.
- [ ] 7.8 Walk-in event: no Register button, and it doesn't appear in the Attendance picker.

### Camera QR scanning

The camera needs a **secure context**: `https://…` or exactly `http://localhost`. A phone opening `http://<laptop-ip>:5173` will fail with "Could not open the camera".

- [ ] 7.9 Serve over HTTPS: deploy a Vercel/Netlify preview built with the test project's env vars, or tunnel the dev server (e.g. `cloudflared tunnel --url http://localhost:5173`). Add that origin's `/auth/callback` to the Redirect URLs (1.5).
- [ ] 7.10 Organizer phone (Android Chrome **and** iOS Safari): **Attendance → Open QR scanner**. Allow the camera prompt. The rear camera opens.
- [ ] 7.11 Scan Student B's ticket from another phone screen and from a printout. You get "Student checked in", and the roster shows the time.
- [ ] 7.12 Scan the same ticket again: "already checked in".
- [ ] 7.13 Scan a ticket from a **different event**: "belongs to a different event".
- [ ] 7.14 Scan a waitlisted student's or a cancelled ticket: "invalid for this event". A screenshot of the ticket taken *before* a cancel/re-register also fails, because the token rotates.
- [ ] 7.15 Deny camera permission: an error message appears and manual check-in still works.
- [ ] 7.16 Navigate away while the camera is open: the camera light turns off.
- [ ] 7.17 Event starting more than 2 h from now: check-in says "opens two hours before the event".
- [ ] 7.18 Student A can't cancel after check-in: "An attended registration cannot be cancelled."

## 8. Notifications and read state across devices

- [ ] 8.1 Student B signs in on two browsers. Mark one notification read on browser 1, then refresh browser 2: it's read there too.
- [ ] 8.2 **Mark all read** clears the unread badge, and it persists after reload.
- [ ] 8.3 Event-scoped announcement: visible to registered students and the event's organizers only.

## 9. Reports

- [ ] 9.1 Leader opens Reports for their event: the counts match the database. CSV export opens in a spreadsheet with no formula execution (try a student named `=1+1`).
- [ ] 9.2 Leader can't open reports for another organization's event.

---

## 10. Things likely to break on real Supabase

Ordered by how likely they are to bite during this test. None of these have been changed in code.

**10.1 `.env.example` is missing (setup step fails).** README "Setup: 2" says to copy it, but it was never committed (`git log --all -- .env.example` is empty). *Fix:* commit an `.env.example` with the two placeholder lines.

**10.2 A duplicate student ID breaks signup with an opaque error.** `profiles.student_id` is `unique` (`supabase/schema.sql`), and `handle_new_user` (replaced in `migrations/202611190003…`) inserts the signup's student ID inside the `auth.users` trigger. A clash aborts the whole signup, and Supabase returns "Database error saving new user", which `src/pages/Auth.tsx` shows as-is. Editing your profile to someone else's ID shows a raw `duplicate key value violates unique constraint` message. *Fix options:* store `null` on conflict and ask the student to fix it in their profile, or check availability with an RPC before `signUp`. Either way, map the error to a friendly message.

**10.3 Email rate limits during testing (config).** Supabase's default sender is rate-limited to a few emails per hour, so confirming 4–5 accounts stalls. Use custom SMTP or disable confirmation on the test project (step 1.4).

**10.4 Functions callable by `anon` through Supabase's default grants (low risk, advisor noise).** Supabase grants `EXECUTE` on new `public` functions directly to `anon` and `authenticated`. `schema.sql` revokes only `from public`, so `anon` can still call `register_for_event(uuid,boolean)`, `cancel_registration`, `check_in`, and the trigger functions `handle_new_user` and `guard_event_capacity` over the API. Each refuses an anonymous caller today, so nothing leaks. But the Security Advisor will flag them, and the PGlite tests don't model these grants. The migrations already revoke `from public, anon, authenticated` correctly. *Fix:* add `anon` to the baseline revokes, or add a small migration that revokes them.

**10.5 Data API exposure change: checked, no impact expected.** From Oct 30, 2026, Supabase stops auto-granting new tables to `anon` and `authenticated`. Every table the app reads already has an explicit `grant select`, and writes go through RPCs or explicit grants, so nothing should return `42501`. If any request does, the error hint names the missing grant. ([Supabase changelog](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically))

**10.6 Stale SQL served publicly at `/project/`.** `public/project/schema.sql`, `seed.sql` and `README.md` are an older baseline (no organizations or migrations) that Vite copies into every build, so anyone can read them at `https://<site>/project/schema.sql`. They are not secret, but someone could run the wrong file. *Fix:* delete `public/project/` or regenerate it from `supabase/`.

**10.7 Leaders can upload banners but not replace or delete them.** Migration 0001 lets leaders insert into `event-banners` under their own folder. `banner_update` and `banner_delete` are still admin-only. The app always uploads a new file (`upsert: false`), so nothing breaks, but replaced banners pile up as orphaned files. *Fix if wanted:* allow leaders to update and delete objects in their own folder.

**10.8 Storage policies and ownership (should be fine).** Since April 2025 `storage.objects` is owned by `supabase_storage_admin`, so `ALTER TABLE storage.objects` fails with `must be owner`. The scripts only `CREATE POLICY` / `DROP POLICY`, which Supabase still allows. If you see a `42501 must be owner of table objects` error on the banner policy in migration 0001, recreate that policy in **Storage → Policies** instead.

**10.9 Camera and scanner library.** The scanner (`src/pages/Attendance.tsx`) uses `html5-qrcode`, which hasn't had a release since 2023. The code handles start/stop and unmount carefully, but iOS Safari camera behavior is where it is most likely to fail, so test it specifically (7.10). HTTPS is mandatory (7.9).

**10.10 Every page load runs `managed_registrations()` for every signed-in user (scale, not correctness).** `DataContext.refresh` calls it for students too. It scans all registrations and calls `can_manage_event()` per row. That is fine for a test project, but it will slow down with thousands of registrations. *Fix later:* call it only for organizers, or filter by managed event ids first.
