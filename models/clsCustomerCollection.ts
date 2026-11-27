import { db } from "../db.ts";
import { clsCustomer } from "./clsCustomer.ts";

export class clsCustomerCollection {
  items: clsCustomer[] = [];

  loadAll(search = "", loyaltyOnly = false): clsCustomer[] {
    const term = `%${search.trim()}%`;
    let sql = `
      SELECT CustomerID, FullName, EmailAddress, PhoneNumber, DateJoined, IsLoyaltyMember
      FROM tblCustomer
      WHERE (FullName LIKE ? OR EmailAddress LIKE ? OR PhoneNumber LIKE ?)
    `;
    if (loyaltyOnly) {
      sql += " AND IsLoyaltyMember = 1";
    }
    sql += " ORDER BY CustomerID DESC";

    const rows = [
      ...db.query<[number, string, string, string, string, number]>(sql, [term, term, term]),
    ];

    this.items = rows.map(
      ([id, name, email, phone, joined, loyalty]) =>
        new clsCustomer(id, name, email, phone, joined, loyalty),
    );
    return this.items;
  }

  toCSV(): string {
    const header = "CustomerID,FullName,EmailAddress,PhoneNumber,DateJoined,IsLoyaltyMember";
    const lines = this.items.map((c) => {
      const safeName = `"${c.FullName.replaceAll('"', '""')}"`;
      const safeEmail = `"${c.EmailAddress.replaceAll('"', '""')}"`;
      const safePhone = `"${c.PhoneNumber.replaceAll('"', '""')}"`;
      return `${c.CustomerID},${safeName},${safeEmail},${safePhone},"${c.DateJoined}",${c.IsLoyaltyMember ? "Yes" : "No"}`;
    });
    return [header, ...lines].join("\n");
  }

  getCount(): number {
    return this.items.length;
  }
}