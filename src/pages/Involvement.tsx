import { Link } from "react-router-dom";
import { Award, Printer } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useData } from "../contexts/DataContext";
import { useOrganizations } from "../contexts/OrganizationContext";
import { dateLabel, eventHours } from "../lib/utils";
import { Empty, Loading, PageTitle } from "../components/Common";

const hoursLabel = (hours: number) =>
  (Math.round(hours * 10) / 10).toLocaleString("en") +
  (hours === 1 ? " hour" : " hours");

export default function Involvement() {
  const { profile } = useAuth();
  const { registrations, attendance, events, loading } = useData();
  const { memberships, organizations } = useOrganizations();
  if (loading) return <Loading />;
  const attended = registrations
    .filter((r) => r.user_id === profile?.id)
    .flatMap((r) => {
      const checkIn = attendance.find((a) => a.registration_id === r.id);
      const event = events.find((e) => e.id === r.event_id);
      return checkIn && event ? [{ event, checkIn }] : [];
    })
    .sort((a, b) => b.event.start_time.localeCompare(a.event.start_time));
  const roles = memberships
    .filter((m) => m.student_id === profile?.id && !m.revoked_at)
    .map((m) => ({
      membership: m,
      organization: organizations.find((o) => o.id === m.organization_id),
    }))
    .filter((item) => item.organization)
    .sort(
      (a, b) =>
        Number(b.membership.role === "leader") -
        Number(a.membership.role === "leader"),
    );
  const hours = attended.reduce((sum, item) => sum + eventHours(item.event), 0);
  const orgCount = new Set(
    attended.map(
      (item) => item.event.organization_id ?? item.event.organization,
    ),
  ).size;
  return (
    <div className="involvement-record">
      <PageTitle
        title="My involvement"
        description="Events you checked in to and the organizations you're part of. Print it or save it as a PDF for scholarships, applications or your CV."
        action={
          <button className="button primary" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" /> Print or save as PDF
          </button>
        }
      />
      <section className="panel involvement-header">
        <div>
          <span className="involvement-label">Co-curricular record</span>
          <h2>{profile?.full_name}</h2>
          <p>
            {[
              profile?.student_id,
              profile?.course,
              profile?.year_level ? "Year " + profile.year_level : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="muted">
            University of San Carlos · Generated{" "}
            {dateLabel(new Date().toISOString(), {
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
        </div>
        <dl className="involvement-stats">
          <div>
            <dt>Events attended</dt>
            <dd>{attended.length}</dd>
          </div>
          <div>
            <dt>Hours</dt>
            <dd>{Math.round(hours * 10) / 10}</dd>
          </div>
          <div>
            <dt>Organizations</dt>
            <dd>{orgCount}</dd>
          </div>
        </dl>
      </section>
      {roles.length > 0 && (
        <section className="panel involvement-section">
          <h2>Organizations and positions</h2>
          <ul className="involvement-roles">
            {roles.map(({ membership, organization }) => (
              <li key={membership.id}>
                <Award size={16} aria-hidden="true" />
                <div>
                  <strong>
                    {membership.role === "leader"
                      ? membership.position
                      : "Member"}
                  </strong>
                  <span>{organization!.name}</span>
                  {membership.role === "leader" &&
                    membership.term_start &&
                    membership.term_end && (
                      <small>
                        {dateLabel(membership.term_start + "T12:00:00+08:00", {
                          month: "short",
                          year: "numeric",
                        })}{" "}
                        to{" "}
                        {dateLabel(membership.term_end + "T12:00:00+08:00", {
                          month: "short",
                          year: "numeric",
                        })}
                      </small>
                    )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="panel involvement-section">
        <h2>Events attended</h2>
        {attended.length ? (
          <div className="table-wrap">
            <table className="involvement-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Event</th>
                  <th scope="col">Organized by</th>
                  <th scope="col" className="numeric">
                    Time
                  </th>
                </tr>
              </thead>
              <tbody>
                {attended.map(({ event }) => (
                  <tr key={event.id}>
                    <td>
                      {dateLabel(event.start_time, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td>
                      <Link to={"/events/" + event.id}>{event.title}</Link>
                    </td>
                    <td>{event.organization}</td>
                    <td className="numeric">{hoursLabel(eventHours(event))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No attended events yet"
            body="Events appear here after an organizer checks you in."
            action={
              <Link to="/events" className="button primary">
                Find an event
              </Link>
            }
          />
        )}
      </section>
      <p className="involvement-note muted">
        Hours are the scheduled length of each event you were checked in to.
      </p>
    </div>
  );
}
