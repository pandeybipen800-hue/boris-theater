// PRESENTATION CONTROLLER: showController.ts   (Show Management - Bipen Pandey)
// Connects HTTP routes to clsShow & clsShowCollection, renders full-frame 2:3 movie posters,
// and keeps Audience View cleanly separated from Staff Box Office management.

import { clsShow, DEFAULT_POSTER, type ShowRecord } from "../models/clsShow.ts";
import { clsShowCollection } from "../models/clsShowCollection.ts";

export class ShowController {
    // Replaces {{ KEY }} markers in one pass, so text typed by a user is never expanded again
    private static fillTemplate(
        html: string,
        data: Record<string, string>,
    ): string {
        return html.replace(
            /\{\{\s*([A-Z_]+)\s*\}\}/g,
            (marker, key) => Object.hasOwn(data, key) ? data[key] : marker,
        );
    }

    // Stops user text being treated as HTML (protects against XSS)
    private static escapeHtml(str: string): string {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    private static htmlPage(html: string): Response {
        return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
    }

    private static redirect(location: string): Response {
        return new Response(null, { status: 303, headers: { "Location": location } });
    }

    // The cookie must be exactly staff_auth=true
    private static isLoggedIn(req: Request): boolean {
        const cookie = req.headers.get("cookie") || "";
        return cookie.split(";").some((part) => part.trim() === "staff_auth=true");
    }

    // Strict number reading: "50abc" or an empty box becomes NaN, which validation rejects
    private static parseNumber(value: FormDataEntryValue | null): number {
        const text = value?.toString().trim() ?? "";
        return text === "" ? NaN : Number(text);
    }

    private static authLink(loggedIn: boolean): string {
        return loggedIn
            ? `<a href="/admin">Staff Dashboard</a> <a href="/logout" class="nav-pill">Logout</a>`
            : `<a href="/login" class="nav-pill">Staff Login</a>`;
    }

    private static formatErrors(errors: string[]): string {
        if (errors.length === 0) return "";
        const items = errors.map((e) => `<li>${this.escapeHtml(e)}</li>`).join(
            "",
        );
        return `<div class="error-box"><strong>Please fix the following errors:</strong><ul style="margin:6px 0 0;">${items}</ul></div>`;
    }

    private static statusBadge(show: ShowRecord): string {
        if (!show.IsActive) {
            return `<span class="badge badge-archived">Cancelled</span>`;
        }
        if (clsShowCollection.getScheduleCategory(show.ShowDate) === "Ended") {
            return `<span class="badge badge-archived">Ended</span>`;
        }
        if (show.AvailableSeats === 0) {
            return `<span class="badge badge-soldout">Sold Out</span>`;
        }
        if (show.AvailableSeats <= 20) {
            return `<span class="badge badge-low">Selling Fast (${show.AvailableSeats} left)</span>`;
        }
        return `<span class="badge badge-active">Available</span>`;
    }

    private static async saveUploadedPoster(
        file: FormDataEntryValue | null,
    ): Promise<{ path?: string; error?: string }> {
        if (!(file instanceof File) || file.size === 0) return {};

        const allowedTypes: Record<string, string> = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp",
            "image/gif": ".gif",
        }; // SVG is not accepted because an SVG file can contain scripts

        const ext = allowedTypes[file.type];
        if (!ext) {
            return {
                error:
                    "Poster must be a valid image file (JPG, PNG, WEBP, or GIF).",
            };
        }

        if (file.size > 5 * 1024 * 1024) {
            return { error: "Poster image must be 5 MB or smaller." };
        }

        const fileName = `poster_${Date.now()}${ext}`;
        const bytes = new Uint8Array(await file.arrayBuffer());
        await Deno.writeFile(`./publics/uploads/${fileName}`, bytes);
        return { path: `/uploads/${fileName}` };
    }

    // Renders an Audience Movie Card with full-frame 2:3 poster container and Now Showing / Upcoming tag
    private static renderAudienceCard(show: ShowRecord): string {
        const safeTitle = this.escapeHtml(show.ShowTitle);
        const safePoster = this.escapeHtml(show.PosterPath);
        const scheduleTag = clsShowCollection.getScheduleCategory(
            show.ShowDate,
        );

        return `
      <div class="show-card">
        <div class="poster-wrap">
          <div class="poster-blur-bg" style="background-image: url('${safePoster}');"></div>
          <img src="${safePoster}" alt="${safeTitle}">
          <span class="badge-left">${scheduleTag}</span>
          ${this.statusBadge(show)}
        </div>
        <div class="card-body">
          <h3>${safeTitle}</h3>
          <div class="meta-line"><strong>Date:</strong> ${show.ShowDate}</div>
          <div class="meta-line"><strong>Seats Left:</strong> ${show.AvailableSeats}</div>
          <div class="price-row">
            <span class="price">$${show.TicketPrice.toFixed(2)}</span>
            <a href="/show?id=${show.ShowID}" class="btn" style="padding:7px 14px; font-size:0.85rem;">Select Seats</a>
          </div>
        </div>
      </div>
    `;
    }

    // AUDIENCE MAIN MENU
    public static async getMenuPage(req: Request): Promise<Response> {
        const loggedIn = this.isLoggedIn(req);
        const activeShows = clsShowCollection.FilterShows({ status: "active" });

        const heroShow =
            activeShows.find((s) =>
                s.ShowTitle.toLowerCase().includes("ramayana")
            ) || activeShows[0];
        const heroPoster = heroShow
            ? heroShow.PosterPath
            : "/posters/ramayana.svg";
        const heroTitle = heroShow
            ? this.escapeHtml(heroShow.ShowTitle)
            : "Ramayana: Part 1";

        const featuredHtml =
            activeShows.slice(0, 4).map((s) => this.renderAudienceCard(s)).join(
                "",
            ) ||
            "<p>No performances scheduled yet.</p>";

        const html = await Deno.readTextFile("./views/menu.html");
        const finalHtml = this.fillTemplate(html, {
            AUTH_LINK: this.authLink(loggedIn),
            HERO_POSTER: this.escapeHtml(heroPoster),
            HERO_TITLE: heroTitle,
            FEATURED_CARDS: featuredHtml,
        });

        return new Response(finalHtml, {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }

    // AUDIENCE BROWSE, NOW SHOWING / UPCOMING TABS & SEARCH/FILTER PAGE
    public static async getBrowsePage(req: Request): Promise<Response> {
        const loggedIn = this.isLoggedIn(req);
        const url = new URL(req.url);

        const schedule = (url.searchParams.get("schedule") || "all") as
            | "all"
            | "now_showing"
            | "upcoming";
        const search = url.searchParams.get("search") || "";
        const showIdParam = url.searchParams.get("showId") || "";
        const maxPriceParam = url.searchParams.get("maxPrice") || "";
        const availableOnly = url.searchParams.get("available") === "1";
        const sort = (url.searchParams.get("sort") || "date_asc") as
            | "date_asc"
            | "price_asc"
            | "price_desc";

        const shows = clsShowCollection.FilterShows({
            schedule,
            search,
            showId: showIdParam ? parseInt(showIdParam) : undefined,
            maxPrice: maxPriceParam ? parseFloat(maxPriceParam) : undefined,
            availableOnly,
            sortBy: sort,
            status: "active",
        });

        const pageHeading = schedule === "now_showing"
            ? "Now Showing at Boris Theater"
            : schedule === "upcoming"
            ? "Upcoming Movies & Advance Bookings"
            : "All Movies & Stage Shows";

        const scheduleOptions = `
      <option value="all" ${
            schedule === "all" ? "selected" : ""
        }>All Active Shows</option>
      <option value="now_showing" ${
            schedule === "now_showing" ? "selected" : ""
        }>Now Showing</option>
      <option value="upcoming" ${
            schedule === "upcoming" ? "selected" : ""
        }>Upcoming Movies</option>
    `;

        const sortOptions = `
      <option value="date_asc" ${
            sort === "date_asc" ? "selected" : ""
        }>Date: Soonest First</option>
      <option value="price_asc" ${
            sort === "price_asc" ? "selected" : ""
        }>Price: Low to High</option>
      <option value="price_desc" ${
            sort === "price_desc" ? "selected" : ""
        }>Price: High to Low</option>
    `;

        const cardsHtml = shows.length > 0
            ? shows.map((s) => this.renderAudienceCard(s)).join("")
            : `<div class="form-card" style="grid-column:1/-1;"><h3>No movies matched your search</h3><p style="color:var(--text-muted);">Try switching between Now Showing and Upcoming or resetting your filters.</p><a href="/browse" class="btn">Show All Movies</a></div>`;

        const html = await Deno.readTextFile("./views/browse.html");
        const finalHtml = this.fillTemplate(html, {
            AUTH_LINK: this.authLink(loggedIn),
            PAGE_HEADING: pageHeading,
            RESULT_COUNT: shows.length.toString(),
            TAB_ALL: schedule === "all" ? "active" : "",
            TAB_NOW: schedule === "now_showing" ? "active" : "",
            TAB_UPCOMING: schedule === "upcoming" ? "active" : "",
            SCHEDULE_OPTIONS: scheduleOptions,
            SEARCH_VAL: this.escapeHtml(search),
            ID_VAL: this.escapeHtml(showIdParam),
            PRICE_VAL: this.escapeHtml(maxPriceParam),
            SORT_OPTIONS: sortOptions,
            AVAILABLE_CHECKED: availableOnly ? "checked" : "",
            SHOW_CARDS: cardsHtml,
        });

        return new Response(finalHtml, {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }

    // AUDIENCE SHOW DETAILS & SEAT PREVIEW
    public static async getShowDetailsPage(req: Request): Promise<Response> {
        const loggedIn = this.isLoggedIn(req);
        const url = new URL(req.url);
        const id = Number(url.searchParams.get("id"));
        const show = clsShow.FindByID(id);

        if (!show || !show.IsActive) {
            return new Response("Show not found", { status: 404 });
        }

        const html = await Deno.readTextFile("./views/show-details.html");
        const finalHtml = this.fillTemplate(html, {
            AUTH_LINK: this.authLink(loggedIn),
            TITLE: this.escapeHtml(show.ShowTitle),
            POSTER_URL: this.escapeHtml(show.PosterPath),
            DATE: show.ShowDate,
            PRICE: show.TicketPrice.toFixed(2),
            PRICE_NUM: show.TicketPrice.toString(),
            SEATS: show.AvailableSeats.toString(),
            SHOW_ID: show.ShowID.toString(),
            STATUS_BADGE: this.statusBadge(show),
        });

        return new Response(finalHtml, {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }

    // Reads the dashboard search box and status list from the address bar
    private static readAdminFilters(req: Request): { search: string; status: "all" | "active" | "inactive" } {
        const params = new URL(req.url).searchParams;
        const value = params.get("status");
        return {
            search: params.get("q") || "",
            status: value === "active" || value === "inactive" ? value : "all",
        };
    }

    // CSV DOWNLOAD of the shows currently listed on the dashboard (staff only)
    public static exportShows(req: Request): Response {
        if (!this.isLoggedIn(req)) return this.redirect("/login");
        const shows = clsShowCollection.FilterShows(this.readAdminFilters(req));
        return new Response(clsShowCollection.ExportShowsCsv(shows), {
            headers: {
                "content-type": "text/csv; charset=utf-8",
                "content-disposition": 'attachment; filename="boris_shows.csv"',
            },
        });
    }

    // STAFF BOX OFFICE DASHBOARD
    public static async getAdminDashboard(req: Request, errors: string[] = []): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return await this.getLoginPage(
                "Please log in as Staff to access the Box Office Dashboard.",
            );
        }

        const { search, status } = this.readAdminFilters(req);
        const shows = clsShowCollection.FilterShows({ search, status });
        const stats = clsShowCollection.GetStatistics();
        const audits = clsShowCollection.GetAuditLogs(10);

        const statusOptions = [["all", "All shows"], ["active", "Live only"], ["inactive", "Cancelled only"]]
            .map(([value, label]) => `<option value="${value}" ${status === value ? "selected" : ""}>${label}</option>`)
            .join("");

        const adminRows = shows.map((s) => `
      <tr>
        <td><img src="${
            this.escapeHtml(s.PosterPath)
        }" class="thumb-img" alt="Poster"></td>
        <td>#${s.ShowID}</td>
        <td><strong>${
            this.escapeHtml(s.ShowTitle)
        }</strong><br><span style="font-size:0.78rem; color:#94a3b8;">${
            clsShowCollection.getScheduleCategory(s.ShowDate)
        }</span></td>
        <td>${s.ShowDate}</td>
        <td>$${s.TicketPrice.toFixed(2)}</td>
        <td>${s.AvailableSeats}</td>
        <td>${
            s.IsActive
                ? '<span style="color:#10b981;font-weight:700;">Live</span>'
                : '<span style="color:#f43f5e;font-weight:700;">Cancelled</span>'
        }</td>
        <td>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <a href="/admin/edit-show?id=${s.ShowID}" class="btn-edit">Edit / Poster</a>
            <form action="/api/delete-poster" method="POST" style="display:inline;">
              <input type="hidden" name="id" value="${s.ShowID}">
              <button type="submit" class="btn-secondary" style="padding:6px 10px; border:none; border-radius:6px; font-size:0.8rem; cursor:pointer;">Del Poster</button>
            </form>
            ${
            s.IsActive
                ? `<form action="/api/deactivate-show" method="POST" style="display:inline;">
                  <input type="hidden" name="id" value="${s.ShowID}">
                  <button type="submit" class="btn-delete">Cancel Show</button>
                </form>`
                : `<form action="/api/restore-show" method="POST" style="display:inline;">
                  <input type="hidden" name="id" value="${s.ShowID}">
                  <button type="submit" class="btn-restore">Restore</button>
                </form>
                <form action="/api/delete-show" method="POST" style="display:inline;" onsubmit="return confirm('Delete this show permanently?');">
                  <input type="hidden" name="id" value="${s.ShowID}">
                  <button type="submit" class="btn-delete">Delete</button>
                </form>`
        }
          </div>
        </td>
      </tr>
    `).join("") || `<tr><td colspan="8">No shows match this search.</td></tr>`;

        const auditRows = audits.map((a) => `
      <tr>
        <td><strong>${this.escapeHtml(a.ActionType)}</strong></td>
        <td>#${a.ShowID}</td>
        <td>${this.escapeHtml(a.Details)}</td>
        <td>${this.escapeHtml(a.CreatedAt)}</td>
      </tr>
    `).join("");

        const html = await Deno.readTextFile("./views/admin-dashboard.html");
        const finalHtml = this.fillTemplate(html, {
            ERROR_MSG: this.formatErrors(errors),
            TOTAL_COUNT: stats.total.toString(),
            ACTIVE_COUNT: stats.active.toString(),
            INACTIVE_COUNT: stats.cancelled.toString(),
            SOLDOUT_COUNT: stats.soldOut.toString(),
            NOW_COUNT: stats.nowShowing.toString(),
            UPCOMING_COUNT: stats.upcoming.toString(),
            SEAT_COUNT: stats.seatsAvailable.toString(),
            SEARCH_VAL: this.escapeHtml(search),
            STATUS_OPTIONS: statusOptions,
            EXPORT_QUERY: this.escapeHtml(new URLSearchParams({ q: search, status }).toString()),
            ADMIN_ROWS: adminRows,
            AUDIT_ROWS: auditRows,
        });

        return new Response(finalHtml, {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }

    // LOGIN & LOGOUT
    public static async getLoginPage(errorMsg: string = ""): Promise<Response> {
        const html = await Deno.readTextFile("./views/login.html");
        const errHtml = errorMsg
            ? `<div class="error-box">${this.escapeHtml(errorMsg)}</div>`
            : "";
        return new Response(this.fillTemplate(html, { ERROR_MSG: errHtml }), {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }

    public static async handleLogin(req: Request): Promise<Response> {
        const formData = await req.formData();
        const user = formData.get("username")?.toString() || "";
        const pass = formData.get("password")?.toString() || "";

        if (user === "admin" && pass === "boris123") {
            return new Response(null, {
                status: 303,
                headers: {
                    "Location": "/admin",
                    "Set-Cookie": "staff_auth=true; Path=/; HttpOnly; SameSite=Lax",
                },
            });
        }
        return await this.getLoginPage(
            "Invalid credentials. Use admin / boris123.",
        );
    }

    public static handleLogout(): Response {
        return new Response(null, {
            status: 303,
            headers: {
                "Location": "/",
                "Set-Cookie": "staff_auth=; Path=/; Max-Age=0; SameSite=Lax",
            },
        });
    }

    // ADD SHOW (keeps what the user typed when validation fails)
    public static async getAddShowPage(
        req: Request,
        errors: string[] = [],
        typed: Record<string, string> = {},
    ): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return await this.getLoginPage("Please log in as Staff first.");
        }
        const html = await Deno.readTextFile("./views/add-show.html");
        return this.htmlPage(this.fillTemplate(html, {
            ERROR_MSG: this.formatErrors(errors),
            TITLE: this.escapeHtml(typed.title ?? ""),
            DATE: this.escapeHtml(typed.date ?? ""),
            PRICE: this.escapeHtml(typed.price ?? ""),
            SEATS: this.escapeHtml(typed.seats ?? ""),
        }));
    }

    public static async handleAddShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) return this.redirect("/login");

        const formData = await req.formData();
        const typed: Record<string, string> = {};
        for (const key of ["title", "date", "price", "seats"]) {
            typed[key] = formData.get(key)?.toString() ?? "";
        }

        const upload = await this.saveUploadedPoster(formData.get("posterFile"));
        if (upload.error) return await this.getAddShowPage(req, [upload.error], typed);

        const show = new clsShow(
            typed.title,
            typed.date,
            this.parseNumber(formData.get("price")),
            this.parseNumber(formData.get("seats")),
            upload.path || DEFAULT_POSTER,
        );

        const result = show.AddShow();
        if (result.success) return this.redirect("/admin");

        // The show was not saved, so remove the file that was just uploaded
        if (upload.path) clsShow.removePosterFile(upload.path);
        return await this.getAddShowPage(req, result.errors, typed);
    }

    // EDIT SHOW
    private static async renderEditPage(values: Record<string, string>, errors: string[]): Promise<Response> {
        const html = await Deno.readTextFile("./views/edit-show.html");
        const safe: Record<string, string> = { ERROR_MSG: this.formatErrors(errors) };
        for (const [key, value] of Object.entries(values)) safe[key] = this.escapeHtml(value);
        return this.htmlPage(this.fillTemplate(html, safe));
    }

    public static async getEditShowPage(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return await this.getLoginPage("Please log in as Staff first.");
        }
        const id = Number(new URL(req.url).searchParams.get("id"));
        const show = clsShow.FindByID(id);
        if (!show) return new Response("Show not found", { status: 404 });

        return await this.renderEditPage({
            ID: show.ShowID.toString(),
            POSTER_URL: show.PosterPath,
            TITLE: show.ShowTitle,
            DATE: show.ShowDate,
            PRICE: show.TicketPrice.toString(),
            SEATS: show.AvailableSeats.toString(),
        }, []);
    }

    public static async handleEditShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) return this.redirect("/login");

        const formData = await req.formData();
        const id = Number(formData.get("id"));
        const existing = clsShow.FindByID(id); // the poster path comes from the database, not the form
        if (!existing) return new Response("Show not found", { status: 404 });

        const title = formData.get("title")?.toString() ?? "";
        const date = formData.get("date")?.toString() ?? "";
        const price = this.parseNumber(formData.get("price"));
        const seats = this.parseNumber(formData.get("seats"));
        const removePoster = formData.get("removePoster") === "1";
        const typed = {
            ID: id.toString(),
            POSTER_URL: existing.PosterPath,
            TITLE: title,
            DATE: date,
            PRICE: formData.get("price")?.toString() ?? "",
            SEATS: formData.get("seats")?.toString() ?? "",
        };

        let posterPath = existing.PosterPath;
        let uploadedPath = "";
        if (!removePoster) {
            const upload = await this.saveUploadedPoster(formData.get("posterFile"));
            if (upload.error) return await this.renderEditPage(typed, [upload.error]);
            if (upload.path) posterPath = uploadedPath = upload.path;
        }

        const result = clsShow.UpdateShow(id, title, date, price, seats, posterPath);
        if (!result.success) {
            if (uploadedPath) clsShow.removePosterFile(uploadedPath);
            return await this.renderEditPage(typed, result.errors);
        }

        // Old posters are only removed after the new details were saved successfully
        if (removePoster) clsShow.RemovePoster(id);
        else if (uploadedPath) clsShow.removePosterFile(existing.PosterPath, id);
        return this.redirect("/admin");
    }

    // Shared by the one-button actions on the dashboard
    private static async readPostedId(req: Request): Promise<number> {
        return Number((await req.formData()).get("id"));
    }

    public static async handleDeletePoster(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) return this.redirect("/login");
        clsShow.RemovePoster(await this.readPostedId(req));
        return this.redirect("/admin");
    }

    public static async handleDeactivateShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) return this.redirect("/login");
        clsShow.DeactivateShow(await this.readPostedId(req));
        return this.redirect("/admin");
    }

    public static async handleRestoreShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) return this.redirect("/login");
        clsShow.RestoreShow(await this.readPostedId(req));
        return this.redirect("/admin");
    }

    // PERMANENT DELETE (the middle layer decides whether it is allowed)
    public static async handleDeleteShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) return this.redirect("/login");
        const result = clsShow.DeleteShow(await this.readPostedId(req));
        if (result.success) return this.redirect("/admin");
        const dashboard = new Request(new URL("/admin", req.url), {
            headers: { cookie: req.headers.get("cookie") ?? "" },
        });
        return await this.getAdminDashboard(dashboard, result.errors);
    }
}
