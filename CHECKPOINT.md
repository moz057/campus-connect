# CampusConnect checkpoint

Updated December 9, 2026. Work continues on `main`, at commit `380eb9b` when this checkpoint was written. The earlier `feature/organization-leadership` branch is fully merged into `main` and is no longer the place to resume. Start new work on a branch from the latest `main`.

## Goal and agreed requirements

- Keep student registration, waitlists, QR tickets, calendar, announcements, and profile editing working.
- Keep university privileges in `profiles.role` and grant organization leadership through approved, time-limited memberships. University admins manage recognized organizations, appointments, revocations, and nomination decisions. Student leaders manage only their own organizations and can nominate registered students.
- Enforce permissions in Supabase. Keep private profiles, QR tokens, and personal notifications scoped to their intended readers. Generate notifications in the same transaction as the change.
- Preserve test accounts and existing records. Get explicit permission before deploying to production or changing the live database. Keep secrets out of commits and documentation.

## What is on `main`

| Area | Status |
| --- | --- |
| Organizations and leadership | Organizations, leadership terms, nominations, audit history, personal notifications, and announcement read receipts. Directory, admin management, student leadership page, and organization selector. |
| Event registration forms | Optional external form link, with an optional confirmation before registering or joining the waitlist. |
| Membership requests | Students request to join an organization. Leaders and university admins approve or decline. |
| Waitlist promotion | Raising capacity while registration is open promotes waitlisted students in order. |
| Walk-in events | Events can be marked walk-in, with no registration or form. |
| Discover and interface | Event photos on mobile and desktop, event details, transitions, button feedback, accessibility improvements, and a responsive agenda. |

## Database migrations

Run `supabase/schema.sql` on a fresh database, then apply these in order. The README's **Database migrations** section has the same list with descriptions.

1. `supabase/migrations/202611190001_organizations_leadership.sql`
2. `supabase/migrations/202611190002_event_registration_forms.sql`
3. `supabase/migrations/202611190003_organization_join_requests.sql`
4. `supabase/migrations/202611190004_promote_waitlist_on_capacity_increase.sql`
5. `supabase/migrations/202612010001_walk_in_events.sql`

This repository does not record which migrations the hosted Supabase project has received. Check the live database before applying anything there.

## Verification

Checked on `main` at `380eb9b` with Node 22.23.5:

- `npm test` (Vitest): **55 passed** across 4 files. The database tests apply the baseline and all five migrations in PGlite.
- `npm run build` (`tsc -b` and `vite build`): **passed**.

These tests do not use hosted Supabase, real Storage, email delivery, or camera hardware.

## Open next steps

1. If a disposable Supabase test project is available, apply the baseline and all migrations, or use a copy of the existing schema and representative records. Use separate browser profiles to verify cross-device read state, concurrent registrations, Storage uploads, and physical QR scanning. These connected checks are still pending.
2. Before changing production, get explicit approval and back up the database. Apply only the migrations it is missing, in order, then deploy the matching frontend. Verify current accounts and records still work.
3. Review legacy events with a null organization ID. Assign recognized organizations by verified event ID or through **Edit event**. Campus-wide events may keep a null organization ID. Free-text affiliations grant no leadership permissions.

## Known behavior and running commands

- Archiving ends leadership access and cancels upcoming events while keeping event, registration, and attendance records. Explicit event deletion retains the existing cascade behavior.
- Previously browser-only announcement read flags may appear unread on the first visit after rollout. The read receipts persist in Supabase. Refresh occurs on navigation, window focus, or through the notification page's **Refresh** action.
- Install dependencies with `npm install` and start Vite with `npm run dev`. The README explains how to run the account-free demo without connecting to Supabase.
