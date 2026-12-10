import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Ticket as TicketIcon,
  MapPin,
  CalendarDays,
  Clock3,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { useData } from "../contexts/DataContext";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { dateLabel, timeLabel } from "../lib/utils";
import { Empty, Loading, PageTitle } from "../components/Common";
import Ticket from "../components/Ticket";
export default function Registrations() {
  const { profile } = useAuth();
  const { registrations, events, attendance, loading, cancel } = useData();
  const notify = useToast();
  const [tab, setTab] = useState("upcoming");
  const [busyId, setBusyId] = useState("");
  async function cancelRegistration(eventId: string, waitlisted: boolean) {
    if (
      !window.confirm(
        waitlisted
          ? "Leave the waitlist for this event?"
          : "Cancel your registration? Your seat goes to the next student on the waitlist.",
      )
    )
      return;
    setBusyId(eventId);
    try {
      await cancel(eventId);
      notify(
        waitlisted
          ? "You left the waitlist."
          : "Your registration has been cancelled.",
      );
    } catch (err) {
      notify((err as Error).message, true);
    } finally {
      setBusyId("");
    }
  }
  const [selected, setSelected] = useState("");
  const own = registrations.filter((r) => r.user_id === profile?.id);
  const visible = own.filter((r) => {
    const e = events.find((e) => e.id === r.event_id);
    if (!e) return false;
    const cancelled = Boolean(e.cancelled_at) || r.status === "cancelled";
    if (cancelled || tab === "cancelled")
      return cancelled && tab === "cancelled";
    return tab === "waitlisted"
      ? r.status === "waitlisted"
      : r.status === "registered" &&
          (tab === "upcoming"
            ? new Date(e.end_time).getTime() >= Date.now()
            : new Date(e.end_time).getTime() < Date.now());
  });
  const selectedReg = own.find((r) => r.id === selected),
    selectedEvent = events.find((e) => e.id === selectedReg?.event_id);
  return (
    <>
      <PageTitle
        title="My registrations"
        action={
          <Link className="button primary" to="/events">
            Find an event
          </Link>
        }
      />
      <div className="page-tabs">
        {["upcoming", "past", "waitlisted", "cancelled"].map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t === "cancelled"
              ? "Cancelled"
              : t === "waitlisted"
                ? "Waitlisted"
                : t === "past"
                  ? "Past events"
                  : "Upcoming events"}
          </button>
        ))}
      </div>
      {loading ? (
        <Loading />
      ) : visible.length ? (
        <div className="registration-list">
          {visible.map((r) => {
            const e = events.find((e) => e.id === r.event_id)!;
            const checked = attendance.find((a) => a.registration_id === r.id);
            const cancelled =
              Boolean(e.cancelled_at) || r.status === "cancelled";
            const soon =
              !cancelled &&
              new Date(e.start_time).getTime() - Date.now() < 86400000 &&
              new Date(e.end_time).getTime() > Date.now();
            return (
              <article className="registration-item panel" key={r.id}>
                <img src={e.banner_url || "/images/campus.jpg"} alt="" />
                <div className="registration-item-content">
                  <span className="eyebrow">{e.category}</span>
                  <Link to={"/events/" + e.id}>
                    <h2>{e.title}</h2>
                  </Link>
                  <p>
                    <CalendarDays size={15} />
                    {dateLabel(e.start_time)} · {timeLabel(e.start_time)}
                    <span className="desktop-break">PHT</span>
                  </p>
                  <p>
                    <MapPin size={15} />
                    {e.venue}
                  </p>
                  {soon && (
                    <div className="soon-badge">
                      <Clock3 size={13} />
                      Starting soon · Have your ticket ready
                    </div>
                  )}
                  {checked && (
                    <span className="success-badge">
                      <CheckCircle2 size={13} />
                      Checked in at {timeLabel(checked.checked_in_at)}
                    </span>
                  )}
                </div>
                <div className="registration-item-action">
                  <span
                    className={
                      cancelled || r.status === "waitlisted"
                        ? "waitlist-badge"
                        : "success-badge"
                    }
                  >
                    {cancelled
                      ? e.cancelled_at
                        ? "Event cancelled"
                        : "Registration cancelled"
                      : r.status === "waitlisted"
                        ? "On the waitlist"
                        : "Confirmed"}
                  </span>
                  {!cancelled &&
                    (r.status === "registered" ? (
                      <button
                        className="button primary"
                        onClick={() => setSelected(r.id)}
                      >
                        <TicketIcon size={16} />
                        View QR ticket
                      </button>
                    ) : (
                      <p className="muted small-copy">
                        We’ll promote your registration when a spot opens.
                      </p>
                    ))}
                  {!cancelled &&
                    !checked &&
                    new Date(e.start_time).getTime() > Date.now() && (
                      <button
                        className="button cancel-registration"
                        disabled={busyId === e.id}
                        onClick={() =>
                          void cancelRegistration(
                            e.id,
                            r.status === "waitlisted",
                          )
                        }
                      >
                        <XCircle size={16} />
                        {busyId === e.id
                          ? "Cancelling…"
                          : r.status === "waitlisted"
                            ? "Leave waitlist"
                            : "Cancel"}
                      </button>
                    )}
                  <Link to={"/events/" + e.id} className="text-link">
                    Event details
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title={
            tab === "waitlisted"
              ? "No waitlisted events"
              : tab === "past"
                ? "No past events"
                : "No upcoming registrations"
          }
          action={
            <Link to="/events" className="button primary">
              Discover events
            </Link>
          }
        />
      )}{" "}
      {selectedReg?.status === "registered" &&
        selectedEvent &&
        !selectedEvent.cancelled_at && (
          <Ticket
            event={selectedEvent}
            registration={selectedReg}
            onClose={() => setSelected("")}
          />
        )}
    </>
  );
}
