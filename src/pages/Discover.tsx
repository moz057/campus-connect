import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigationType,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowRight,
  Search,
  SlidersHorizontal,
  LayoutGrid,
  List,
  X,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Heart,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useData } from "../contexts/DataContext";
import { useOrganizations } from "../contexts/OrganizationContext";
import { categories } from "../lib/types";
import { dateLabel, dayBucket, isClosed } from "../lib/utils";
import EventCard from "../components/EventCard";
import { Empty, Loading } from "../components/Common";
type ListPosition = {
  scrollY: number;
  linkId: string;
  view: "grid" | "list";
  limit: number;
};

const listPositions = new Map<string, ListPosition>();

export default function Discover() {
  const { demo } = useAuth();
  const { events, loading, error, refresh } = useData();
  const { follows, following } = useOrganizations();
  const { profile } = useAuth();
  const followsAny = Boolean(
    profile && follows.some((f) => f.student_id === profile.id),
  );
  const [params, setParams] = useSearchParams();
  const { key, search } = useLocation();
  const navigationType = useNavigationType();
  const pendingReturn = useRef(
    navigationType === "POP" ? listPositions.get(key) : undefined,
  );
  const previousSearch = useRef(search);
  const [filters, setFilters] = useState(false);
  const [view, setView] = useState<"grid" | "list">(
    pendingReturn.current?.view ?? "grid",
  );
  const [limit, setLimit] = useState(pendingReturn.current?.limit ?? 6);
  const searchInput = useRef<HTMLInputElement>(null);
  const eventResults = useRef<HTMLDivElement>(null);
  const q = params.get("q") || "",
    category = params.get("category") || "",
    organization = params.get("organization") || "",
    date = params.get("date") || "",
    availability = params.get("availability") || "",
    followed = followsAny && params.get("following") === "1";
  const previousCategory = useRef(category);
  const [month, setMonth] = useState(new Date());

  useLayoutEffect(() => {
    if (previousCategory.current === category) return;
    previousCategory.current = category;
    if (!window.matchMedia?.("(prefers-reduced-motion: no-preference)")?.matches)
      return;

    const animation = eventResults.current?.animate?.(
      [{ opacity: 0.82 }, { opacity: 1 }],
      { duration: 160, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [category]);

  function filter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key === "q" });
    setLimit(6);
  }
  function clearFilters() {
    setParams({});
    setLimit(6);
    searchInput.current?.focus();
  }
  useLayoutEffect(() => {
    if (search !== previousSearch.current) {
      previousSearch.current = search;
      pendingReturn.current = undefined;
      setLimit(6);
    }
    if (loading || !pendingReturn.current) return;

    const position = pendingReturn.current;
    const frame = requestAnimationFrame(() => {
      pendingReturn.current = undefined;
      document.getElementById(position.linkId)?.focus({ preventScroll: true });
      window.scrollTo({ top: position.scrollY, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, search]);
  const upcoming = events
    .filter(
      (e) => !e.cancelled_at && new Date(e.end_time).getTime() >= Date.now(),
    )
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  const filtered = useMemo(
    () =>
      upcoming.filter(
        (e) =>
          (!q ||
            (e.title + " " + e.description + " " + e.organization)
              .toLowerCase()
              .includes(q.toLowerCase())) &&
          (!category || e.category === category) &&
          (!followed || following(e.organization_id)) &&
          (!organization ||
            e.organization
              .toLowerCase()
              .includes(organization.toLowerCase())) &&
          (!date ||
            dateLabel(e.start_time, {
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }) ===
              dateLabel(date + "T12:00:00+08:00", {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
              })) &&
          (!availability ||
            (e.registration_required === false
              ? availability === "walk-in"
              : (availability === "open" &&
                  !isClosed(e) &&
                  (e.filled || 0) < e.capacity) ||
                (availability === "full" && (e.filled || 0) >= e.capacity) ||
                (availability === "waitlist" &&
                  !isClosed(e) &&
                  (e.filled || 0) >= e.capacity))),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [upcoming, q, category, organization, date, availability, followed],
  );
  const hasFilters = Boolean(
    q || category || organization || date || availability || followed,
  );
  const groups = filtered
    .slice(0, limit)
    .reduce<{ label: string; items: typeof filtered }[]>((list, e) => {
      const label = dayBucket(e.start_time);
      const last = list[list.length - 1];
      if (last?.label === label) last.items.push(e);
      else list.push({ label, items: [e] });
      return list;
    }, []);
  const discoveryState = {
    eventListSearch: params.toString(),
    fromEventList: true,
  };
  function rememberPosition(linkId: string) {
    if (listPositions.size >= 30 && !listPositions.has(key)) {
      const oldest = listPositions.keys().next().value;
      if (oldest !== undefined) listPositions.delete(oldest);
    }
    listPositions.set(key, { scrollY: window.scrollY, linkId, view, limit });
  }
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = new Date();
  return (
    <>
      <div className="welcome-row discover-welcome">
        <div>
          <h1>Upcoming events</h1>
          {demo && (
            <p className="demo-discovery-note">
              Demo mode · Sample events and registrations
            </p>
          )}
        </div>
        <Link to="/calendar" className="text-link discover-calendar-link">
          <CalendarDays size={18} aria-hidden="true" /> Calendar
        </Link>
      </div>
      <div className="discover-layout">
        <div className="discover-main">
          <section className="campus-hero discover-promo">
            <div className="hero-image" />
            <div className="hero-text">
              <h2>Talks, games and gatherings across USC</h2>
            </div>
          </section>
          <section id="upcoming-events" className="events-section">
            <div className="event-search-row">
              <div className="search-box">
                <Search size={18} />
                <input
                  ref={searchInput}
                  aria-label="Search events"
                  placeholder="Search campus events"
                  value={q}
                  onChange={(e) => filter("q", e.target.value)}
                />
                {q && (
                  <button
                    className="icon-button"
                    aria-label="Clear search"
                    onClick={() => {
                      filter("q", "");
                      searchInput.current?.focus();
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <button
                className={
                  "button filter-button " + (filters ? "selected" : "")
                }
                onClick={() => setFilters(!filters)}
                aria-expanded={filters}
              >
                <SlidersHorizontal size={16} />
                Filters{(date || organization || availability) && <i />}
              </button>
              {followsAny && (
                <button
                  type="button"
                  className={
                    "button filter-button following-filter " +
                    (followed ? "selected" : "")
                  }
                  aria-pressed={followed}
                  onClick={() => filter("following", followed ? "" : "1")}
                >
                  <Heart size={16} aria-hidden="true" />
                  Following
                </button>
              )}
              <div className="view-toggle">
                <button
                  aria-label="Grid view"
                  aria-pressed={view === "grid"}
                  className={view === "grid" ? "selected" : ""}
                  onClick={() => setView("grid")}
                >
                  <LayoutGrid size={17} />
                </button>
                <button
                  aria-label="List view"
                  aria-pressed={view === "list"}
                  className={view === "list" ? "selected" : ""}
                  onClick={() => setView("list")}
                >
                  <List size={18} />
                </button>
              </div>
            </div>
            {filters && (
              <div className="filter-panel">
                <label>
                  Date
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => filter("date", e.target.value)}
                  />
                </label>
                <label>
                  Organization
                  <select
                    value={organization}
                    onChange={(e) => filter("organization", e.target.value)}
                  >
                    <option value="">All organizations</option>
                    {[...new Set(events.map((e) => e.organization))].map(
                      (o) => (
                        <option key={o}>{o}</option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Availability
                  <select
                    value={availability}
                    onChange={(e) => filter("availability", e.target.value)}
                  >
                    <option value="">Any availability</option>
                    <option value="walk-in">Walk-in events</option>
                    <option value="open">Slots available</option>
                    <option value="full">Full events</option>
                    <option value="waitlist">Waitlist available</option>
                  </select>
                </label>
                <button className="text-link" onClick={() => setParams({})}>
                  Reset filters
                </button>
              </div>
            )}
            <div
              className="category-tabs"
              role="group"
              aria-label="Event category"
            >
              {["", ...categories].map((value) => {
                const selected = category === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    className={selected ? "selected" : ""}
                    onClick={() => filter("category", value)}
                  >
                    {value || "All events"}
                  </button>
                );
              })}
            </div>
            <div className="results-label">
              <span role="status" aria-live="polite" aria-atomic="true">
                {!loading &&
                  !error &&
                  `${filtered.length} matching event${filtered.length === 1 ? "" : "s"}`}
              </span>
              {hasFilters && (
                <button type="button" onClick={clearFilters}>
                  Clear all <X size={12} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="event-results" ref={eventResults}>
              {loading ? (
                <Loading />
              ) : error ? (
                <div className="error-message">
                  {error}
                  <button onClick={() => void refresh()}>Try again</button>
                </div>
              ) : filtered.length ? (
                <>
                  {groups.map((group) => (
                    <section
                      key={group.label}
                      className={
                        "event-day-group" +
                        (group.label === "Today" ? " is-today" : "")
                      }
                      aria-label={group.label}
                    >
                      <h2 className="event-day-heading">
                        <span>{group.label}</span>
                        <small>
                          {group.label === "Today" || group.label === "Tomorrow"
                            ? dateLabel(group.items[0].start_time, {
                                weekday: "long",
                                month: "short",
                                day: "numeric",
                              })
                            : group.items.length +
                              (group.items.length === 1 ? " event" : " events")}
                        </small>
                      </h2>
                      <div
                        className={view === "grid" ? "event-grid" : "event-list"}
                      >
                        {group.items.map((e) => (
                          <EventCard
                            key={e.id}
                            event={e}
                            list={view === "list"}
                            navigationState={discoveryState}
                            onOpen={rememberPosition}
                          />
                        ))}
                      </div>
                    </section>
                  ))}
                  {filtered.length > limit ? (
                    <button
                      className="button load-more"
                      onClick={() => setLimit((n) => n + 6)}
                    >
                      Show more events <ArrowRight size={16} />
                    </button>
                  ) : null}
                </>
              ) : (
                <Empty
                  title="No events found"
                  body="Try another search or clear the filters."
                  action={
                    <button className="button primary" onClick={clearFilters}>
                      Clear filters
                    </button>
                  }
                />
              )}
            </div>
          </section>
        </div>
        <aside className="discovery-rail">
          <section className="mini-calendar panel">
            <div className="rail-heading">
              <h3>
                {month.toLocaleDateString("en", {
                  month: "long",
                  year: "numeric",
                })}
              </h3>
              <div>
                <button
                  aria-label="Previous month"
                  onClick={() =>
                    setMonth(
                      new Date(month.getFullYear(), month.getMonth() - 1, 1),
                    )
                  }
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  aria-label="Next month"
                  onClick={() =>
                    setMonth(
                      new Date(month.getFullYear(), month.getMonth() + 1, 1),
                    )
                  }
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
            <div className="mini-calendar-grid">
              {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                <span className="mini-day-name" key={"day" + i}>
                  {d}
                </span>
              ))}
              {Array.from({ length: firstDay }, (_, i) => (
                <span key={"blank" + i} />
              ))}
              {Array.from({ length: days }, (_, i) => {
                const d = i + 1,
                  iso =
                    month.getFullYear() +
                    "-" +
                    String(month.getMonth() + 1).padStart(2, "0") +
                    "-" +
                    String(d).padStart(2, "0");
                const eventDay = upcoming.some(
                  (e) =>
                    dateLabel(e.start_time, {
                      day: "numeric",
                      month: "numeric",
                      year: "numeric",
                    }) ===
                    dateLabel(iso + "T12:00:00+08:00", {
                      day: "numeric",
                      month: "numeric",
                      year: "numeric",
                    }),
                );
                return (
                  <button
                    key={d}
                    onClick={() => filter("date", date === iso ? "" : iso)}
                    aria-label={"Events on " + iso}
                    className={
                      (d === today.getDate() &&
                      month.getMonth() === today.getMonth() &&
                      month.getFullYear() === today.getFullYear()
                        ? "today "
                        : "") +
                      (date === iso ? "chosen " : "") +
                      (eventDay ? "has-event" : "")
                    }
                  >
                    {d}
                    {eventDay && <i />}
                  </button>
                );
              })}
            </div>
            <div className="calendar-key">
              <i /> Upcoming event{" "}
              <span>
                <i /> Today
              </span>
            </div>
            <Link to="/calendar" className="calendar-full-link">
              Open full calendar <ArrowRight size={14} />
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}
