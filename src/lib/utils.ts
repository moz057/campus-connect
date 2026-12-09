import type { CampusEvent } from "./types";
export const campusZone = "Asia/Manila";
export const dateLabel = (
  value: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) =>
  new Intl.DateTimeFormat("en-US", { timeZone: campusZone, ...options }).format(
    new Date(value),
  );
export const timeLabel = (value: string) =>
  dateLabel(value, { hour: "numeric", minute: "2-digit" });
export const isClosed = (e: CampusEvent) =>
  Boolean(e.cancelled_at) ||
  new Date(e.registration_deadline).getTime() <= Date.now();
export const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join("");
export function parseRegistrationFormUrl(value: string | null | undefined) {
  if (
    !value ||
    value.length > 2048 ||
    !/^https?:\/\/[^\s/?#]+[^\s]*$/i.test(value)
  )
    return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}
export function validateEvent(e: Partial<CampusEvent>): string | null {
  if (!e.title || e.title.trim().length < 3)
    return "Enter an event title with at least 3 characters.";
  if (!e.description || e.description.trim().length < 10)
    return "Describe the event in at least 10 characters.";
  if (!e.venue?.trim() || !e.organization?.trim())
    return "Venue and organizing group are required.";
  if (
    !e.start_time ||
    !e.end_time ||
    !Number.isFinite(Date.parse(e.start_time)) ||
    !Number.isFinite(Date.parse(e.end_time))
  )
    return "Enter valid event dates and times.";
  if (!e.id && new Date(e.start_time).getTime() <= Date.now())
    return "The event must start in the future.";
  if (new Date(e.end_time) <= new Date(e.start_time))
    return "End time must be after start time.";
  if (e.registration_required === false) return null;
  const formUrl = e.registration_form_url?.trim();
  if (e.registration_form_required && !formUrl)
    return "Add a form link before requiring it for registration.";
  if (formUrl && !parseRegistrationFormUrl(formUrl))
    return "Enter a valid HTTP or HTTPS form link.";
  if (
    !e.registration_deadline ||
    !Number.isFinite(Date.parse(e.registration_deadline))
  )
    return "Enter a valid registration deadline.";
  if (new Date(e.registration_deadline) > new Date(e.start_time))
    return "Registration must close before the event starts.";
  if (
    !Number.isInteger(e.capacity) ||
    (e.capacity ?? 0) < 1 ||
    (e.capacity ?? 0) > 100000
  )
    return "Capacity must be a whole number between 1 and 100,000.";
  return null;
}
// Spreadsheet formula injection is neutralized for names/titles supplied by users.
export function csvCell(value: unknown) {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export function downloadCSV(name: string, rows: unknown[][]) {
  const blob = new Blob(
    ["\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8;" },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function localInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
// Calendar export. Times are written in UTC so every calendar app places them correctly.
function calendarStamp(iso: string) {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}
function eventUrl(e: CampusEvent, origin = window.location.origin) {
  return origin + "/events/" + e.id;
}
export function googleCalendarUrl(e: CampusEvent, origin?: string) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: calendarStamp(e.start_time) + "/" + calendarStamp(e.end_time),
    details: e.description.slice(0, 1200) + "\n\n" + eventUrl(e, origin),
    location: e.venue,
    ctz: campusZone,
  });
  return "https://calendar.google.com/calendar/render?" + params.toString();
}
const icsText = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
export function eventIcs(e: CampusEvent, origin?: string, now = new Date()) {
  const url = eventUrl(e, origin);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CampusConnect//University of San Carlos//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    "UID:" + e.id + "@campusconnect",
    "DTSTAMP:" + calendarStamp(now.toISOString()),
    "DTSTART:" + calendarStamp(e.start_time),
    "DTEND:" + calendarStamp(e.end_time),
    "SUMMARY:" + icsText(e.title),
    "LOCATION:" + icsText(e.venue),
    "DESCRIPTION:" + icsText(e.description.slice(0, 1200) + "\n\n" + url),
    "URL:" + url,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    "DESCRIPTION:" + icsText(e.title),
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
export function downloadIcs(e: CampusEvent) {
  const blob = new Blob([eventIcs(e)], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    (e.title
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-") || "event") + ".ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Opens the phone's share sheet (Messenger, etc.) when available, otherwise copies the link. */
export async function shareEvent(e: CampusEvent): Promise<"shared" | "copied"> {
  const url = eventUrl(e);
  const text =
    e.title + " · " + dateLabel(e.start_time) + ", " + timeLabel(e.start_time);
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: e.title, text, url });
      return "shared";
    } catch (err) {
      if ((err as Error).name === "AbortError") return "shared";
    }
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
/** Groups dates relative to today in Philippine time: Today, Tomorrow, This week, Next week, Later. */
export function dayBucket(iso: string, now = new Date()) {
  const key = (d: Date) =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: campusZone }).format(d);
  const day = (k: string) => Date.parse(k + "T00:00:00Z") / 86400000;
  const today = day(key(now));
  const target = day(key(new Date(iso)));
  const diff = target - today;
  const weekday = new Date(key(now) + "T00:00:00Z").getUTCDay();
  const toSunday = (7 - weekday) % 7;
  if (diff <= 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff <= toSunday) return "This week";
  if (diff <= toSunday + 7) return "Next week";
  return "Later";
}
export const eventHours = (e: CampusEvent) =>
  Math.max(0, (Date.parse(e.end_time) - Date.parse(e.start_time)) / 3600000);
