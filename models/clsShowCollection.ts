// MIDDLE LAYER: clsShowCollection.ts
// Collection manager class handling Now Showing vs. Upcoming schedule filtering, search, and audit logs.

import db from "../db.ts";
import { ShowRecord } from "./clsShow.ts";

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
}

export class clsShowCollection {
    // Determines whether a show date is "Now Showing" (within 30 days) or "Upcoming" (beyond 30 days)
    public static getScheduleCategory(
        showDate: string,
    ): "Now Showing" | "Upcoming" {
        const today = new Date();
        const cutoff =
            new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
                .split("T")[0];
        return showDate <= cutoff ? "Now Showing" : "Upcoming";
    }

    // Filters shows by Now Showing vs. Upcoming, Title, ShowID, Max Price, Available Seats, and Sort order
    public static FilterShows(options: ShowFilterOptions = {}): ShowRecord[] {
        let sql =
            "SELECT ShowID, ShowTitle, ShowDate, TicketPrice, AvailableSeats, PosterPath, IsActive FROM tblShow WHERE 1=1";
        const params: (string | number)[] = [];

        const status = options.status || "active";
        if (status === "active") {
            sql += " AND IsActive = 1";
        } else if (status === "inactive") {
            sql += " AND IsActive = 0";
        }

        if (options.showId && !isNaN(options.showId) && options.showId > 0) {
            sql += " AND ShowID = ?";
            params.push(options.showId);
        }

        if (options.search && options.search.trim() !== "") {
            sql += " AND ShowTitle LIKE ?";
            params.push(`%${options.search.trim()}%`);
        }

        if (
            options.maxPrice !== undefined && !isNaN(options.maxPrice) &&
            options.maxPrice > 0
        ) {
            sql += " AND TicketPrice <= ?";
            params.push(options.maxPrice);
        }

        // Schedule Filter: Now Showing (within next 30 days) vs Upcoming (advance dates > 30 days)
        const today = new Date();
        const todayStr = today.toISOString().split("T")[0];
        const cutoffStr =
            new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
                .split("T")[0];

        if (options.schedule === "now_showing") {
            sql += " AND ShowDate >= ? AND ShowDate <= ?";
            params.push(todayStr, cutoffStr);
        } else if (options.schedule === "upcoming") {
            sql += " AND ShowDate > ?";
            params.push(cutoffStr);
        }

        if (options.availableOnly) {
            sql += " AND AvailableSeats > 0";
        }

        if (options.sortBy === "price_asc") {
            sql += " ORDER BY TicketPrice ASC, ShowDate ASC";
        } else if (options.sortBy === "price_desc") {
            sql += " ORDER BY TicketPrice DESC, ShowDate ASC";
        } else {
            sql += " ORDER BY ShowDate ASC, ShowID ASC";
        }

        return [...db.query(sql, params)].map((r) => ({
            ShowID: r[0] as number,
            ShowTitle: r[1] as string,
            ShowDate: r[2] as string,
            TicketPrice: r[3] as number,
            AvailableSeats: r[4] as number,
            PosterPath: r[5] as string,
            IsActive: r[6] === 1,
        }));
    }

    public static GetAuditLogs(): AuditRecord[] {
        return [...db.query(
            "SELECT AuditID, ShowID, ActionType, Details, CreatedAt FROM tblShowAudit ORDER BY AuditID DESC LIMIT 10",
        )].map((r) => ({
            AuditID: r[0] as number,
            ShowID: r[1] as number,
            ActionType: r[2] as string,
            Details: r[3] as string,
            CreatedAt: r[4] as string,
        }));
    }
}
