// CONTROLLER LAYER: showController.ts
// Connects HTTP routes to clsShow & clsShowCollection, renders full-frame 2:3 movie posters,
// and keeps Audience View cleanly separated from Staff Box Office management.

import { clsShow, ShowRecord } from "../models/clsShow.ts";
import { clsShowCollection } from "../models/clsShowCollection.ts";

export class ShowController {
    private static fillTemplate(
        html: string,
        data: Record<string, string>,
    ): string {
        let output = html;
        for (const [key, value] of Object.entries(data)) {
            const pattern = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, "g");
            output = output.replace(pattern, () => value);
        }
        return output;
    }

    private static escapeHtml(str: string): string {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    private static isLoggedIn(req: Request): boolean {
        const cookie = req.headers.get("cookie") || "";
        return cookie.includes("staff_auth=true");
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
            "image/svg+xml": ".svg",
        };

        const ext = allowedTypes[file.type];
        if (!ext) {
            return {
                error:
                    "Poster must be a valid image file (JPG, PNG, WEBP, or GIF).",
            };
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
        const id = parseInt(url.searchParams.get("id") || "0");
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
            STATUS_BADGE: this.statusBadge(show),
        });

        return new Response(finalHtml, {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }

    // STAFF BOX OFFICE DASHBOARD
    public static async getAdminDashboard(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return await this.getLoginPage(
                "Please log in as Staff to access the Box Office Dashboard.",
            );
        }

        const allShows = clsShowCollection.FilterShows({ status: "all" });
        const audits = clsShowCollection.GetAuditLogs();

        const activeCount = allShows.filter((s) => s.IsActive).length;
        const inactiveCount = allShows.length - activeCount;

        const adminRows = allShows.map((s) => `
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
                </form>`
        }
          </div>
        </td>
      </tr>
    `).join("");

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
            TOTAL_COUNT: allShows.length.toString(),
            ACTIVE_COUNT: activeCount.toString(),
            INACTIVE_COUNT: inactiveCount.toString(),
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
                    "Location": "http://localhost:8000/admin",
                    "Set-Cookie": "staff_auth=true; Path=/; HttpOnly",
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
                "Location": "http://localhost:8000/",
                "Set-Cookie": "staff_auth=; Path=/; Max-Age=0",
            },
        });
    }

    // ADD SHOW
    public static async getAddShowPage(
        req: Request,
        errors: string[] = [],
    ): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return await this.getLoginPage("Please log in as Staff first.");
        }
        const html = await Deno.readTextFile("./views/add-show.html");
        return new Response(
            this.fillTemplate(html, { ERROR_MSG: this.formatErrors(errors) }),
            {
                headers: { "content-type": "text/html; charset=utf-8" },
            },
        );
    }

    public static async handleAddShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return Response.redirect("http://localhost:8000/login", 303);
        }

        const formData = await req.formData();
        const upload = await this.saveUploadedPoster(
            formData.get("posterFile"),
        );
        if (upload.error) return await this.getAddShowPage(req, [upload.error]);

        const show = new clsShow(
            formData.get("title")?.toString() || "",
            formData.get("date")?.toString() || "",
            parseFloat(formData.get("price")?.toString() || "0"),
            parseInt(formData.get("seats")?.toString() || "0"),
            upload.path || "/posters/default-stage.svg",
        );

        const result = show.AddShow();
        if (result.success) {
            return Response.redirect("http://localhost:8000/admin", 303);
        }
        return await this.getAddShowPage(req, result.errors);
    }

    // EDIT SHOW
    public static async getEditShowPage(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return await this.getLoginPage("Please log in as Staff first.");
        }

        const url = new URL(req.url);
        const id = parseInt(url.searchParams.get("id") || "0");
        const show = clsShow.FindByID(id);
        if (!show) return new Response("Show not found", { status: 404 });

        const html = await Deno.readTextFile("./views/edit-show.html");
        const finalHtml = this.fillTemplate(html, {
            ERROR_MSG: "",
            ID: show.ShowID.toString(),
            POSTER_URL: this.escapeHtml(show.PosterPath),
            TITLE: this.escapeHtml(show.ShowTitle),
            DATE: show.ShowDate,
            PRICE: show.TicketPrice.toString(),
            SEATS: show.AvailableSeats.toString(),
        });
        return new Response(finalHtml, {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }

    public static async handleEditShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return Response.redirect("http://localhost:8000/login", 303);
        }

        const formData = await req.formData();
        const id = parseInt(formData.get("id")?.toString() || "0");
        const title = formData.get("title")?.toString() || "";
        const date = formData.get("date")?.toString() || "";
        const price = parseFloat(formData.get("price")?.toString() || "0");
        const seats = parseInt(formData.get("seats")?.toString() || "0");
        let posterPath = formData.get("existingPoster")?.toString() ||
            "/posters/default-stage.svg";
        const removePoster = formData.get("removePoster") === "1";

        if (removePoster) {
            clsShow.RemovePoster(id);
            posterPath = "/posters/default-stage.svg";
        } else {
            const upload = await this.saveUploadedPoster(
                formData.get("posterFile"),
            );
            if (upload.error) {
                const html = await Deno.readTextFile("./views/edit-show.html");
                return new Response(
                    this.fillTemplate(html, {
                        ERROR_MSG: this.formatErrors([upload.error]),
                        ID: id.toString(),
                        POSTER_URL: this.escapeHtml(posterPath),
                        TITLE: this.escapeHtml(title),
                        DATE: this.escapeHtml(date),
                        PRICE: price.toString(),
                        SEATS: seats.toString(),
                    }),
                    { headers: { "content-type": "text/html; charset=utf-8" } },
                );
            }
            if (upload.path) posterPath = upload.path;
        }

        const result = clsShow.UpdateShow(
            id,
            title,
            date,
            price,
            seats,
            posterPath,
        );
        if (result.success) {
            return Response.redirect("http://localhost:8000/admin", 303);
        }

        const html = await Deno.readTextFile("./views/edit-show.html");
        const finalHtml = this.fillTemplate(html, {
            ERROR_MSG: this.formatErrors(result.errors),
            ID: id.toString(),
            POSTER_URL: this.escapeHtml(posterPath),
            TITLE: this.escapeHtml(title),
            DATE: this.escapeHtml(date),
            PRICE: price.toString(),
            SEATS: seats.toString(),
        });
        return new Response(finalHtml, {
            headers: { "content-type": "text/html; charset=utf-8" },
        });
    }

    public static async handleDeletePoster(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return Response.redirect("http://localhost:8000/login", 303);
        }
        const formData = await req.formData();
        clsShow.RemovePoster(parseInt(formData.get("id")?.toString() || "0"));
        return Response.redirect("http://localhost:8000/admin", 303);
    }

    public static async handleDeactivateShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return Response.redirect("http://localhost:8000/login", 303);
        }
        const formData = await req.formData();
        clsShow.DeactivateShow(parseInt(formData.get("id")?.toString() || "0"));
        return Response.redirect("http://localhost:8000/admin", 303);
    }

    public static async handleRestoreShow(req: Request): Promise<Response> {
        if (!this.isLoggedIn(req)) {
            return Response.redirect("http://localhost:8000/login", 303);
        }
        const formData = await req.formData();
        clsShow.RestoreShow(parseInt(formData.get("id")?.toString() || "0"));
        return Response.redirect("http://localhost:8000/admin", 303);
    }
}
