begin;

alter table public.events add column registration_required boolean not null default true;
grant update (registration_required) on public.events to authenticated;
alter table public.events add constraint walk_in_events_do_not_use_registration_forms check (
  registration_required or (registration_form_url is null and not registration_form_required)
);

-- Event edits and registration both lock the event row before checking registrations.
create function public.guard_walk_in_event_conversion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.registration_required and not new.registration_required and exists (
    select 1 from public.registrations
    where event_id = old.id and status in ('registered', 'waitlisted')
  ) then raise exception 'This event already has registrations or a waitlist.'; end if;
  return new;
end; $$;
revoke all on function public.guard_walk_in_event_conversion() from public, anon, authenticated;
create trigger guard_walk_in_event_conversion before update of registration_required on public.events
for each row when (old.registration_required is distinct from new.registration_required)
execute function public.guard_walk_in_event_conversion();

create or replace function public.register_for_event(
  p_event_id uuid, p_waitlist boolean, p_confirmed_form_url text
)
returns public.registrations language plpgsql security definer set search_path = '' as $$
declare e public.events; r public.registrations; occupied bigint; desired text;
begin
  if auth.uid() is null then raise exception 'Please log in to register.'; end if;
  select * into e from public.events where id=p_event_id for update;
  if not found then raise exception 'Event not found.'; end if;
  if not e.registration_required then raise exception 'This event is walk-in only.'; end if;
  if e.cancelled_at is not null or now() >= e.registration_deadline or now() >= e.start_time then
    raise exception 'Registration has closed.';
  end if;
  select * into r from public.registrations where event_id=e.id and user_id=auth.uid();
  if found and r.status <> 'cancelled' then raise exception 'You already registered for this event.'; end if;
  if e.registration_form_required and p_confirmed_form_url is distinct from e.registration_form_url then
    raise exception 'Confirm you submitted the current event form before registering.';
  end if;
  select count(*) into occupied from public.registrations where event_id=e.id and status='registered';
  desired := 'registered';
  if occupied >= e.capacity then
    if not p_waitlist then raise exception 'This event is full. You can join the waitlist.'; end if;
    desired := 'waitlisted';
  end if;
  insert into public.registrations(event_id,user_id,status) values(e.id,auth.uid(),desired)
  on conflict(event_id,user_id) do update set status=excluded.status,qr_token=gen_random_uuid(),created_at=now()
  returning * into r;
  return r;
end; $$;

commit;
