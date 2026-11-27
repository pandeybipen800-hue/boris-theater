// Order collection - loads joined order records and calculates paid revenue (Dibash)

import { db } from "../db.ts";
import { clsOrder } from "./clsOrder.ts";

export class clsOrderCollection {
  items: clsOrder[] = [];

  // Load orders joined with customer and show info
  loadAll(statusFilter = "ALL", searchQuery = ""): clsOrder[] {
    const cleanSearch = searchQuery.trim().toLowerCase();
    const rows = [
      ...db.query<[number, number, number, number, string, string, string, number, number, string, string, string, string]>(
        `SELECT o.OrderID, o.CustomerID, o.ShowID, o.TicketCount, COALESCE(o.SeatNumbers, ''),
                o.OrderDate, o.OrderStatus, o.TotalAmount, o.IsPaid,
                c.FullName, c.EmailAddress, s.ShowTitle, s.ShowDate
         FROM tblOrder o
         JOIN tblCustomer c ON o.CustomerID = c.CustomerID
         JOIN tblShow s ON o.ShowID = s.ShowID
         ORDER BY o.OrderID DESC`,
      ),
    ];

    this.items = rows
      .map(([orderId, custId, showId, count, seats, date, status, total, paid, custName, custEmail, showTitle, showDate]) => {
        const order = new clsOrder(orderId, custId, showId, count, date, status, total, paid, seats);
        order.CustomerName = custName;
        order.CustomerEmail = custEmail;
        order.ShowTitle = showTitle;
        order.ShowDate = showDate;
        return order;
      })
      .filter((o) => {
        if (statusFilter && statusFilter !== "ALL" && o.OrderStatus !== statusFilter) {
          return false;
        }
        if (!cleanSearch) return true;
        return (
          String(o.OrderID).includes(cleanSearch) ||
          o.CustomerName.toLowerCase().includes(cleanSearch) ||
          o.CustomerEmail.toLowerCase().includes(cleanSearch) ||
          o.ShowTitle.toLowerCase().includes(cleanSearch) ||
          o.SeatNumbers.toLowerCase().includes(cleanSearch)
        );
      });

    return this.items;
  }

  // Sum revenue from all non-cancelled paid orders
  getTotalRevenue(): number {
    const [[total]] = db.query<[number]>(
      `SELECT COALESCE(SUM(TotalAmount), 0)
       FROM tblOrder
       WHERE IsPaid = 1 AND OrderStatus != 'Cancelled'`,
    );
    return Number(total) || 0;
  }
}