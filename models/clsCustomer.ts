// Customer model - validation, registration, lookup, and order history (Ranjit)

import { db } from "../db.ts";

export interface CustomerOrderItem {
  OrderID: number;
  ShowTitle: string;
  ShowDate: string;
  TicketCount: number;
  SeatNumbers: string;
  TotalAmount: number;
  OrderStatus: string;
  OrderDate: string;
}

export class clsCustomer {
  CustomerID: number;
  FullName: string;
  EmailAddress: string;
  PhoneNumber: string;
  DateJoined: string;
  IsLoyaltyMember: number;

  constructor(
    customerId = 0,
    fullName = "",
    emailAddress = "",
    phoneNumber = "",
    dateJoined = "",
    isLoyaltyMember = 0,
  ) {
    this.CustomerID = customerId;
    this.FullName = fullName.trim();
    this.EmailAddress = emailAddress.trim().toLowerCase();
    this.PhoneNumber = phoneNumber.trim();
    this.DateJoined = dateJoined;
    this.IsLoyaltyMember = isLoyaltyMember ? 1 : 0;
  }

  // Validate customer fields before saving
  validate(): string[] {
    const errors: string[] = [];

    if (!this.FullName || this.FullName.length < 2) {
      errors.push("Full name must be at least 2 characters.");
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!this.EmailAddress || !emailRegex.test(this.EmailAddress)) {
      errors.push("Please enter a valid email address.");
    }
    const phoneDigits = this.PhoneNumber.replace(/\D/g, "");
    if (!/^[+\d\s\-()]+$/.test(this.PhoneNumber) || phoneDigits.length < 6 || phoneDigits.length > 15) {
      errors.push("Please enter a valid phone number (6–15 digits, e.g. +45 20 11 22 33).");
    }

    const existing = [
      ...db.query<[number]>(
        `SELECT CustomerID FROM tblCustomer WHERE LOWER(EmailAddress) = ? AND CustomerID != ?`,
        [this.EmailAddress, this.CustomerID],
      ),
    ];
    if (existing.length > 0) {
      errors.push("This email address is already registered.");
    }

    return errors;
  }

  // Insert new customer or update existing customer
  save(): { ok: boolean; errors?: string[]; id?: number } {
    const errors = this.validate();
    if (errors.length > 0) {
      return { ok: false, errors };
    }

    try {
      if (this.CustomerID === 0) {
        const joinedDate = this.DateJoined || new Date().toISOString().slice(0, 19).replace("T", " ");
        db.query(
          `INSERT INTO tblCustomer (FullName, EmailAddress, PhoneNumber, DateJoined, IsLoyaltyMember)
           VALUES (?, ?, ?, ?, ?)`,
          [this.FullName, this.EmailAddress, this.PhoneNumber, joinedDate, this.IsLoyaltyMember],
        );
        const [[newId]] = db.query<[number]>("SELECT last_insert_rowid()");
        this.CustomerID = newId;
        this.DateJoined = joinedDate;
        return { ok: true, id: newId };
      } else {
        db.query(
          `UPDATE tblCustomer
           SET FullName = ?, EmailAddress = ?, PhoneNumber = ?, IsLoyaltyMember = ?
           WHERE CustomerID = ?`,
          [this.FullName, this.EmailAddress, this.PhoneNumber, this.IsLoyaltyMember, this.CustomerID],
        );
        return { ok: true, id: this.CustomerID };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, errors: [`Database error: ${msg}`] };
    }
  }

  // Find customer by ID
  static findById(id: number): clsCustomer | null {
    const rows = [
      ...db.query<[number, string, string, string, string, number]>(
        `SELECT CustomerID, FullName, EmailAddress, PhoneNumber, DateJoined, IsLoyaltyMember
         FROM tblCustomer WHERE CustomerID = ?`,
        [id],
      ),
    ];
    if (rows.length === 0) return null;
    const [cid, name, email, phone, joined, loyalty] = rows[0];
    return new clsCustomer(cid, name, email, phone, joined, loyalty);
  }

  // Find customer by email for login
  static findByEmail(email: string): clsCustomer | null {
    const clean = email.trim().toLowerCase();
    const rows = [
      ...db.query<[number, string, string, string, string, number]>(
        `SELECT CustomerID, FullName, EmailAddress, PhoneNumber, DateJoined, IsLoyaltyMember
         FROM tblCustomer WHERE LOWER(EmailAddress) = ?`,
        [clean],
      ),
    ];
    if (rows.length === 0) return null;
    const [cid, name, em, phone, joined, loyalty] = rows[0];
    return new clsCustomer(cid, name, em, phone, joined, loyalty);
  }

  // Delete customer record
  static deleteById(id: number): boolean {
    db.query("DELETE FROM tblCustomer WHERE CustomerID = ?", [id]);
    return true;
  }

  // Get ticket bookings (including seat numbers) for this customer
  getOrderHistory(): CustomerOrderItem[] {
    const rows = [
      ...db.query<[number, string, string, number, string, number, string, string]>(
        `SELECT o.OrderID, s.ShowTitle, s.ShowDate, o.TicketCount, COALESCE(o.SeatNumbers, ''), o.TotalAmount, o.OrderStatus, o.OrderDate
         FROM tblOrder o
         JOIN tblShow s ON o.ShowID = s.ShowID
         WHERE o.CustomerID = ?
         ORDER BY o.OrderID DESC`,
        [this.CustomerID],
      ),
    ];
    return rows.map(([OrderID, ShowTitle, ShowDate, TicketCount, SeatNumbers, TotalAmount, OrderStatus, OrderDate]) => ({
      OrderID,
      ShowTitle,
      ShowDate,
      TicketCount,
      SeatNumbers,
      TotalAmount,
      OrderStatus,
      OrderDate,
    }));
  }
}