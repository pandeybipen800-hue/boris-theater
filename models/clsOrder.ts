// Order model - ticket booking, seat locking, 10% loyalty discount, and seat sync (Dibash)

import { db } from "../db.ts";

export class clsOrder {
  OrderID: number;
  CustomerID: number;
  ShowID: number;
  TicketCount: number;
  SeatNumbers: string;
  OrderDate: string;
  OrderStatus: string;
  TotalAmount: number;
  IsPaid: number;

  // Joined display properties
  CustomerName = "";
  CustomerEmail = "";
  ShowTitle = "";
  ShowDate = "";

  constructor(
    orderId = 0,
    customerId = 0,
    showId = 0,
    ticketCount = 1,
    orderDate = "",
    orderStatus = "Confirmed",
    totalAmount = 0,
    isPaid = 1,
    seatNumbers = "",
  ) {
    this.OrderID = orderId;
    this.CustomerID = customerId;
    this.ShowID = showId;
    this.TicketCount = Number(ticketCount) || 1;
    this.SeatNumbers = seatNumbers.trim();
    this.OrderDate = orderDate;
    this.OrderStatus = orderStatus || "Confirmed";
    this.TotalAmount = Number(totalAmount) || 0;
    this.IsPaid = isPaid ? 1 : 0;
  }

  // Parse comma-separated seat codes into a clean list (e.g. ["A1", "A2"])
  static parseSeatList(seatStr: string): string[] {
    return seatStr
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[A-F](10|[1-9])$/.test(s));
  }

  // Get all already-booked (unavailable) seat codes for a specific show
  static getBookedSeatsForShow(showId: number): string[] {
    const rows = [
      ...db.query<[string]>(
        `SELECT COALESCE(SeatNumbers, '')
         FROM tblOrder
         WHERE ShowID = ? AND OrderStatus != 'Cancelled'`,
        [showId],
      ),
    ];

    const booked = new Set<string>();
    for (const [seatStr] of rows) {
      for (const code of clsOrder.parseSeatList(seatStr)) {
        booked.add(code);
      }
    }
    return [...booked];
  }

  // Create ticket order, lock selected seats, apply 10% VIP discount, and deduct available seats
  createBooking(): { ok: boolean; errors?: string[]; id?: number } {
    const errors: string[] = [];

    if (!this.CustomerID || this.CustomerID <= 0) {
      errors.push("Please sign in or select a valid customer account.");
    }
    if (!this.ShowID || this.ShowID <= 0) {
      errors.push("Please select a valid show.");
    }

    const selectedSeats = clsOrder.parseSeatList(this.SeatNumbers);
    if (selectedSeats.length === 0) {
      errors.push("Please select at least 1 seat from the seating map.");
    } else if (selectedSeats.length > 20) {
      errors.push("You can book a maximum of 20 seats per order.");
    } else {
      this.TicketCount = selectedSeats.length;
      this.SeatNumbers = selectedSeats.join(", ");
    }

    if (errors.length > 0) return { ok: false, errors };

    const custRows = [
      ...db.query<[number, number]>(
        "SELECT CustomerID, IsLoyaltyMember FROM tblCustomer WHERE CustomerID = ?",
        [this.CustomerID],
      ),
    ];
    if (custRows.length === 0) {
      return { ok: false, errors: ["Selected customer account does not exist."] };
    }
    const isLoyalty = custRows[0][1] === 1;

    const showRows = [
      ...db.query<[number, number, number, number]>(
        "SELECT ShowID, TicketPrice, AvailableSeats, IsActive FROM tblShow WHERE ShowID = ?",
        [this.ShowID],
      ),
    ];
    if (showRows.length === 0) {
      return { ok: false, errors: ["Selected show does not exist."] };
    }
    const [, ticketPrice, availableSeats, isActive] = showRows[0];

    if (!isActive) {
      return { ok: false, errors: ["This show is no longer active for booking."] };
    }
    if (availableSeats < this.TicketCount) {
      return { ok: false, errors: [`Only ${availableSeats} seats left for this show.`] };
    }

    // Prevent double-booking any seat already taken by another active order
    const alreadyBooked = new Set(clsOrder.getBookedSeatsForShow(this.ShowID));
    const conflictSeats = selectedSeats.filter((s) => alreadyBooked.has(s));
    if (conflictSeats.length > 0) {
      return {
        ok: false,
        errors: [`Seat(s) ${conflictSeats.join(", ")} were just booked by someone else. Please pick different seats.`],
      };
    }

    const subtotal = ticketPrice * this.TicketCount;
    this.TotalAmount = Number((isLoyalty ? subtotal * 0.9 : subtotal).toFixed(2));
    const orderDate = this.OrderDate || new Date().toISOString().slice(0, 19).replace("T", " ");

    try {
      db.query("BEGIN TRANSACTION");
      db.query(
        `INSERT INTO tblOrder (CustomerID, ShowID, TicketCount, SeatNumbers, OrderDate, OrderStatus, TotalAmount, IsPaid)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          this.CustomerID,
          this.ShowID,
          this.TicketCount,
          this.SeatNumbers,
          orderDate,
          this.OrderStatus,
          this.TotalAmount,
          this.IsPaid,
        ],
      );
      const [[newId]] = db.query<[number]>("SELECT last_insert_rowid()");

      if (this.OrderStatus !== "Cancelled") {
        db.query(
          "UPDATE tblShow SET AvailableSeats = MAX(0, AvailableSeats - ?) WHERE ShowID = ?",
          [this.TicketCount, this.ShowID],
        );
      }
      db.query("COMMIT");

      this.OrderID = newId;
      this.OrderDate = orderDate;
      return { ok: true, id: newId };
    } catch (err) {
      try {
        db.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, errors: [`Booking failed: ${msg}`] };
    }
  }

  // Update order status and payment, freeing or re-locking seats if status changes
  static updateStatus(orderId: number, newStatus: string, isPaid: number): boolean {
    const rows = [
      ...db.query<[number, number, string]>(
        "SELECT ShowID, TicketCount, OrderStatus FROM tblOrder WHERE OrderID = ?",
        [orderId],
      ),
    ];
    if (rows.length === 0) return false;
    const [showId, ticketCount, oldStatus] = rows[0];

    db.query("BEGIN TRANSACTION");
    try {
      db.query(
        "UPDATE tblOrder SET OrderStatus = ?, IsPaid = ? WHERE OrderID = ?",
        [newStatus, isPaid ? 1 : 0, orderId],
      );

      if (oldStatus !== "Cancelled" && newStatus === "Cancelled") {
        db.query("UPDATE tblShow SET AvailableSeats = AvailableSeats + ? WHERE ShowID = ?", [
          ticketCount,
          showId,
        ]);
      } else if (oldStatus === "Cancelled" && newStatus !== "Cancelled") {
        db.query(
          "UPDATE tblShow SET AvailableSeats = MAX(0, AvailableSeats - ?) WHERE ShowID = ?",
          [ticketCount, showId],
        );
      }
      db.query("COMMIT");
      return true;
    } catch {
      try {
        db.query("ROLLBACK");
      } catch {
        // ignore
      }
      return false;
    }
  }

  // Delete order and restore seats if it was not cancelled
  static deleteById(orderId: number): boolean {
    const rows = [
      ...db.query<[number, number, string]>(
        "SELECT ShowID, TicketCount, OrderStatus FROM tblOrder WHERE OrderID = ?",
        [orderId],
      ),
    ];
    if (rows.length === 0) return false;
    const [showId, ticketCount, status] = rows[0];

    db.query("BEGIN TRANSACTION");
    try {
      db.query("DELETE FROM tblOrder WHERE OrderID = ?", [orderId]);
      if (status !== "Cancelled") {
        db.query("UPDATE tblShow SET AvailableSeats = AvailableSeats + ? WHERE ShowID = ?", [
          ticketCount,
          showId,
        ]);
      }
      db.query("COMMIT");
      return true;
    } catch {
      try {
        db.query("ROLLBACK");
      } catch {
        // ignore
      }
      return false;
    }
  }
}