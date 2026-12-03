// SHOW MANAGEMENT TESTS (Bipen Pandey): clsShow, clsShowCollection, ShowController,
// tblShow and tblShowAudit. Run from the project folder with:   deno task test
// Every check also writes its ACTUAL result to tests/test_results.txt and .json

import { assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import db from "../db.ts";
import { clsShow, DEFAULT_POSTER } from "../models/clsShow.ts";
import { clsShowCollection } from "../models/clsShowCollection.ts";
import { clsOrder } from "../models/clsOrder.ts";
import { ShowController } from "../controllers/showController.ts";
import {
    type BoundaryCase,
    DATE_CASES,
    ISACTIVE_CASES,
    POSTER_CASES,
    PRICE_CASES,
    SEATS_CASES,
    TITLE_CASES,
} from "./show_test_data.ts";

// ---------------------------------------------------------------- helpers
const PREFIX = "ZZTEST"; // every record made by these tests starts with this
const BASE = "http://localhost:8000";
const STAFF = "staff_auth=true";

interface LogRow {
    log: string;
    type: string;
    data: string;
    expected: string;
    actual: string;
    result: "PASS" | "FAIL";
}
const rows: LogRow[] = [];

// Records the real outcome, then fails the test if it was not what we expected
function check(log: string, type: string, data: string, expected: string, ok: boolean, actual: string): void {
    rows.push({ log, type, data, expected, actual, result: ok ? "PASS" : "FAIL" });
    const when = new Date().toLocaleString("en-GB");
    Deno.writeTextFileSync("tests/test_results.json", JSON.stringify({ testedOn: when, rows }, null, 1));
    Deno.writeTextFileSync(
        "tests/test_results.txt",
        `Show Management test results - run on ${when}\n` +
            `${rows.filter((r) => r.result === "PASS").length} checks passed, ${
                rows.filter((r) => r.result === "FAIL").length
            } failed\n\n` +
            rows.map((r) =>
                `[${r.result}] ${r.log} | ${r.type} | ${r.data}\n    expected: ${r.expected}\n    actual:   ${r.actual}`
            ).join("\n"),
    );
    assert(ok, `${log} ${type} (${data}) expected: ${expected} / actual: ${actual}`);
}

// Removes every record created by the tests
function cleanup(): void {
    const ids = db.query("SELECT ShowID FROM tblShow WHERE ShowTitle LIKE 'ZZTEST%'").map((r) => r[0] as number);
    for (const id of ids) {
        db.query("DELETE FROM tblOrder WHERE ShowID = ?", [id]);
        db.query("DELETE FROM tblShowAudit WHERE ShowID = ?", [id]);
        db.query("DELETE FROM tblShow WHERE ShowID = ?", [id]);
    }
    db.query("DELETE FROM tblShowAudit WHERE Details LIKE '%ZZTEST%'");
    db.query("DELETE FROM tblCustomer WHERE EmailAddress = 'zztest@example.dk'");
}

function makeShow(title: string, date = "2027-06-15", price = 25, seats = 50, poster = DEFAULT_POSTER): number {
    const result = new clsShow(title, date, price, seats, poster).AddShow();
    assert(result.success, result.errors.join(" "));
    return result.showId!;
}

const countShows = (): number => Number(db.query("SELECT COUNT(*) FROM tblShow")[0][0]);
const countAudit = (): number => Number(db.query("SELECT COUNT(*) FROM tblShowAudit")[0][0]);
const fileExists = (path: string): boolean => {
    try {
        Deno.statSync(path);
        return true;
    } catch {
        return false;
    }
};

function get(path: string, cookie = ""): Request {
    return new Request(BASE + path, { headers: cookie ? { cookie } : {} });
}

function post(path: string, fields: Record<string, string | File>, cookie = STAFF): Request {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    return new Request(BASE + path, { method: "POST", body: form, headers: cookie ? { cookie } : {} });
}

// Pulls the first message out of the red error box on a page
function firstError(html: string): string {
    const match = html.match(/class="error-box">.*?<li>(.*?)<\/li>/s);
    return match ? match[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'") : "(no error shown)";
}

const where = (r: Response): string => `HTTP ${r.status} -> ${r.headers.get("location")}`;

// Runs one table of boundary data against clsShow.Validate()
async function boundary(
    t: Deno.TestContext,
    log: string,
    cases: BoundaryCase[],
    build: (value: unknown) => clsShow,
): Promise<void> {
    for (const test of cases) {
        await t.step(`${test.type}: ${test.data}`, () => {
            const errors = build(test.value).Validate();
            const accept = test.message === "";
            const ok = accept ? errors.length === 0 : errors.length === 1 && errors[0].includes(test.message);
            check(
                log,
                test.type,
                test.data,
                accept ? "Accepted - no validation errors" : `Rejected - message contains "${test.message}"`,
                ok,
                errors.length === 0 ? "ACCEPTED - Validate() returned no errors" : `REJECTED - ${errors.join(" | ")}`,
            );
        });
    }
}

cleanup();

// ---------------------------------------------------------------- data layer
Deno.test("TC-01 Data layer: tables, data types and seeded test data", () => {
    const columns = db.query("PRAGMA table_info(tblShow)").map((r) => `${r[1]} ${r[2]}`);
    const names = db.query("PRAGMA table_info(tblShow)").map((r) => String(r[1])).sort().join(",");
    check("TL-15", "Table structure", "tblShow columns", "The 7 attributes of a show exist", names ===
        "AvailableSeats,IsActive,PosterPath,ShowDate,ShowID,ShowTitle,TicketPrice", columns.join(", "));
    const audit = db.query("PRAGMA table_info(tblShowAudit)").map((r) => String(r[1]));
    check("TL-15", "Table structure", "tblShowAudit columns", "AuditID, ShowID, ActionType, Details, CreatedAt exist",
        ["AuditID", "ShowID", "ActionType", "Details", "CreatedAt"].every((n) => audit.includes(n)), audit.join(", "));
    const total = countShows();
    check("TL-15", "Test data", "rows in tblShow before testing", "At least 1 show is present", total > 0, `${total} shows found`);
});

// ---------------------------------------------------------------- boundary tests
const D = "2027-06-15";
Deno.test("TC-02 Boundary: ShowTitle (string)", (t) =>
    boundary(t, "TL-01", TITLE_CASES, (v) => new clsShow(v as string, D, 25, 50)));
Deno.test("TC-03 Boundary: ShowDate (date)", (t) =>
    boundary(t, "TL-02", DATE_CASES, (v) => new clsShow("Valid Title", v as string, 25, 50)));
Deno.test("TC-04 Boundary: TicketPrice (numeric)", (t) =>
    boundary(t, "TL-03", PRICE_CASES, (v) => new clsShow("Valid Title", D, v as number, 50)));
Deno.test("TC-05 Boundary: AvailableSeats (whole number)", (t) =>
    boundary(t, "TL-04", SEATS_CASES, (v) => new clsShow("Valid Title", D, 25, v as number)));
Deno.test("TC-06 Boundary: IsActive (Boolean)", (t) =>
    boundary(t, "TL-05", ISACTIVE_CASES, (v) => new clsShow("Valid Title", D, 25, 50, DEFAULT_POSTER, v as boolean)));
Deno.test("TC-07 Boundary: PosterPath", (t) =>
    boundary(t, "TL-06", POSTER_CASES, (v) => new clsShow("Valid Title", D, 25, 50, v as string)));

// ---------------------------------------------------------------- add
Deno.test("TC-08 Add: valid show is saved and audited", () => {
    cleanup();
    const r = new clsShow("  ZZTEST Hamlet Live  ", " 2027-06-15 ", 35.5, 120).AddShow();
    const saved = clsShow.FindByID(r.showId ?? 0);
    const log = clsShowCollection.GetAuditLogs(1, r.showId)[0];
    check("TL-07", "Valid add", "title with extra spaces, 2027-06-15, 35.50, 120 seats",
        "Saved with spaces trimmed and an ADD audit row",
        r.success && saved?.ShowTitle === "ZZTEST Hamlet Live" && saved.ShowDate === "2027-06-15" && log?.ActionType === "ADD",
        `success=${r.success}; saved "${saved?.ShowTitle}" on ${saved?.ShowDate}; audit ${log?.ActionType}: ${log?.Details}`);
});

Deno.test("TC-09 Add: invalid show is not saved", () => {
    const before = countShows();
    const r = new clsShow("A", "2026-02-30", 0, -1).AddShow();
    check("TL-07", "All fields invalid", "title \"A\", date 2026-02-30, price 0, seats -1",
        "Rejected with 4 messages; nothing inserted", !r.success && r.errors.length === 4 && countShows() === before,
        `success=${r.success}; ${r.errors.join(" | ")}; rows ${before} -> ${countShows()}`);
});

Deno.test("TC-10 Add: duplicate title and date is refused", () => {
    const r = new clsShow("zztest hamlet LIVE", "2027-06-15", 20, 10).AddShow();
    check("TL-07", "Duplicate", "same title in different letter case, same date",
        "Rejected - already scheduled", !r.success && r.errors[0].includes("already scheduled"), `success=${r.success}; ${r.errors.join(" ")}`);
});

Deno.test("TC-11 Add: same title on another date is allowed", () => {
    const r = new clsShow("ZZTEST Hamlet Live", "2027-06-16", 20, 10).AddShow();
    check("TL-07", "Second performance", "same title, next day", "Accepted", r.success, `success=${r.success}`);
    cleanup();
});

// ---------------------------------------------------------------- find and edit
Deno.test("TC-12 Find: by ID, including bad IDs", () => {
    const id = makeShow("ZZTEST Find Me");
    const found = clsShow.FindByID(id);
    check("TL-08", "Find existing show", "ID of a newly added show", "Full record returned",
        found?.ShowTitle === "ZZTEST Find Me" && found.IsActive === true, `"${found?.ShowTitle}", ${found?.ShowDate}, price ${found?.TicketPrice}`);
    const bad = [0, -1, 999999999, NaN, 1.5].map((v) => `${v}: ${clsShow.FindByID(v) === null ? "null" : "FOUND"}`);
    check("TL-08", "Find invalid IDs", "0, -1, 999999999, NaN, 1.5", "null for every one",
        bad.every((s) => s.endsWith("null")), bad.join("; "));
    cleanup();
});

Deno.test("TC-13 Edit: valid, invalid, duplicate and unknown ID", () => {
    const id = makeShow("ZZTEST Edit Me");
    makeShow("ZZTEST Other Show", "2027-07-01");
    const ok = clsShow.UpdateShow(id, "ZZTEST Edit Me", "2027-06-27", 40, 80, DEFAULT_POSTER);
    const now = clsShow.FindByID(id)!;
    check("TL-08", "Valid update", "new date 2027-06-27, price 40, seats 80", "Saved and UPDATE audited",
        ok.success && now.TicketPrice === 40 && now.AvailableSeats === 80 && clsShowCollection.GetAuditLogs(1, id)[0].ActionType === "UPDATE",
        `success=${ok.success}; date ${now.ShowDate}, price ${now.TicketPrice}, seats ${now.AvailableSeats}`);
    const bad = clsShow.UpdateShow(id, "X", "2027-02-30", -1, 5000, "/uploads/../../server.ts");
    check("TL-08", "Invalid update", "every value wrong", "Rejected; stored record unchanged",
        !bad.success && bad.errors.length === 5 && clsShow.FindByID(id)!.TicketPrice === 40,
        `success=${bad.success}; ${bad.errors.length} errors; stored price still ${clsShow.FindByID(id)!.TicketPrice}`);
    const dup = clsShow.UpdateShow(id, "ZZTEST Other Show", "2027-07-01", 40, 80, DEFAULT_POSTER);
    check("TL-08", "Update into a duplicate", "rename to another show's title and date", "Rejected - already scheduled",
        !dup.success && dup.errors[0].includes("already scheduled"), `success=${dup.success}; ${dup.errors.join(" ")}`);
    const before = countAudit();
    const none = clsShow.UpdateShow(987654321, "ZZTEST Ghost", D, 10, 10, DEFAULT_POSTER);
    check("TL-08", "Update unknown show", "ID 987654321", "\"Show not found.\" and no audit row",
        !none.success && none.errors[0] === "Show not found." && countAudit() === before,
        `success=${none.success}; ${none.errors.join(" ")}; new audit rows: ${countAudit() - before}`);
    cleanup();
});

// ---------------------------------------------------------------- cancel, restore, audit
Deno.test("TC-14 Cancel and restore (soft delete)", () => {
    const id = makeShow("ZZTEST Cancel Me");
    const visible = () => clsShowCollection.FilterShows({}).some((s) => s.ShowID === id);
    const a = clsShow.DeactivateShow(id);
    check("TL-09", "Cancel a live show", "DeactivateShow(id)", "Hidden from audience, record kept",
        a && !visible() && clsShow.FindByID(id)?.IsActive === false, `returned ${a}; visible to audience: ${visible()}; record kept: ${clsShow.FindByID(id) !== null}`);
    const n = countAudit();
    const b = clsShow.DeactivateShow(id);
    check("TL-09", "Cancel twice", "DeactivateShow(id) again", "No change, no extra audit row",
        !b && countAudit() === n, `returned ${b}; new audit rows: ${countAudit() - n}`);
    const c = clsShow.RestoreShow(id);
    check("TL-09", "Restore", "RestoreShow(id)", "Visible again", c && visible(), `returned ${c}; visible to audience: ${visible()}`);
    const actions = clsShowCollection.GetAuditLogs(10, id).map((l) => l.ActionType).join(", ");
    check("TL-09", "Audit history", "GetAuditLogs for this show", "Newest first: RESTORE, CANCEL, ADD",
        actions === "RESTORE, CANCEL, ADD", actions);
    const x = clsShow.DeactivateShow(987654321);
    const y = clsShow.RestoreShow(987654321);
    check("TL-09", "Unknown show", "cancel and restore ID 987654321", "Both return false", !x && !y, `cancel ${x}; restore ${y}`);
    cleanup();
});

// ---------------------------------------------------------------- delete
Deno.test("TC-15 Delete poster", () => {
    const file = "./publics/uploads/poster_zztest.jpg";
    Deno.writeTextFileSync(file, "test image");
    const id = makeShow("ZZTEST Poster", D, 25, 50, "/uploads/poster_zztest.jpg");
    const a = clsShow.RemovePoster(id);
    check("TL-10", "Remove custom poster", "show with an uploaded poster", "File deleted, default poster restored",
        a && !fileExists(file) && clsShow.FindByID(id)?.PosterPath === DEFAULT_POSTER,
        `returned ${a}; poster now ${clsShow.FindByID(id)?.PosterPath}; file still on disk: ${fileExists(file)}`);
    const b = clsShow.RemovePoster(id);
    check("TL-10", "Remove again", "poster is already the default", "No change", !b, `returned ${b}`);
    cleanup();
});

// ---------------------------------------------------------------- list, filter, search, sort
const TODAY = "2026-12-03";
Deno.test("TC-16 List, filter, search and sort", async (t) => {
    cleanup();
    makeShow("ZZTEST Alpha", "2026-12-02", 10, 5);
    makeShow("ZZTEST Bravo", "2026-12-03", 30, 0);
    const charlie = makeShow("ZZTEST Charlie", "2027-01-02", 20, 7);
    makeShow("ZZTEST Delta", "2027-01-03", 40, 9);
    const wild = makeShow("ZZTEST 100% Wild_Card", "2027-06-01", 15, 3);
    makeShow("ZZTEST 100X WildXCard", "2027-06-02", 15, 3);
    clsShow.DeactivateShow(wild);

    const list = (o: Parameters<typeof clsShowCollection.FilterShows>[0]) =>
        clsShowCollection.FilterShows({ today: TODAY, ...o }).filter((s) => s.ShowTitle.startsWith(PREFIX))
            .map((s) => s.ShowTitle.replace("ZZTEST ", "")).join(", ") || "(none)";

    const cases: [string, string, Parameters<typeof clsShowCollection.FilterShows>[0], string][] = [
        ["Default list", "no options (live shows by date)", {}, "Alpha, Bravo, Charlie, Delta, 100X WildXCard"],
        ["All statuses", "status = all", { status: "all" }, "Alpha, Bravo, Charlie, Delta, 100% Wild_Card, 100X WildXCard"],
        ["Cancelled only", "status = inactive", { status: "inactive" }, "100% Wild_Card"],
        ["Now Showing", "today fixed at 2026-12-03", { schedule: "now_showing" }, "Bravo, Charlie"],
        ["Upcoming", "dates after 2027-01-02", { schedule: "upcoming" }, "Delta, 100X WildXCard"],
        ["Seats available", "availableOnly = true", { availableOnly: true }, "Alpha, Charlie, Delta, 100X WildXCard"],
        ["Maximum price", "maxPrice = 20", { maxPrice: 20 }, "Alpha, Charlie, 100X WildXCard"],
        ["Sort low to high", "sortBy = price_asc", { sortBy: "price_asc" }, "Alpha, 100X WildXCard, Charlie, Bravo, Delta"],
        ["Sort high to low", "sortBy = price_desc", { sortBy: "price_desc" }, "Delta, Bravo, Charlie, 100X WildXCard, Alpha"],
        ["Find by ID", "showId of Charlie", { showId: charlie }, "Charlie"],
        ["Search", "lower case \"zztest bravo\"", { search: "zztest bravo" }, "Bravo"],
        ["Wildcards are literal", "search \"100% Wild_Card\"", { search: "100% Wild_Card", status: "all" }, "100% Wild_Card"],
        ["Combined filters", "upcoming + max price 20", { schedule: "upcoming", maxPrice: 20 }, "100X WildXCard"],
        ["No match", "search \"ZZTEST Nothing\"", { search: "ZZTEST Nothing" }, "(none)"],
    ];
    for (const [type, data, options, expected] of cases) {
        await t.step(type, () => {
            const actual = list(options);
            check("TL-11", type, data, expected, actual === expected, actual);
        });
    }
    cleanup();
});

Deno.test("TC-17 Schedule category boundaries", () => {
    const actual = ["2026-12-02", "2026-12-03", "2027-01-02", "2027-01-03"]
        .map((d) => `${d}: ${clsShowCollection.getScheduleCategory(d, TODAY)}`).join("; ");
    check("TL-11", "Schedule boundaries", "yesterday, today, today+30, today+31 (today = 2026-12-03)",
        "Ended, Now Showing, Now Showing, Upcoming",
        actual === "2026-12-02: Ended; 2026-12-03: Now Showing; 2027-01-02: Now Showing; 2027-01-03: Upcoming", actual);
});

// ---------------------------------------------------------------- statistics, audit limit, CSV
Deno.test("TC-18 Dashboard statistics", () => {
    const a = clsShowCollection.GetStatistics(TODAY);
    makeShow("ZZTEST Stat Now", "2026-12-10", 10, 5);
    makeShow("ZZTEST Stat Sold", "2027-06-10", 10, 0);
    clsShow.DeactivateShow(makeShow("ZZTEST Stat Off", "2027-06-11", 10, 99));
    const b = clsShowCollection.GetStatistics(TODAY);
    const diff = [b.total - a.total, b.active - a.active, b.cancelled - a.cancelled, b.soldOut - a.soldOut,
        b.nowShowing - a.nowShowing, b.upcoming - a.upcoming, b.seatsAvailable - a.seatsAvailable].join("/");
    check("TL-12", "Statistics", "add 3 shows (2 live, 1 cancelled, 1 sold out)",
        "total/live/cancelled/sold out/now/upcoming/seats change by 3/2/1/1/1/1/5", diff === "3/2/1/1/1/1/5", diff);
    cleanup();
});

Deno.test("TC-19 Audit limit is kept in a safe range", () => {
    makeShow("ZZTEST Audit One", "2027-06-01");
    makeShow("ZZTEST Audit Two", "2027-06-02");
    const a = clsShowCollection.GetAuditLogs(0).length;
    const b = clsShowCollection.GetAuditLogs(-5).length;
    const c = clsShowCollection.GetAuditLogs(100000).length;
    check("TL-09", "Audit limit", "limits 0, -5 and 100000", "1 row, 1 row, no more than 500",
        a === 1 && b === 1 && c <= 500, `${a} row, ${b} row, ${c} rows`);
    cleanup();
});

Deno.test("TC-20 CSV export", () => {
    const base = { ShowDate: "2026-12-25", TicketPrice: 25, AvailableSeats: 10, PosterPath: DEFAULT_POSTER };
    const lines = clsShowCollection.ExportShowsCsv([
        { ...base, ShowID: 1, ShowTitle: 'Comma, "Quote" Title', IsActive: true },
        { ...base, ShowID: 2, ShowTitle: '=HYPERLINK("http://evil")', IsActive: false },
    ], TODAY).split("\r\n");
    check("TL-12", "CSV header", "first line", "The 7 column names",
        lines[0] === "ShowID,ShowTitle,ShowDate,TicketPrice,AvailableSeats,Status,Schedule", lines[0]);
    check("TL-12", "CSV special characters", "title with comma and quotes", "Cell quoted, inner quotes doubled",
        lines[1] === '1,"Comma, ""Quote"" Title",2026-12-25,25.00,10,Live,Now Showing', lines[1]);
    check("TL-12", "CSV formula injection", "title starting with =", "Apostrophe added so Excel shows text",
        lines[2].startsWith(`2,"'=HYPERLINK`), lines[2]);
});

// ---------------------------------------------------------------- security
Deno.test("TC-21 Security: SQL injection", () => {
    const payload = "ZZTEST'; DROP TABLE tblShow; --";
    const id = makeShow(payload);
    check("TL-13", "SQL injection in title", payload, "Stored as plain text; table survives",
        clsShow.FindByID(id)?.ShowTitle === payload && countShows() > 0, `stored "${clsShow.FindByID(id)?.ShowTitle}"; tblShow has ${countShows()} rows`);
    for (const attack of ["' OR '1'='1", "x' UNION SELECT * FROM tblStaff --"]) {
        const n = clsShowCollection.FilterShows({ search: attack, status: "all" }).length;
        check("TL-13", "SQL injection in search", attack, "0 rows returned", n === 0, `${n} rows`);
    }
    cleanup();
});

Deno.test("TC-22 Security: script and template injection", async () => {
    const id = makeShow("ZZTEST <script>alert('x')</script>");
    makeShow("ZZTEST {{ AUDIT_ROWS }}", "2027-06-20");
    const pages: [string, Response][] = [
        ["browse", await ShowController.getBrowsePage(get("/browse?search=ZZTEST"))],
        ["details", await ShowController.getShowDetailsPage(get(`/show?id=${id}`))],
        ["admin", await ShowController.getAdminDashboard(get("/admin?q=ZZTEST", STAFF))],
        ["edit", await ShowController.getEditShowPage(get(`/admin/edit-show?id=${id}`, STAFF))],
    ];
    let admin = "";
    for (const [name, response] of pages) {
        const html = await response.text();
        if (name === "admin") admin = html;
        const raw = html.includes("<script>alert(");
        const escaped = html.includes("&lt;script&gt;alert(");
        check("TL-13", "Script injection (XSS)", `${name} page`, "Shown as text, never run as a script",
            !raw && escaped, `raw script present: ${raw}; escaped text present: ${escaped}`);
    }
    check("TL-13", "Template injection", "title containing {{ AUDIT_ROWS }}", "Shown literally",
        admin.includes("ZZTEST {{ AUDIT_ROWS }}"), `literal text shown: ${admin.includes("ZZTEST {{ AUDIT_ROWS }}")}`);
    cleanup();
});

// ---------------------------------------------------------------- login and access control
Deno.test("TC-23 Login and logout", async () => {
    const login = (username: string, password: string) => ShowController.handleLogin(post("/api/login", { username, password }, ""));
    const good = await login("admin", "boris123");
    check("TL-14", "Correct login", "admin / boris123", "Redirect to /admin with staff cookie",
        good.status === 303 && good.headers.get("set-cookie")!.startsWith("staff_auth=true"), `${where(good)}; ${good.headers.get("set-cookie")}`);
    for (const [type, u, p] of [["Wrong password", "admin", "wrong"], ["Empty login", "", ""], ["SQL injection in login", "' OR 1=1 --", "x"]]) {
        const r = await login(u, p);
        const html = await r.text();
        check("TL-14", type, `"${u}" / "${p}"`, "Refused with message, no cookie",
            r.status === 200 && html.includes("Invalid credentials") && !r.headers.get("set-cookie"),
            `HTTP ${r.status}; error shown: ${html.includes("Invalid credentials")}; cookie set: ${Boolean(r.headers.get("set-cookie"))}`);
    }
    const out = ShowController.handleLogout();
    check("TL-14", "Logout", "handleLogout()", "Cookie cleared, redirect to main menu",
        out.headers.get("set-cookie")!.includes("Max-Age=0"), `${where(out)}; ${out.headers.get("set-cookie")}`);
});

Deno.test("TC-24 Access control on staff pages and actions", async () => {
    const id = makeShow("ZZTEST Protected");
    for (const cookie of ["", "staff_auth=false", "xstaff_auth=true", "staff_auth=truex"]) {
        const html = await (await ShowController.getAdminDashboard(get("/admin", cookie))).text();
        const refused = html.includes("Please log in as Staff") && !html.includes("ZZTEST Protected");
        check("TL-14", "Open /admin without login", cookie || "(no cookie)", "Login page, no show data", refused, refused ? "refused" : "ALLOWED");
    }
    const actions: [string, Response][] = [
        ["add", await ShowController.handleAddShow(post("/api/add-show", { title: "ZZTEST Intruder", date: D, price: "1", seats: "1" }, ""))],
        ["edit", await ShowController.handleEditShow(post("/api/edit-show", { id: String(id), title: "ZZTEST Hacked" }, ""))],
        ["cancel", await ShowController.handleDeactivateShow(post("/api/deactivate-show", { id: String(id) }, ""))],
        ["delete", await ShowController.handleDeleteShow(post("/api/delete-show", { id: String(id) }, ""))],
        ["CSV export", ShowController.exportShows(get("/admin/export-shows"))],
    ];
    for (const [name, r] of actions) {
        const s = clsShow.FindByID(id);
        check("TL-14", "Staff action without login", name, "Redirect to /login, data unchanged",
            r.headers.get("location") === "/login" && s?.ShowTitle === "ZZTEST Protected" && s.IsActive === true,
            `${where(r)}; show unchanged: ${s?.ShowTitle === "ZZTEST Protected" && s?.IsActive}`);
    }
    cleanup();
});

// ---------------------------------------------------------------- forms (presentation layer)
Deno.test("TC-25 Add form", async () => {
    const base = { title: "ZZTEST Form Show", date: "2027-06-25", price: "19.99", seats: "75" };
    const bad: [string, Record<string, string>, string][] = [
        ["seats typed as 50abc", { seats: "50abc" }, "whole number"],
        ["seats typed as 12.5", { seats: "12.5" }, "whole number"],
        ["price left empty", { price: "" }, "must be a number"],
        ["date 2026-02-30", { date: "2026-02-30" }, "valid Show Date"],
    ];
    for (const [data, change, message] of bad) {
        const r = await ShowController.handleAddShow(post("/api/add-show", { ...base, ...change }));
        const html = await r.text();
        check("TL-07", "Add form - invalid", data, `Error "${message}"; typed title kept`,
            firstError(html).includes(message) && html.includes('value="ZZTEST Form Show"'), `HTTP ${r.status}; ${firstError(html)}`);
    }
    const good = await ShowController.handleAddShow(post("/api/add-show", base));
    check("TL-07", "Add form - valid", "all fields correct", "Saved; redirect to /admin",
        good.headers.get("location") === "/admin", where(good));
    const dup = await (await ShowController.handleAddShow(post("/api/add-show", base))).text();
    check("TL-07", "Add form - duplicate", "submit the same show again", "Clear duplicate message",
        firstError(dup).includes("already scheduled"), firstError(dup));
    cleanup();
});

Deno.test("TC-26 Edit form and CSV download", async () => {
    const id = makeShow("ZZTEST Form Edit");
    const form = { id: String(id), title: "ZZTEST Form Edit", date: D, price: "30", seats: "60" };
    const bad = await (await ShowController.handleEditShow(post("/api/edit-show", { ...form, price: "-4" }))).text();
    check("TL-08", "Edit form - invalid", "price -4", "Error shown; record unchanged",
        firstError(bad).includes("Ticket Price") && clsShow.FindByID(id)?.TicketPrice === 25,
        `${firstError(bad)}; stored price ${clsShow.FindByID(id)?.TicketPrice}`);
    const good = await ShowController.handleEditShow(post("/api/edit-show", form));
    check("TL-08", "Edit form - valid", "price 30, seats 60", "Saved; redirect to /admin",
        good.headers.get("location") === "/admin" && clsShow.FindByID(id)?.TicketPrice === 30,
        `${where(good)}; stored price ${clsShow.FindByID(id)?.TicketPrice}`);
    const csv = ShowController.exportShows(get("/admin/export-shows?q=ZZTEST+Form&status=all", STAFF));
    const text = await csv.text();
    check("TL-12", "CSV download", "staff, search \"ZZTEST Form\"", "CSV file with header + 1 show",
        csv.headers.get("content-disposition")!.includes("boris_shows.csv") && text.split("\r\n").length === 2,
        `${csv.headers.get("content-type")}; ${text.split("\r\n").length} lines`);
    cleanup();
});

// ---------------------------------------------------------------- permanent delete + integration
function makeCustomer(): number {
    db.query(
        "INSERT INTO tblCustomer (FullName, EmailAddress, PhoneNumber, DateJoined, IsLoyaltyMember) VALUES (?, ?, ?, ?, ?)",
        ["ZZTEST Customer", "zztest@example.dk", "00000000", "2026-12-01", 0],
    );
    return Number(db.lastInsertRowId);
}
const book = (customer: number, show: number, seats: string) =>
    new clsOrder(0, customer, show, 1, "", "Confirmed", 0, 1, seats).createBooking();

Deno.test("TC-27 Delete show permanently", async () => {
    cleanup();
    const free = makeShow("ZZTEST Delete Free", "2027-08-01");
    const sold = makeShow("ZZTEST Delete Sold", "2027-08-02");
    const a = clsShow.DeleteShow(free);
    check("TL-10", "Delete a live show", "show is still live", "Refused - cancel first",
        !a.success && clsShow.FindByID(free) !== null, `success=${a.success}; ${a.errors.join(" ")}`);
    assert(book(makeCustomer(), sold, "A1").ok);
    clsShow.DeactivateShow(sold);
    const page = await (await ShowController.handleDeleteShow(post("/api/delete-show", { id: String(sold) }))).text();
    check("TL-10", "Delete a show with orders", "cancelled show with 1 ticket order", "Refused with message on dashboard",
        firstError(page).includes("has ticket orders") && clsShow.FindByID(sold) !== null, firstError(page));
    clsShow.DeactivateShow(free);
    const c = clsShow.DeleteShow(free);
    check("TL-10", "Delete a cancelled show", "no orders", "Record removed and DELETE audited",
        c.success && clsShow.FindByID(free) === null && clsShowCollection.GetAuditLogs(1, free)[0].ActionType === "DELETE",
        `success=${c.success}; FindByID -> ${clsShow.FindByID(free)}; audit ${clsShowCollection.GetAuditLogs(1, free)[0].ActionType}`);
    const d = clsShow.DeleteShow(987654321);
    check("TL-10", "Delete unknown show", "ID 987654321", "\"Show not found.\"", d.errors[0] === "Show not found.", d.errors.join(" "));
    db.query("DELETE FROM tblShowAudit WHERE ShowID = ?", [free]);
    cleanup();
});

Deno.test("TC-28 Integration with the Order module", () => {
    const show = makeShow("ZZTEST Booking", "2027-09-01", 20, 10);
    const customer = makeCustomer();
    const a = book(customer, show, "A1,A2");
    check("TL-17", "Book 2 seats", "seats A1, A2 on a 10-seat show", "Order saved; seats 10 -> 8",
        a.ok && clsShow.FindByID(show)?.AvailableSeats === 8, `ok=${a.ok}; seats now ${clsShow.FindByID(show)?.AvailableSeats}`);
    const b = book(customer, show, "B1,B2,B3,B4,B5,B6,B7,B8,B9");
    check("TL-17", "Book too many", "9 seats when 8 remain", "Refused; seats unchanged",
        !b.ok && clsShow.FindByID(show)?.AvailableSeats === 8, `ok=${b.ok}; ${b.errors?.join(" ")}`);
    clsShow.DeactivateShow(show);
    const c = book(customer, show, "C1");
    check("TL-17", "Book a cancelled show", "after DeactivateShow", "Refused", !c.ok, `ok=${c.ok}; ${c.errors?.join(" ")}`);
    cleanup();
});

// ---------------------------------------------------------------- audience pages and uploads
Deno.test("TC-29 Main menu, browse and details pages", async () => {
    const id = makeShow("ZZTEST Page Show");
    const menu = await ShowController.getMenuPage(get("/"));
    const menuHtml = await menu.text();
    check("TL-16", "Main menu", "GET /", "Page loads with no unfilled markers", menu.status === 200 && !menuHtml.includes("{{"),
        `HTTP ${menu.status}; unfilled markers: ${menuHtml.includes("{{")}`);
    const browse = await (await ShowController.getBrowsePage(get("/browse?search=ZZTEST+Page"))).text();
    check("TL-16", "Browse search", "search \"ZZTEST Page\"", "Exactly 1 performance listed",
        browse.includes("<strong>1</strong> performance"), `1 performance listed: ${browse.includes("<strong>1</strong> performance")}`);
    const details = await (await ShowController.getShowDetailsPage(get(`/show?id=${id}`))).text();
    check("TL-16", "Seat page uses the right show", `GET /show?id=${id}`, "Seat map receives this show's ID",
        details.includes(`Number("${id}")`), `page contains Number("${id}"): ${details.includes(`Number("${id}")`)}`);
    clsShow.DeactivateShow(id);
    const hidden = await ShowController.getShowDetailsPage(get(`/show?id=${id}`));
    const junk = await ShowController.getShowDetailsPage(get("/show?id=abc"));
    check("TL-16", "Unavailable show", "cancelled show, and id=abc", "HTTP 404 for both", hidden.status === 404 && junk.status === 404,
        `cancelled: HTTP ${hidden.status}; abc: HTTP ${junk.status}`);
    cleanup();
});

Deno.test("TC-30 Poster upload rules", async () => {
    const base = { title: "ZZTEST Upload", date: D, price: "20", seats: "20" };
    const send = (file: File) => ShowController.handleAddShow(post("/api/add-show", { ...base, posterFile: file }));
    const svg = await (await send(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }))).text();
    check("TL-06", "Upload SVG", "SVG file", "Refused (SVG can hold scripts)", firstError(svg).includes("valid image"), firstError(svg));
    const big = await (await send(new File([new Uint8Array(5 * 1024 * 1024 + 1)], "a.png", { type: "image/png" }))).text();
    check("TL-06", "Upload too large", "PNG of 5 MB + 1 byte", "Refused", firstError(big).includes("5 MB"), firstError(big));
    const ok = await send(new File([new Uint8Array([137, 80, 78, 71])], "a.png", { type: "image/png" }));
    const show = clsShowCollection.FilterShows({ search: "ZZTEST Upload" })[0];
    const saved = Boolean(show) && fileExists(`./publics${show.PosterPath}`);
    check("TL-06", "Upload PNG", "small PNG file", "Saved in /uploads/", ok.status === 303 && saved, `${where(ok)}; ${show?.PosterPath}; file on disk: ${saved}`);
    clsShow.RemovePoster(show.ShowID);
    cleanup();
});
