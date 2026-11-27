// MIDDLE LAYER: clsShow.ts    deno run --watch --allow-net --allow-read --allow-write server.ts
// Represents an individual performance entity, encapsulating input validation, CRUD, and poster management.

import db from "../db.ts";

export interface ShowRecord {
    ShowID: number;
    ShowTitle: string;
    ShowDate: string;
    TicketPrice: number;
    AvailableSeats: number;
    PosterPath: string;
    IsActive: boolean;
}

export class clsShow {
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
        posterPath: string = "/posters/default-stage.svg",
        isActive: boolean = true,
    ) {
        this.ShowTitle = title;
        this.ShowDate = date;
        this.TicketPrice = price;
        this.AvailableSeats = seats;
        this.PosterPath = posterPath || "/posters/default-stage.svg";
        this.IsActive = isActive;
    }

    public static logAction(
        showId: number,
        action: string,
        details: string,
    ): void {
        db.query(
            "INSERT INTO tblShowAudit (ShowID, ActionType, Details, CreatedAt) VALUES (?, ?, ?, ?)",
            [
                showId,
                action,
                details,
                new Date().toISOString().replace("T", " ").slice(0, 19),
            ],
        );
    }

    // Validates all attributes before any database write
    public Validate(): string[] {
        const errors: string[] = [];

        if (!this.ShowTitle || this.ShowTitle.trim().length < 2) {
            errors.push(
                "Movie / Show Title must be at least 2 characters long.",
            );
        }
        if (this.ShowTitle.trim().length > 100) {
            errors.push("Movie / Show Title must be 100 characters or fewer.");
        }
        if (
            !this.ShowDate || !/^\d{4}-\d{2}-\d{2}$/.test(this.ShowDate.trim())
        ) {
            errors.push("Please select a valid Show Date (YYYY-MM-DD).");
        }
        if (isNaN(this.TicketPrice) || this.TicketPrice <= 0) {
            errors.push("Ticket Price must be greater than $0.00.");
        }
        if (isNaN(this.AvailableSeats) || this.AvailableSeats < 0) {
            errors.push("Available Seats cannot be negative.");
        }

        return errors;
    }

    // CREATE
    public AddShow(): { success: boolean; errors: string[] } {
        const errors = this.Validate();
        if (errors.length > 0) return { success: false, errors };

        try {
            db.query(
                "INSERT INTO tblShow (ShowTitle, ShowDate, TicketPrice, AvailableSeats, PosterPath, IsActive) VALUES (?, ?, ?, ?, ?, ?)",
                [
                    this.ShowTitle.trim(),
                    this.ShowDate.trim(),
                    this.TicketPrice,
                    this.AvailableSeats,
                    this.PosterPath,
                    this.IsActive ? 1 : 0,
                ],
            );
            const newId = db.lastInsertRowId;
            clsShow.logAction(
                newId,
                "ADD",
                `Scheduled "${this.ShowTitle.trim()}" on ${this.ShowDate} ($${
                    this.TicketPrice.toFixed(2)
                }).`,
            );
            return { success: true, errors: [] };
        } catch (_err) {
            return {
                success: false,
                errors: ["Database error occurred while saving the show."],
            };
        }
    }

    // FIND BY ID
    public static FindByID(id: number): ShowRecord | null {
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

    // UPDATE
    public static UpdateShow(
        id: number,
        title: string,
        date: string,
        price: number,
        seats: number,
        posterPath: string,
    ): { success: boolean; errors: string[] } {
        const temp = new clsShow(title, date, price, seats, posterPath);
        const errors = temp.Validate();
        if (errors.length > 0) return { success: false, errors };

        try {
            db.query(
                "UPDATE tblShow SET ShowTitle = ?, ShowDate = ?, TicketPrice = ?, AvailableSeats = ?, PosterPath = ? WHERE ShowID = ?",
                [title.trim(), date.trim(), price, seats, posterPath, id],
            );
            clsShow.logAction(
                id,
                "UPDATE",
                `Updated "${title.trim()}" -> Date: ${date}, Price: $${
                    price.toFixed(2)
                }, Seats: ${seats}.`,
            );
            return { success: true, errors: [] };
        } catch (_err) {
            return {
                success: false,
                errors: ["Database error occurred while updating the show."],
            };
        }
    }

    // DELETE CUSTOM POSTER (resets to default poster)
    public static RemovePoster(id: number): void {
        const existing = this.FindByID(id);
        if (!existing) return;

        if (existing.PosterPath.startsWith("/uploads/")) {
            try {
                Deno.removeSync(`./publics${existing.PosterPath}`);
            } catch {
                // Ignore if already deleted
            }
        }

        db.query(
            "UPDATE tblShow SET PosterPath = '/posters/default-stage.svg' WHERE ShowID = ?",
            [id],
        );
        clsShow.logAction(
            id,
            "POSTER_DELETE",
            `Deleted custom poster for "${existing.ShowTitle}".`,
        );
    }

    // SOFT DELETE & RESTORE
    public static DeactivateShow(id: number): void {
        db.query("UPDATE tblShow SET IsActive = 0 WHERE ShowID = ?", [id]);
        clsShow.logAction(
            id,
            "CANCEL",
            `Cancelled show #${id} (IsActive = 0).`,
        );
    }

    public static RestoreShow(id: number): void {
        db.query("UPDATE tblShow SET IsActive = 1 WHERE ShowID = ?", [id]);
        clsShow.logAction(
            id,
            "RESTORE",
            `Restored show #${id} (IsActive = 1).`,
        );
    }
}
