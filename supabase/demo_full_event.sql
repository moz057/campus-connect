-- Presentation helper: adds one upcoming event whose seats are already taken, so a
-- student who registers is offered the waitlist. Paste into the Supabase SQL Editor.
-- Safe to run again: it refreshes the date (3 days ahead) and re-fills both seats.
-- To free a seat during the demo, cancel one sample attendee from the event roster:
-- the first waitlisted student is promoted automatically.
begin;

-- Two sample students who hold the seats. They have no password and cannot sign in.
insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,
  confirmation_token,recovery_token,email_change_token_new,email_change,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
  ('de000004-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'sample-attendee-1@campusconnect.invalid','',now(),'','','','',
   '{"provider":"email","providers":["email"]}','{"full_name":"Andrea Reyes","student_id":"DEMO-0001","course":"BS Computer Science"}',now(),now()),
  ('de000004-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated',
   'sample-attendee-2@campusconnect.invalid','',now(),'','','','',
   '{"provider":"email","providers":["email"]}','{"full_name":"Miguel Santos","student_id":"DEMO-0002","course":"BS Information Technology"}',now(),now())
on conflict (id) do nothing;

-- Older projects without the signup trigger still need profile rows.
insert into public.profiles(id,full_name,student_id,course) values
  ('de000004-0000-4000-8000-000000000001','Andrea Reyes','DEMO-0001','BS Computer Science'),
  ('de000004-0000-4000-8000-000000000002','Miguel Santos','DEMO-0002','BS Information Technology')
on conflict (id) do nothing;

-- The event, under Technology Circle when it exists, otherwise any active organization.
with org as (
  select id from public.organizations where archived_at is null
  order by (id='de000001-0000-4000-8000-000000000001') desc, name limit 1
), slot as (
  select ((now() at time zone 'Asia/Manila')::date + 3 + time '15:00') at time zone 'Asia/Manila' as starts
)
insert into public.events(id,organization_id,title,description,category,venue,banner_url,capacity,
  start_time,end_time,registration_deadline)
select 'de000002-0000-4000-8000-000000000007',(select id from org),'Intro to Robotics: Small-Group Session',
  E'Build and program a small line-following robot with one other student. Seats are limited to keep the session hands-on.\n\nWhat to expect\nAssemble a starter kit, upload a short program, then race your robot on the practice track.\n\nWhat to bring\nA charged laptop and your CampusConnect QR ticket for check-in. Kits are provided.',
  'Technology','Robotics Room, Talamban Campus','/images/tech.jpg',2,
  starts,starts+interval '2 hours',starts-interval '1 hour'
from slot
on conflict (id) do update
set capacity=2,cancelled_at=null,start_time=excluded.start_time,end_time=excluded.end_time,
  registration_deadline=excluded.registration_deadline;

-- Fill both seats.
insert into public.registrations(event_id,user_id,status,created_at) values
  ('de000002-0000-4000-8000-000000000007','de000004-0000-4000-8000-000000000001','registered',now()-interval '2 days'),
  ('de000002-0000-4000-8000-000000000007','de000004-0000-4000-8000-000000000002','registered',now()-interval '1 day')
on conflict (event_id,user_id) do update set status='registered';

commit;

-- Check: should show capacity 2, filled 2.
select e.title,e.capacity,c.filled,c.waitlisted,e.start_time at time zone 'Asia/Manila' as starts_manila
from public.events e join public.event_counts() c on c.event_id=e.id
where e.id='de000002-0000-4000-8000-000000000007';
