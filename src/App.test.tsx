// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import App from "./App";
import { demoEvents } from "./data/demo";

vi.mock("./lib/supabase", () => ({ configured: false, supabase: null }));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/events");
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
describe("email confirmation redirects", () => {
  it.each([
    "/login#error=access_denied&error_code=otp_expired",
    "/auth/callback#error=access_denied&error_code=otp_expired",
    "/auth/callback?error=access_denied&error_code=otp_expired",
  ])("shows recovery guidance and cleans %s", async (url) => {
    window.history.replaceState({}, "", url);
    render(<App />);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "This confirmation link has expired or has already been used.",
    );
    expect(window.location.pathname).toBe("/login");
    expect(window.location.search + window.location.hash).toBe("");
  });
});

describe("student workflows in the browser demo", () => {
  it("opens account options before editing a profile or logging out", async () => {
    render(<App />);
    const account = screen.getByRole("button", { name: "Account options" });
    fireEvent.click(account);
    expect(window.location.pathname).toBe("/events");
    expect(account.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(account, { key: "Escape" });
    expect(screen.queryByRole("link", { name: "Edit profile" })).toBeNull();
    expect(document.activeElement).toBe(account);
    fireEvent.click(account);
    fireEvent.click(screen.getByRole("link", { name: "Edit profile" }));
    await screen.findByLabelText("Full name");
    expect(window.location.pathname).toBe("/profile");

    fireEvent.click(screen.getByRole("button", { name: "Account options" }));
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(
      await screen.findByRole("heading", { name: "Log in to CampusConnect" }),
    ).toBeTruthy();
    expect(window.location.pathname).toBe("/login");
  });

  it.each(["/", "/events", "/events/"])(
    "keeps one event search on %s",
    (path) => {
      window.history.replaceState({}, "", path);
      render(<App />);
      expect(screen.getByRole("textbox", { name: "Search events" })).toBeTruthy();
      expect(
        screen.queryByRole("textbox", { name: "Search campus events" }),
      ).toBeNull();
    },
  );

  it("searches and filters upcoming events", async () => {
    render(<App />);
    expect(
      screen.getByRole("heading", { name: "Upcoming events" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Demo mode · Sample events and registrations"),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search events"), {
      target: { value: "basketball" },
    });
    expect(
      screen.getByRole("link", { name: "View event: " + demoEvents[2].title }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", {
        name: "View event: " + demoEvents[0].title,
      }),
    ).toBeNull();
    fireEvent.change(screen.getByLabelText("Search events"), {
      target: { value: "unfindable event" },
    });
    expect(
      screen.getByRole("heading", { name: "No events found" }),
    ).toBeTruthy();
    expect(screen.getByText("0 matching events").getAttribute("role")).toBe(
      "status",
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "Search events" }),
    );
    expect(
      screen.getByRole("link", { name: "View event: " + demoEvents[0].title }),
    ).toBeTruthy();
  });

  it("restores the discovery query and category after viewing an event", async () => {
    render(<App />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search events" }), {
      target: { value: "Tech Summit" },
    });
    const technology = screen.getByRole("button", { name: "Technology" });
    fireEvent.click(technology);
    expect(technology.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("1 matching event").getAttribute("aria-live")).toBe(
      "polite",
    );
    fireEvent.click(
      screen.getByRole("link", { name: "View event: " + demoEvents[0].title }),
    );
    const detailHeading = await screen.findByRole("heading", {
      name: demoEvents[0].title,
      level: 1,
    });
    expect(document.activeElement).toBe(detailHeading);
    fireEvent.click(screen.getByRole("link", { name: "Back to events" }));
    await waitFor(() => expect(window.location.pathname).toBe("/events"));
    const filters = new URLSearchParams(window.location.search);
    expect(filters.get("q")).toBe("Tech Summit");
    expect(filters.get("category")).toBe("Technology");
    expect(
      (
        await screen.findByRole<HTMLInputElement>("textbox", {
          name: "Search events",
        })
      ).value,
    ).toBe("Tech Summit");
    expect(
      screen
        .getByRole("button", { name: "Technology" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("returns keyboard focus to the opener when the mobile drawer closes", async () => {
    render(<App />);
    const opener = screen.getByRole("button", { name: "Open navigation" });
    fireEvent.click(opener);
    const close = screen.getByRole("button", { name: "Close navigation" });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(opener.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("registers, generates a QR ticket and cancels a registration", async () => {
    window.history.replaceState({}, "", "/events/event-1");
    render(<App />);
    const register = await screen.findByRole("button", {
      name: "Register for event",
    });
    const notice = screen.getByText(
      "Demo mode. Registrations are saved only in this browser.",
    );
    expect(register.getAttribute("aria-describedby")).toBe(notice.id);
    expect(
      screen.getByRole("link", { name: "Back to events" }).getAttribute("href"),
    ).toBe("/events");
    fireEvent.click(register);
    fireEvent.click(
      await screen.findByRole("button", { name: "View my QR ticket" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      dialog.querySelector('svg[role="img"], .ticket-qr svg'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close ticket" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Cancel registration" }),
    );
    expect(
      await screen.findByRole("button", { name: "Register for event" }),
    ).toBeTruthy();
  });
  it("waitlists a full event without creating a confirmed ticket", async () => {
    window.history.replaceState({}, "", "/events/event-4");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Join the waitlist" }),
    );
    expect(await screen.findByText("You’re on the waitlist.")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "View my QR ticket" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Leave waitlist" }));
    expect(
      await screen.findByRole("button", { name: "Join the waitlist" }),
    ).toBeTruthy();
  });

  it("cancels a registration from My registrations", async () => {
    window.history.replaceState({}, "", "/events/event-1");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Register for event" }),
    );
    await screen.findByRole("button", { name: "View my QR ticket" });
    cleanup();
    window.history.replaceState({}, "", "/registrations");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull(),
    );
  });

  it("publishes a walk-in stall without registration fields or actions", async () => {
    window.history.replaceState({}, "", "/login");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Organizer/ }));
    cleanup();

    window.history.replaceState({}, "", "/admin/events/new");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("Event title"), {
      target: { value: "Technology Circle Info Stall" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Drop by and meet the organization." },
    });
    fireEvent.change(screen.getByLabelText("Venue"), {
      target: { value: "Student Center lobby" },
    });
    fireEvent.change(
      screen.getByRole("combobox", { name: /Attendance type/ }),
      {
        target: { value: "walk-in" },
      },
    );
    expect(screen.queryByLabelText(/Registration limit/)).toBeNull();
    expect(screen.queryByLabelText(/Registration deadline/)).toBeNull();
    expect(screen.queryByLabelText(/Registration form link/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Publish event" }));

    expect(
      await screen.findByRole("heading", { name: "Walk-in event" }),
    ).toBeTruthy();
    expect(screen.getByText(/No registration required/)).toBeTruthy();
    expect(screen.getAllByText("Student Center lobby").length).toBeGreaterThan(
      0,
    );
    expect(
      screen.queryByRole("button", { name: "Register for event" }),
    ).toBeNull();
    expect(
      screen
        .queryByRole("link", { name: /Manage attendance/ })
        ?.getAttribute("href"),
    ).toBe("/admin/attendance");
    cleanup();

    window.history.replaceState({}, "", "/events?availability=walk-in");
    render(<App />);
    expect(await screen.findByText("1 matching event")).toBeTruthy();
    expect(
      screen.getByRole("link", {
        name: "View event: Technology Circle Info Stall",
      }),
    ).toBeTruthy();
  });

  it("gives a waitlisted demo student a QR ticket when the registration limit increases", async () => {
    window.history.replaceState({}, "", "/events/event-4");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Join the waitlist" }),
    );
    expect(await screen.findByText("You’re on the waitlist.")).toBeTruthy();
    cleanup();

    window.history.replaceState({}, "", "/login");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Organizer/ }));
    cleanup();
    window.history.replaceState({}, "", "/admin/events/event-4/edit");
    render(<App />);
    fireEvent.change(await screen.findByLabelText(/Registration limit/), {
      target: { value: 87 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    await waitFor(() =>
      expect(window.location.pathname).toBe("/events/event-4"),
    );
    const saved = JSON.parse(localStorage.getItem("cc-data-v1")!);
    expect(
      saved.events.find((event: { id: string }) => event.id === "event-4"),
    ).toMatchObject({ capacity: 87, filled: 87, waitlisted: 0 });
    expect(
      saved.registrations.find(
        (reg: { event_id: string; user_id: string }) =>
          reg.event_id === "event-4" && reg.user_id === "demo-student",
      )?.status,
    ).toBe("registered");
    cleanup();

    window.history.replaceState({}, "", "/login");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Discover & register/ }),
    );
    cleanup();
    window.history.replaceState({}, "", "/events/event-4");
    render(<App />);
    expect(
      await screen.findByRole("button", { name: "View my QR ticket" }),
    ).toBeTruthy();
    cleanup();

    window.history.replaceState({}, "", "/notifications");
    render(<App />);
    expect(
      await screen.findByRole("link", { name: "A seat opened for you" }),
    ).toBeTruthy();
  });

  it("keeps students out of organizer routes", async () => {
    window.history.replaceState({}, "", "/admin");
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "An organizer space" }),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Create an event" })).toBeNull();
  });
  it("saves profile edits", async () => {
    window.history.replaceState({}, "", "/profile");
    render(<App />);
    fireEvent.change(await screen.findByLabelText("Full name"), {
      target: { value: "Taylor Student" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem("cc-session")!).full_name).toBe(
        "Taylor Student",
      ),
    );
  });
});
describe("organizer demo workflow", () => {
  it("lets a student request membership and a student leader approve it", async () => {
    window.history.replaceState({}, "", "/organizations");
    render(<App />);
    const directoryDetails = await screen.findByRole("link", {
      name: "View details for Computer and Information Sciences Council",
    });
    fireEvent.click(directoryDetails);
    const upcoming = await screen.findByRole("region", {
      name: "Upcoming events",
    });
    fireEvent.click(
      within(upcoming).getAllByRole("link", {
        name: /View event/,
      })[0],
    );
    const details = await screen.findByRole("region", {
      name: "Event details",
    });
    expect(within(details).getByText("Venue")).toBeTruthy();
    expect(within(details).getByText("Starts")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Organizations" }));
    const councilDetails = await screen.findByRole("link", {
      name: "View details for Computer and Information Sciences Council",
    });
    const councilCard = councilDetails.closest("article")!;
    fireEvent.click(
      within(councilCard).getByRole("button", { name: "Request to join" }),
    );
    expect(await screen.findByText("Membership request pending")).toBeTruthy();

    cleanup();
    window.history.replaceState({}, "", "/login");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Student Leader/ }),
    );
    fireEvent.click(await screen.findByRole("link", { name: "Leadership" }));
    expect(
      await screen.findByRole("heading", { name: "Alex Rivera" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Approve membership" }));
    expect(
      await screen.findByText("No pending membership requests."),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: /Demo Student Leader/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: /Discover & register/ }),
    );
    cleanup();
    window.history.replaceState({}, "", "/profile");
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "My organizations" }),
    ).toBeTruthy();
    expect(
      await screen.findByRole("link", {
        name: "Computer and Information Sciences Council",
      }),
    ).toBeTruthy();
    expect(
      screen.queryByPlaceholderText("Your student organization (optional)"),
    ).toBeNull();
  });

  it("nominates within the leader's organization and shows the admin decision to the nominee", async () => {
    window.history.replaceState({}, "", "/login");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Student Leader/ }),
    );
    const scope = await screen.findByRole("combobox", { name: "Organization" });
    expect(
      Array.from((scope as HTMLSelectElement).options).map(
        (option) => option.value,
      ),
    ).toEqual(["cis", "sports"]);
    expect(
      screen.queryByRole("link", { name: "Manage organizations" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Leadership" }));
    fireEvent.change(
      await screen.findByLabelText("Find a registered student"),
      { target: { value: "Alex Rivera" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Search students" }));
    fireEvent.change(await screen.findByLabelText("Student"), {
      target: { value: "demo-student" },
    });
    fireEvent.change(screen.getByLabelText("Position"), {
      target: { value: "Secretary" },
    });
    fireEvent.change(screen.getByLabelText("Term end"), {
      target: {
        value: new Date(Date.now() + 30 * 86_400_000)
          .toISOString()
          .slice(0, 10),
      },
    });
    fireEvent.change(
      screen.getByLabelText("Why are you nominating this student?"),
      { target: { value: "Experienced campus volunteer." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Submit nomination" }));
    expect(await screen.findByText("pending", { exact: true })).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: /Demo Student Leader/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Organizer/ }));
    fireEvent.click(screen.getByRole("link", { name: "Manage organizations" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Nomination review" }),
    );
    fireEvent.change(screen.getByLabelText(/Decision reason/), {
      target: { value: "Verified by Student Affairs." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByText("approved", { exact: true })).toBeTruthy();

    fireEvent.click(
      screen.getByRole("link", { name: /Demo University Admin/ }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Discover & register/ }),
    );
    fireEvent.click(screen.getByRole("link", { name: /unread notifications/ }));
    expect(
      await screen.findByRole("link", {
        name: "Leadership nomination approved",
      }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /0 unread/ })).toBeTruthy(),
    );
    cleanup();
    render(<App />);
    expect(await screen.findByRole("link", { name: /0 unread/ })).toBeTruthy();
  });

  it("lets a student leader add an optional form and require confirmation before registration", async () => {
    const url = "https://forms.gle/campus-event";
    window.history.replaceState({}, "", "/login");
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Student Leader/ }),
    );
    fireEvent.click(
      await screen.findByRole("link", { name: "Create an event" }),
    );
    fireEvent.change(await screen.findByLabelText("Event title"), {
      target: { value: "Campus form meetup" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "A campus event with an external form." },
    });
    fireEvent.change(screen.getByLabelText("Venue"), {
      target: { value: "Campus garden" },
    });
    fireEvent.change(screen.getByLabelText(/Registration form link/), {
      target: { value: url },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publish event" }));
    expect(
      (
        await screen.findByRole("link", { name: "Open optional form" })
      ).getAttribute("href"),
    ).toBe(url);
    expect(
      (
        screen.getByRole("button", {
          name: "Register for event",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);

    fireEvent.click(screen.getByRole("link", { name: "Edit event" }));
    fireEvent.click(
      await screen.findByRole("checkbox", {
        name: /Require students to confirm/,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    await screen.findByRole("link", { name: "Open required form" });
    const eventPath = window.location.pathname;

    fireEvent.click(screen.getByRole("link", { name: /Demo Student Leader/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: /Discover & register/ }),
    );
    cleanup();
    window.history.replaceState({}, "", eventPath);
    render(<App />);

    const register = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Register for event",
    });
    expect(register.disabled).toBe(true);
    fireEvent.click(
      screen.getByRole("checkbox", { name: "I submitted the event form" }),
    );
    expect(register.disabled).toBe(false);
    fireEvent.click(register);
    expect(
      await screen.findByRole("button", { name: "View my QR ticket" }),
    ).toBeTruthy();
  });

  it("switches demo roles and creates, edits and deletes an event", async () => {
    window.history.replaceState({}, "", "/login");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /Organizer/ }));
    fireEvent.click(
      await screen.findByRole("link", { name: "Create an event" }),
    );
    fireEvent.change(await screen.findByLabelText("Event title"), {
      target: { value: "Campus coffee meetup" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: {
        value:
          "Meet fellow Carolinians for a welcoming afternoon of conversations.",
      },
    });
    fireEvent.change(screen.getByLabelText("Venue"), {
      target: { value: "Campus garden" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publish event" }));
    expect(
      await screen.findByRole("heading", { name: "Campus coffee meetup" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Edit event" }));
    fireEvent.change(await screen.findByLabelText("Event title"), {
      target: { value: "Campus coffee conversations" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save event" }));
    expect(
      await screen.findByRole("heading", {
        name: "Campus coffee conversations",
      }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete event" }));
    await waitFor(() => expect(window.location.pathname).toBe("/events"));
    expect(
      screen.queryByRole("heading", { name: "Campus coffee conversations" }),
    ).toBeNull();
  });
});

describe("follows, involvement and calendar export", () => {
  it("follows an organization and filters Discover to followed organizations", async () => {
    window.history.replaceState({}, "", "/organizations/sports");
    render(<App />);
    const follow = await screen.findByRole(
      "button",
      { name: /Follow USC Sports Council/ },
      { timeout: 5000 },
    );
    fireEvent.click(follow);
    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: /Following USC Sports Council/ })
          .getAttribute("aria-pressed"),
      ).toBe("true"),
    );
    fireEvent.click(screen.getByRole("link", { name: "Discover events" }));
    fireEvent.click(await screen.findByRole("button", { name: "Following" }));
    await waitFor(() =>
      expect(window.location.search).toContain("following=1"),
    );
    const cards = screen.getAllByRole("article");
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards)
      expect(within(card).getByText("Following")).toBeTruthy();
  });

  it("lists attended events on the involvement record", async () => {
    window.history.replaceState({}, "", "/involvement");
    render(<App />);
    expect(
      await screen.findByRole(
        "heading",
        { name: "My involvement" },
        { timeout: 5000 },
      ),
    ).toBeTruthy();
    expect(screen.getByText("Carolinian Career Launchpad")).toBeTruthy();
    expect(screen.getByText("Ideas into action: Leadership workshop")).toBeTruthy();
    expect(screen.getByText("8")).toBeTruthy();
  });

  it("offers calendar export on an upcoming event", async () => {
    window.history.replaceState({}, "", "/events/" + demoEvents[0].id);
    render(<App />);
    fireEvent.click(
      await screen.findByText("Add to calendar", {}, { timeout: 5000 }),
    );
    const google = screen.getByRole("link", { name: /Google Calendar/ });
    expect(google.getAttribute("href")).toContain("calendar.google.com");
  });
});
