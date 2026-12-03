// MIDDLE LAYER: clsShowCollection.ts   (Show Management - Bipen Pandey)
// Works with many shows at once: List, Filter, Search, Sort, audit history,
// dashboard statistics and CSV export.

import db from "../db.ts";
import type { ShowRecord } from "./clsShow.ts";

export interface AuditRecord {
    AuditID: number;
    ShowID: number;
    ActionType: string;
    Details: string;
    CreatedAt: string;
}

export interface ShowFilterOptions {
    search?: string;
    showId?: number;
    maxPrice?: number;
    schedule?: "all" | "now_showing" | "upcoming";
    availableOnly?: boolean;
    status?: "active" | "inactive" | "all";
    sortBy?: "date_asc" | "price_asc" | "price_desc";
    today?: string; // YYYY-MM-DD, lets the tests use a fixed date
}

export interface ShowStatistics {
    total: number;
    active: number;
    cancelled: number;
    soldOut: number;
    nowShowing: number;
    upcoming: number;
    seatsAvailable: number;
}

export type ScheduleCategory = "Ended" | "Now Showing" | "Upcoming";

export class clsShowCollection {
    private static todayString(): string {
        return new Date().toISOString().split("T")[0];
    }

    // Last day that still counts as "Now Showing" (today + 30 days)
    private static cutoffString(today: string): string {
        const date = new Date(`${today}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + 30);
        return date.toISOString().split("T")[0];
    }

    // Past date = Ended, today to +30 days = Now Showing, later = Upcoming
    public static getScheduleCategory(
        showDate: string,
        today: string = clsShowCollection.todayString(),
    ): ScheduleCategory {
        if (showDate < today) return "Ended";
        return showDate <= clsShowCollection.cutoffString(today) ? "Now Showing" : "Upcoming";
    }

    private static mapRows(rows: unknown[][]): ShowRecord[] {
        return rows.map((r) => ({
            ShowID: r[0] as number,
            ShowTitle: r[1] as string,
            ShowDate: r[2] as string,
            TicketPrice: r[3] as number,
            AvailableSeats: r[4] as number,
            PosterPath: r[5] as string,
            IsActive: r[6] === 1,
        }));
    }

    // LIST + FILTER + SEARCH + SORT (every value is passed as a SQL parameter)
    public static FilterShows(options: ShowFilterOptions = {}): ShowRecord[] {
        let sql =
            "SELECT ShowID, ShowTitle, ShowDate, TicketPrice, AvailableSeats, PosterPath, IsActive FROM tblShow WHERE 1=1";
        const params: (string | number)[] = [];

        const status = options.status || "active";
        if (status === "active") sql += " AND IsActive = 1";
        else if (status === "inactive") sql += " AND IsActive = 0";

        if (options.showId !== undefined && Number.isInteger(options.showId) && options.showId > 0) {
            sql += " AND ShowID = ?";
            params.push(options.showId);
        }

        if (options.search && options.search.trim() !== "") {
            // Escape % and _ so they are searched as ordinary characters
            const text = options.search.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
            sql += " AND ShowTitle LIKE ? ESCAPE '\\'";
            params.push(`%${text}%`);
        }

        if (options.maxPrice !== undefined && Number.isFinite(options.maxPrice) && options.maxPrice > 0) {
            sql += " AND TicketPrice <= ?";
            params.push(options.maxPrice);
        }

        const today = options.today || clsShowCollection.todayString();
        const cutoff = clsShowCollection.cutoffString(today);
        if (options.schedule === "now_showing") {
            sql += " AND ShowDate >= ? AND ShowDate <= ?";
            params.push(today, cutoff);
        } else if (options.schedule === "upcoming") {
            sql += " AND ShowDate > ?";
            params.push(cutoff);
        }

        if (options.availableOnly) sql += " AND AvailableSeats > 0";

        if (options.sortBy === "price_asc") sql += " ORDER BY TicketPrice ASC, ShowDate ASC";
        else if (options.sortBy === "price_desc") sql += " ORDER BY TicketPrice DESC, ShowDate ASC";
        else sql += " ORDER BY ShowDate ASC, ShowID ASC";

        return clsShowCollection.mapRows(db.query(sql, params) as unknown[][]);
    }

    // Newest audit entries first; the limit is kept between 1 and 500
    public static GetAuditLogs(limit: number = 10, showId?: number): AuditRecord[] {
        const safeLimit = Number.isFinite(limit) ? Math.min(500, Math.max(1, Math.trunc(limit))) : 10;
        let sql = "SELECT AuditID, ShowID, ActionType, Details, CreatedAt FROM tblShowAudit";
        const params: number[] = [];
        if (showId !== undefined) {
            sql += " WHERE ShowID = ?";
            params.push(showId);
        }
        sql += " ORDER BY AuditID DESC LIMIT ?";
        params.push(safeLimit);

        return (db.query(sql, params) as unknown[][]).map((r) => ({
            AuditID: r[0] as number,
            ShowID: r[1] as number,
            ActionType: r[2] as string,
            Details: r[3] as string,
            CreatedAt: r[4] as string,
        }));
    }

    // Figures shown at the top of the staff dashboard
    public static GetStatistics(today: string = clsShowCollection.todayString()): ShowStatistics {
        const all = clsShowCollection.FilterShows({ status: "all" });
        const live = all.filter((s) => s.IsActive);
        const inCategory = (c: ScheduleCategory) =>
            live.filter((s) => clsShowCollection.getScheduleCategory(s.ShowDate, today) === c).length;
        return {
            total: all.length,
            active: live.length,
            cancelled: all.length - live.length,
            soldOut: live.filter((s) => s.AvailableSeats === 0).length,
            nowShowing: inCategory("Now Showing"),
            upcoming: inCategory("Upcoming"),
            seatsAvailable: live.reduce((sum, s) => sum + s.AvailableSeats, 0),
        };
    }

    // Builds a CSV report. Cells starting with = + - @ get an apostrophe so Excel
    // cannot run them as formulas.
    public static ExportShowsCsv(
        shows: ShowRecord[],
        today: string = clsShowCollection.todayString(),
    ): string {
        const cell = (value: string): string => {
            const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
            return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
        };
        const lines = ["ShowID,ShowTitle,ShowDate,TicketPrice,AvailableSeats,Status,Schedule"];
        for (const s of shows) {
            lines.push([
                String(s.ShowID),
                cell(s.ShowTitle),
                s.ShowDate,
                s.TicketPrice.toFixed(2),
                String(s.AvailableSeats),
                s.IsActive ? "Live" : "Cancelled",
                clsShowCollection.getScheduleCategory(s.ShowDate, today),
            ].join(","));
        }
        return lines.join("\r\n");
    }
}
