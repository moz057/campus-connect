import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, MapPin, Users } from "lucide-react";
import type { CampusEvent } from "../lib/types";
import { dateLabel, timeLabel, isClosed } from "../lib/utils";
import { useAuth } from "../contexts/AuthContext";
import { useData } from "../contexts/DataContext";
import { useOrganizations } from "../contexts/OrganizationContext";
import { DateTile } from "./Common";
import { OrganizationLogo } from "./OrganizationParts";

const categoryPhotos: Partial<Record<string, string>> = {
  Technology: "/images/tech.jpg",
  "Arts & Culture": "/images/culture.jpg",
  Sports: "/images/sports.jpg",
  Community: "/images/community.jpg",
};

export default function EventCard({
  event: e,
  list = false,
  navigationState,
  onOpen,
}: {
  event: CampusEvent;
  list?: boolean;
  navigationState?: { eventListSearch: string; fromEventList: boolean };
  onOpen: (linkId: string) => void;
}) {
  const { profile } = useAuth();
  const { registrations } = useData();
  const { organizations, following } = useOrganizations();
  const org = organizations.find((o) => o.id === e.organization_id);
  const [failedBanner, setFailedBanner] = useState<string>();
  const registration = registrations.find(
    (r) =>
      r.event_id === e.id &&
      r.user_id === profile?.id &&
      r.status !== "cancelled",
  );
  const walkIn = e.registration_required === false;
  const seats = Math.max(0, e.capacity - (e.filled ?? 0));
  let status = seats === 1 ? "1 seat left" : seats + " seats left";
  if (walkIn) status = "Walk-in";
  else if (registration?.status === "registered") status = "You’re registered";
  else if (registration?.status === "waitlisted")
    status = "You’re on the waitlist";
  else if (isClosed(e)) status = "Registration closed";
  else if (seats === 0) status = "Waitlist available";

  const defaultBanner = categoryPhotos[e.category] ?? "/images/campus.jpg";
  const customBanner = e.banner_url?.trim();
  const banner =
    customBanner && customBanner !== failedBanner ? customBanner : defaultBanner;
  const linkId = "event-link-" + e.id;
  return (
    <article className={"event-card " + (list ? "event-card-list" : "")}>
      <div className="event-card-media">
        <img
          key={banner}
          className="event-image"
          src={banner}
          alt=""
          loading="lazy"
          decoding="async"
          onError={
            banner !== defaultBanner ? () => setFailedBanner(banner) : undefined
          }
        />
        <div className="event-card-date" aria-hidden="true">
          <DateTile value={e.start_time} />
        </div>
      </div>
      <div className="event-card-content">
        <div className="event-card-lead">
          <h2 className="event-title">{e.title}</h2>
          <div className="event-card-facts">
            <div className="event-meta">
              <CalendarDays size={16} aria-hidden="true" />
              <time dateTime={e.start_time}>
                {dateLabel(e.start_time, {
                  month: "short",
                  day: "numeric",
                  weekday: "short",
                })}
                <span className="meta-dot">·</span>
                {timeLabel(e.start_time)}
                {walkIn && (
                  <>
                    –
                    {dateLabel(e.end_time, {
                      ...(dateLabel(e.start_time) !== dateLabel(e.end_time) && {
                        month: "short",
                        day: "numeric",
                      }),
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </>
                )}
              </time>
            </div>
            <div className="event-meta">
              <MapPin size={16} aria-hidden="true" />
              <span>{e.venue}</span>
            </div>
          </div>
        </div>
        <div className="event-card-context">
          <span
            className={
              "category-badge category-" +
              e.category.split(" ")[0].toLowerCase()
            }
          >
            {e.category}
          </span>
          <span className="event-org">
            <OrganizationLogo
              organization={org ?? { name: e.organization, logo_url: "" }}
              size="small"
            />
            <span>{e.organization}</span>
            {following(e.organization_id) && (
              <span className="following-tag">Following</span>
            )}
          </span>
        </div>
        <div className="event-card-bottom">
          <span className="slots">
            <Users size={16} aria-hidden="true" /> {status}
          </span>
          <Link
            id={linkId}
            to={"/events/" + e.id}
            state={navigationState}
            onClick={() => onOpen(linkId)}
            className="button event-cta"
          >
            View event<span className="sr-only">: {e.title}</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
