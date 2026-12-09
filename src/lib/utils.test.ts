import { describe, it, expect } from "vitest";
import { csvCell, validateEvent } from "./utils";
const valid = {
  title: "Campus Meetup",
  description: "A welcoming campus experience.",
  venue: "Talamban",
  organization: "USC",
  capacity: 50,
  start_time: "2099-10-20T09:00:00+08:00",
  end_time: "2099-10-20T12:00:00+08:00",
  registration_deadline: "2099-10-19T23:00:00+08:00",
};
describe("event validation", () => {
  it("accepts a valid event", () => expect(validateEvent(valid)).toBeNull());
  it("rejects inverted event times", () =>
    expect(
      validateEvent({ ...valid, end_time: "2099-10-20T08:00:00+08:00" }),
    ).toContain("End time"));
  it("rejects late registration deadlines", () =>
    expect(
      validateEvent({
        ...valid,
        registration_deadline: "2099-10-21T08:00:00+08:00",
      }),
    ).toContain("Registration"));
  it("rejects fractional capacity", () =>
    expect(validateEvent({ ...valid, capacity: 1.5 })).toContain(
      "whole number",
    ));
});
describe("CSV safety", () => {
  it("escapes embedded quotes and newlines", () =>
    expect(csvCell('Alex "A"\nRivera')).toBe('"Alex ""A""\nRivera"'));
  it("neutralizes spreadsheet formulas", () =>
    expect(csvCell('=HYPERLINK("https://bad")')).toBe(
      '"\'=HYPERLINK(""https://bad"")"',
    ));
});
import { dayBucket, eventIcs, googleCalendarUrl } from "./utils";
import type { CampusEvent } from "./types";
const calendarEvent = {
  ...valid,
  id: "abc",
  category: "Academic",
  banner_url: "",
  created_by: null,
  created_at: "2099-10-01T00:00:00Z",
  title: "Talk; with, commas",
  description: "Line one\nLine two",
} as CampusEvent;
describe("calendar export", () => {
  it("writes a valid UTC event with escaped text and a reminder", () => {
    const ics = eventIcs(calendarEvent, "https://cc.test", new Date(0));
    expect(ics).toContain("DTSTART:20991020T010000Z");
    expect(ics).toContain("DTEND:20991020T040000Z");
    expect(ics).toContain("SUMMARY:Talk\\; with\\, commas");
    expect(ics).toContain("Line one\\nLine two");
    expect(ics).toContain("URL:https://cc.test/events/abc");
    expect(ics).toContain("TRIGGER:-PT1H");
    expect(ics.split("\r\n")[0]).toBe("BEGIN:VCALENDAR");
  });
  it("builds a Google Calendar link", () => {
    const url = new URL(googleCalendarUrl(calendarEvent, "https://cc.test"));
    expect(url.searchParams.get("dates")).toBe(
      "20991020T010000Z/20991020T040000Z",
    );
    expect(url.searchParams.get("location")).toBe("Talamban");
  });
});
describe("discover day groups", () => {
  // Wednesday 9 December 2026, 10 AM in Manila
  const now = new Date("2026-12-09T10:00:00+08:00");
  const at = (day: string) => day + "T18:00:00+08:00";
  it.each([
    [at("2026-12-09"), "Today"],
    [at("2026-12-10"), "Tomorrow"],
    [at("2026-12-13"), "This week"],
    [at("2026-12-14"), "Next week"],
    [at("2026-12-20"), "Next week"],
    [at("2026-12-21"), "Later"],
    ["2026-12-09T23:30:00+08:00", "Today"],
  ])("puts %s under %s", (iso, label) =>
    expect(dayBucket(iso, now)).toBe(label),
  );
});
