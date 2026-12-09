-- Follow organizations, organization cover photos and public stats, and event reminders.
-- Run once after 202612010001_walk_in_events.sql. Existing rows remain in place.
begin;

-- Organization pages: cover photo, member and follower counts, current leaders.
alter table public.organizations add column cover_url text not null default '';

drop function public.save_organization(uuid,text,text,text,text);
create function public.save_organization(p_org uuid,p_name text,p_description text,p_logo_url text,p_adviser text,
  p_cover_url text default null)
returns public.organizations language plpgsql security definer set search_path = '' as $$
declare org public.organizations;
begin
  if not public.is_admin() then raise exception 'University admin access required.'; end if;
  if coalesce(p_logo_url,'') <> '' and p_logo_url !~ '^https?://' then raise exception 'Enter an HTTP or HTTPS logo URL.'; end if;
  if coalesce(p_cover_url,'') <> '' and p_cover_url !~ '^https?://' then raise exception 'Enter an HTTP or HTTPS cover photo URL.'; end if;
  if p_org is null then
    insert into public.organizations(name,description,logo_url,faculty_adviser,cover_url,created_by)
    values(trim(p_name),trim(p_description),trim(p_logo_url),trim(p_adviser),trim(coalesce(p_cover_url,'')),auth.uid())
    returning * into org;
  else
    update public.organizations set name=trim(p_name),description=trim(p_description),logo_url=trim(p_logo_url),
      faculty_adviser=trim(p_adviser),cover_url=coalesce(trim(p_cover_url),cover_url)
      where id=p_org returning * into org;
    if not found then raise exception 'Organization not found.'; end if;
  end if;
  return org;
end; $$;

-- Following is lighter than membership: no approval, and only the student can see their own follows.
create table public.organization_follows (
  organization_id uuid not null references public.organizations on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (organization_id, student_id)
);
create index organization_follows_student_idx on public.organization_follows(student_id);
alter table public.organization_follows enable row level security;
create policy follow_read on public.organization_follows for select to authenticated
  using (student_id=auth.uid());
create policy follow_insert on public.organization_follows for insert to authenticated
  with check (student_id=auth.uid() and exists (
    select 1 from public.organizations o where o.id=organization_id and o.archived_at is null));
create policy follow_delete on public.organization_follows for delete to authenticated
  using (student_id=auth.uid());
revoke all on public.organization_follows from public,anon,authenticated;
grant select,insert,delete on public.organization_follows to authenticated;

create function public.organization_stats()
returns table(organization_id uuid,members bigint,followers bigint)
language sql stable security definer set search_path = '' as $$
  select o.id,
    (select count(*) from public.organization_memberships m where m.organization_id=o.id and m.revoked_at is null),
    (select count(*) from public.organization_follows f where f.organization_id=o.id)
  from public.organizations o where o.archived_at is null;
$$;

-- Names and positions of current officers only, for signed-in users. No student IDs.
create function public.organization_leaders()
returns table(organization_id uuid,full_name text,"position" text)
language sql stable security definer set search_path = '' as $$
  select m.organization_id,p.full_name,m.position
  from public.organization_memberships m
  join public.profiles p on p.id=m.student_id
  join public.organizations o on o.id=m.organization_id
  where auth.uid() is not null and m.role='leader' and m.revoked_at is null and o.archived_at is null
    and (statement_timestamp() at time zone 'Asia/Manila')::date between m.term_start and m.term_end;
$$;

create function public.notify_organization_followers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.organization_id is null or new.cancelled_at is not null then return new; end if;
  perform public.add_notification(f.student_id,'followed_organization_event','New event from ' || o.name,
    new.title,'/events/' || new.id,new.organization_id,new.id)
  from public.organization_follows f join public.organizations o on o.id=f.organization_id
  where f.organization_id=new.organization_id and f.student_id is distinct from new.created_by;
  return new;
end; $$;
create trigger events_notify_followers after insert on public.events
  for each row execute function public.notify_organization_followers();

-- Reminders: one notice a day before and one an hour before, each sent once per registration.
create table public.event_reminders (
  registration_id uuid not null references public.registrations on delete cascade,
  kind text not null check (kind in ('day','hour')),
  sent_at timestamptz not null default now(),
  primary key (registration_id, kind)
);
alter table public.event_reminders enable row level security;
revoke all on public.event_reminders from public,anon,authenticated;

create function public.send_event_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  due record;
  sent integer := 0;
begin
  for due in
    select r.id as registration_id,r.user_id,e.id as event_id,e.title,e.organization_id,
      case when e.start_time <= now() + interval '1 hour' then 'hour' else 'day' end as kind
    from public.registrations r join public.events e on e.id=r.event_id
    where r.status='registered' and e.cancelled_at is null
      and e.start_time > now() and e.start_time <= now() + interval '24 hours'
  loop
    -- Skip the day-before notice once the hour-before one has gone out.
    if due.kind='day' and exists (select 1 from public.event_reminders
      where registration_id=due.registration_id and kind='hour') then continue; end if;
    insert into public.event_reminders(registration_id,kind) values (due.registration_id,due.kind)
      on conflict do nothing;
    if found then
      perform public.add_notification(due.user_id,'event_reminder',
        case due.kind when 'hour' then 'Starts within the hour' else 'Starts within a day' end,
        due.title,'/events/' || due.event_id,due.organization_id,due.event_id);
      sent := sent + 1;
    end if;
  end loop;
  return sent;
end; $$;

revoke all on function public.save_organization(uuid,text,text,text,text,text),public.organization_stats(),
  public.organization_leaders(),public.notify_organization_followers(),public.send_event_reminders()
  from public,anon,authenticated;
grant execute on function public.save_organization(uuid,text,text,text,text,text),public.organization_leaders()
  to authenticated;
grant execute on function public.organization_stats() to anon,authenticated;

-- Run reminders every 10 minutes where pg_cron is available (it is on Supabase).
do $$
begin
  if exists (select 1 from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('campusconnect-event-reminders','*/10 * * * *','select public.send_event_reminders()');
  else
    raise notice 'pg_cron is unavailable. Schedule select public.send_event_reminders() every 10 minutes.';
  end if;
end $$;

commit;
