// MIDDLE LAYER: clsShow.ts   (Show Management - Bipen Pandey)
// Represents one performance. Holds the validation rules and the single-record
// database actions: Add, Find, Update, Cancel, Restore, Delete and poster removal.
// Run the app: deno task start

import db from "../db.ts";

export const DEFAULT_POSTER = "/posters/default-stage.svg";

export interface ShowRecord {
    ShowID: number;
    ShowTitle: string;
    ShowDate: string;
    TicketPrice: number;
    AvailableSeats: number;
    PosterPath: string;
    IsActive: boolean;
}

export interface ShowResult {
    success: boolean;
    errors: string[];
    showId?: number;
}

export class clsShow {
    // Validation boundaries (also used by the test plan)
    public static readonly TITLE_MIN = 2;
    public static readonly TITLE_MAX = 100;
    public static readonly DATE_MIN = "2000-01-01";
    public static readonly DATE_MAX = "2100-12-31";
    public static readonly PRICE_MIN = 0.01;
    public static readonly PRICE_MAX = 10000;
    public static readonly SEATS_MIN = 0;
    public static readonly SEATS_MAX = 1000;

    public ShowID?: number;
    public ShowTitle: string;
    public ShowDate: string;
    public TicketPrice: number;
    public AvailableSeats: number;
    public PosterPath: string;
    public IsActive: boolean;

    constructor(
        title: string,
        date: string,
        price: number,
        seats: number,
        posterPath: string = DEFAULT_POSTER,
        isActive: boolean = true,
    ) {
        this.ShowTitle = title;
        this.ShowDate = date;
        this.TicketPrice = price;
        this.AvailableSeats = seats;
        this.PosterPath = posterPath === "" ? DEFAULT_POSTER : posterPath;
        this.IsActive = isActive;
    }

    // Writes one line to the audit trail table
    public static logAction(showId: number, action: string, details: string): void {
        db.query(
            "INSERT INTO tblShowAudit (ShowID, ActionType, Details, CreatedAt) VALUES (?, ?, ?, ?)",
            [showId, action, details, new Date().toISOString().replace("T", " ").slice(0, 19)],
        );
    }

    // True only for a real calendar day written as YYYY-MM-DD (rejects 2026-02-30)
    public static isValidCalendarDate(value: string): boolean {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const [y, m, d] = value.split("-").map(Number);
        const date = new Date(Date.UTC(2000, 0, 1));
        date.setUTCFullYear(y, m - 1, d); // works for every year, including 0001
        return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 &&
            date.getUTCDate() === d;
    }

    // Validates every attribute before any database write
    public Validate(): string[] {
        const errors: string[] = [];

        // ShowTitle (string)
        if (typeof this.ShowTitle !== "string") {
            errors.push("Movie / Show Title must be text.");
        } else if (this.ShowTitle.trim().length < clsShow.TITLE_MIN) {
            errors.push("Movie / Show Title must be at least 2 characters long.");
        } else if (this.ShowTitle.trim().length > clsShow.TITLE_MAX) {
            errors.push("Movie / Show Title must be 100 characters or fewer.");
        }

        // ShowDate (date)
        if (
            typeof this.ShowDate !== "string" ||
            !clsShow.isValidCalendarDate(this.ShowDate.trim())
        ) {
            errors.push("Please select a valid Show Date (YYYY-MM-DD).");
        } else if (
            this.ShowDate.trim() < clsShow.DATE_MIN || this.ShowDate.trim() > clsShow.DATE_MAX
        ) {
            errors.push("Show Date must be between 2000-01-01 and 2100-12-31.");
        }

        // TicketPrice (numeric, money)
        if (!Number.isFinite(this.TicketPrice)) {
            errors.push("Ticket Price must be a number.");
        } else if (this.TicketPrice < clsShow.PRICE_MIN || this.TicketPrice > clsShow.PRICE_MAX) {
            errors.push("Ticket Price must be between $0.01 and $10,000.00.");
        } else if (Math.abs(this.TicketPrice * 100 - Math.round(this.TicketPrice * 100)) > 1e-6) {
            errors.push("Ticket Price can have at most 2 decimal places.");
        }

        // AvailableSeats (numeric, whole number)
        if (!Number.isInteger(this.AvailableSeats)) {
            errors.push("Available Seats must be a whole number.");
        } else if (
            this.AvailableSeats < clsShow.SEATS_MIN || this.AvailableSeats > clsShow.SEATS_MAX
        ) {
            errors.push("Available Seats must be between 0 and 1,000.");
        }

        // IsActive (Boolean)
        if (typeof this.IsActive !== "boolean") {
            errors.push("Show status (IsActive) must be true or false.");
        }

        // PosterPath: only a plain file name inside /posters/ or /uploads/
        if (
            typeof this.PosterPath !== "string" ||
            !/^\/(posters|uploads)\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(this.PosterPath)
        ) {
            errors.push("Poster path is not valid.");
        }

        return errors;
    }

    // True when another show already has the same title (any letter case) on the same date
    private static isDuplicate(title: string, date: string, ignoreId: number = 0): boolean {
        const rows = db.query(
            "SELECT ShowID FROM tblShow WHERE LOWER(ShowTitle) = LOWER(?) AND ShowDate = ? AND ShowID <> ?",
            [title, date, ignoreId],
        );
        return rows.length > 0;
    }

    // CREATE
    public AddShow(): ShowResult {
        const errors = this.Validate();
        if (errors.length > 0) return { success: false, errors };

        const title = this.ShowTitle.trim();
        const date = this.ShowDate.trim();
        if (clsShow.isDuplicate(title, date)) {
            return { success: false, errors: [`"${title}" is already scheduled on ${date}.`] };
        }

        try {
            db.query(
                "INSERT INTO tblShow (ShowTitle, ShowDate, TicketPrice, AvailableSeats, PosterPath, IsActive) VALUES (?, ?, ?, ?, ?, ?)",
                [title, date, this.TicketPrice, this.AvailableSeats, this.PosterPath, this.IsActive ? 1 : 0],
            );
            const newId = Number(db.lastInsertRowId);
            this.ShowID = newId;
            clsShow.logAction(newId, "ADD", `Scheduled "${title}" on ${date} ($${this.TicketPrice.toFixed(2)}).`);
            return { success: true, errors: [], showId: newId };
        } catch (_err) {
            return { success: false, errors: ["Database error occurred while saving the show."] };
        }
    }

    // FIND BY ID
    public static FindByID(id: number): ShowRecord | null {
        if (!Number.isInteger(id) || id <= 0) return null;
        const rows = db.query(
            "SELECT ShowID, ShowTitle, ShowDate, TicketPrice, AvailableSeats, PosterPath, IsActive FROM tblShow WHERE ShowID = ?",
            [id],
        );
        if (rows.length === 0) return null;

        const r = rows[0];
        return {
            ShowID: r[0] as number,
            ShowTitle: r[1] as string,
            ShowDate: r[2] as string,
            TicketPrice: r[3] as number,
            AvailableSeats: r[4] as number,
            PosterPath: r[5] as string,
            IsActive: r[6] === 1,
        };
    }

    // UPDATE (keeps the current live / cancelled status)
    public static UpdateShow(
        id: number,
        title: string,
        date: string,
        price: number,
        seats: number,
        posterPath: string,
    ): ShowResult {
        const existing = clsShow.FindByID(id);
        if (!existing) return { success: false, errors: ["Show not found."] };

        const draft = new clsShow(title, date, price, seats, posterPath, existing.IsActive);
        const errors = draft.Validate();
        if (errors.length > 0) return { success: false, errors };

        if (clsShow.isDuplicate(title.trim(), date.trim(), id)) {
            return { success: false, errors: [`"${title.trim()}" is already scheduled on ${date.trim()}.`] };
        }

        try {
            db.query(
                "UPDATE tblShow SET ShowTitle = ?, ShowDate = ?, TicketPrice = ?, AvailableSeats = ?, PosterPath = ? WHERE ShowID = ?",
                [title.trim(), date.trim(), price, seats, draft.PosterPath, id],
            );
            clsShow.logAction(
                id,
                "UPDATE",
                `Updated "${title.trim()}" -> Date: ${date.trim()}, Price: $${price.toFixed(2)}, Seats: ${seats}.`,
            );
            return { success: true, errors: [], showId: id };
        } catch (_err) {
            return { success: false, errors: ["Database error occurred while updating the show."] };
        }
    }

    // Deletes an uploaded poster file, but only if no other show still uses it
    public static removePosterFile(posterPath: string, ownerId: number = 0): void {
        if (!/^\/uploads\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(posterPath)) return;
        const others = db.query(
            "SELECT ShowID FROM tblShow WHERE PosterPath = ? AND ShowID <> ?",
            [posterPath, ownerId],
        );
        if (others.length > 0) return;
        try {
            Deno.removeSync(`./publics${posterPath}`);
        } catch {
            // The file was already removed
        }
    }

    // DELETE CUSTOM POSTER (resets to the default poster)
    public static RemovePoster(id: number): boolean {
        const existing = clsShow.FindByID(id);
        if (!existing || existing.PosterPath === DEFAULT_POSTER) return false;

        clsShow.removePosterFile(existing.PosterPath, id);
        db.query("UPDATE tblShow SET PosterPath = ? WHERE ShowID = ?", [DEFAULT_POSTER, id]);
        clsShow.logAction(id, "POSTER_DELETE", `Deleted custom poster for "${existing.ShowTitle}".`);
        return true;
    }

    // SOFT DELETE: hides the show from the audience but keeps the record
    public static DeactivateShow(id: number): boolean {
        const existing = clsShow.FindByID(id);
        if (!existing || !existing.IsActive) return false;
        db.query("UPDATE tblShow SET IsActive = 0 WHERE ShowID = ?", [id]);
        clsShow.logAction(id, "CANCEL", `Cancelled show #${id} (IsActive = 0).`);
        return true;
    }

    // RESTORE a cancelled show
    public static RestoreShow(id: number): boolean {
        const existing = clsShow.FindByID(id);
        if (!existing || existing.IsActive) return false;
        db.query("UPDATE tblShow SET IsActive = 1 WHERE ShowID = ?", [id]);
        clsShow.logAction(id, "RESTORE", `Restored show #${id} (IsActive = 1).`);
        return true;
    }

    // PERMANENT DELETE: only for a cancelled show that has no ticket orders
    public static DeleteShow(id: number): ShowResult {
        const existing = clsShow.FindByID(id);
        if (!existing) return { success: false, errors: ["Show not found."] };
        if (existing.IsActive) {
            return { success: false, errors: ["Cancel the show before deleting it permanently."] };
        }
        const orders = db.query("SELECT COUNT(*) FROM tblOrder WHERE ShowID = ?", [id]);
        if (Number(orders[0][0]) > 0) {
            return { success: false, errors: ["This show has ticket orders, so it cannot be deleted."] };
        }
        db.query("DELETE FROM tblShow WHERE ShowID = ?", [id]);
        clsShow.removePosterFile(existing.PosterPath, id);
        clsShow.logAction(id, "DELETE", `Permanently deleted "${existing.ShowTitle}".`);
        return { success: true, errors: [], showId: id };
    }
}
