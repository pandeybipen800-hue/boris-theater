// Order controller - handles /api/booked-seats, seat-based /book redirect to login/signup, and admin orders (Dibash)

import db from "../db.ts";
import { clsOrder } from "../models/clsOrder.ts";
import { clsOrderCollection } from "../models/clsOrderCollection.ts";
import { clsCustomer } from "../models/clsCustomer.ts";
import { clsCustomerCollection } from "../models/clsCustomerCollection.ts";

function escapeHtml(str: unknown): string {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getCookies(req: Request): Record<string, string> {
  const header = req.headers.get("cookie") || "";
  const map: Record<string, string> = {};
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k) map[k] = decodeURIComponent(v.join("="));
  }
  return map;
}

function isStaffLoggedIn(req: Request): boolean {
  return Boolean(getCookies(req)["staff_auth"]);
}

async function renderView(filePath: string, vars: Record<string, string> = {}): Promise<Response> {
  let html = await Deno.readTextFile(filePath);
  for (const [key, val] of Object.entries(vars)) {
    html = html.replace(new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, "g"), val);
  }
  html = html.replace(/\{\{\s*[A-Z0-9_]+\s*\}\}/g, "");
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function buildAlertBox(messages: string[], type: "error" | "success"): string {
  if (messages.length === 0) return "";
  const isErr = type === "error";
  const bg = isErr ? "rgba(220, 38, 38, 0.16)" : "rgba(22, 163, 74, 0.16)";
  const border = isErr ? "#ef4444" : "#22c55e";
  const color = isErr ? "#fecaca" : "#bbf7d0";
  const list = messages.map((m) => `<div>${escapeHtml(m)}</div>`).join("");
  return `<div style="background:${bg};border:1px solid ${border};color:${color};padding:12px 16px;border-radius:10px;margin-bottom:16px;">${list}</div>`;
}

function buildBookingFormOptions(
  selectedCustomerId: number,
  selectedShowId: number,
  lockToCustomer: boolean,
) {
  const allCustomers = new clsCustomerCollection().loadAll();
  const customers = lockToCustomer
    ? allCustomers.filter((c) => c.CustomerID === selectedCustomerId)
    : allCustomers;

  const shows = [
    ...db.query<[number, string, string, number, number]>(
      `SELECT ShowID, ShowTitle, ShowDate, TicketPrice, AvailableSeats
       FROM tblShow WHERE IsActive = 1 ORDER BY ShowDate ASC`,
    ),
  ];

  const customerOptions = customers.length === 0
    ? `<option value="">No registered customers — please register first</option>`
    : customers
        .map(
          (c) =>
            `<option value="${c.CustomerID}" data-loyalty="${c.IsLoyaltyMember}" ${
              c.CustomerID === selectedCustomerId ? "selected" : ""
            }>${escapeHtml(c.FullName)} (${escapeHtml(c.EmailAddress)})${
              c.IsLoyaltyMember ? " — VIP 10% Off" : ""
            }</option>`,
        )
        .join("");

  const showOptions = shows.length === 0
    ? `<option value="" data-price="0">No active shows available</option>`
    : shows
        .map(
          ([sid, title, date, price, seats]) =>
            `<option value="${sid}" data-price="${price}" ${
              sid === selectedShowId ? "selected" : ""
            }>${escapeHtml(title)} — ${escapeHtml(date)} (${price.toFixed(2)} DKK | ${seats} seats left)</option>`,
        )
        .join("");

  const activeShow = shows.find(([sid]) => sid === selectedShowId) || shows[0];
  const activeCust = customers.find((c) => c.CustomerID === selectedCustomerId) || customers[0];
  const basePrice = activeShow ? activeShow[3] : 0;
  const discounted = activeCust?.IsLoyaltyMember ? basePrice * 0.9 : basePrice;

  return {
    customerOptions,
    showOptions,
    initialTotal: discounted.toFixed(2),
    activeShowId: activeShow ? activeShow[0] : 0,
  };
}

export async function handleOrderRoutes(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pathname = url.pathname;
  const method = req.method;
  const cookies = getCookies(req);

  // 1. JSON API: Return already-booked (unavailable) seat codes for a show
  if (pathname === "/api/booked-seats" && method === "GET") {
    const showId = Number(url.searchParams.get("showId") || 0);
    const bookedSeats = showId > 0 ? clsOrder.getBookedSeatsForShow(showId) : [];
    return new Response(JSON.stringify({ ok: true, showId, bookedSeats }), {
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }

  // 2. Ticket booking page (redirects unauthenticated customers to login/signup first)
  if (pathname === "/book") {
    const cookieCustomerId = Number(cookies["customer_id"] || 0);
    const staffLogged = isStaffLoggedIn(req);
    const loggedInCustomer = cookieCustomerId > 0 ? clsCustomer.findById(cookieCustomerId) : null;

    // If visitor is not logged in as a customer (and not a staff admin), redirect to login/signup
    if (!loggedInCustomer && !staffLogged) {
      const returnPath = `${pathname}${url.search}`;
      return Response.redirect(
        `${url.origin}/customer/login?notice=seat&returnTo=${encodeURIComponent(returnPath)}`,
        303,
      );
    }

    const queryShowId = Number(url.searchParams.get("showId") || url.searchParams.get("id") || 0);
    const querySeats = clsOrder.parseSeatList(url.searchParams.get("seats") || "");
    const queryTickets = querySeats.length > 0
      ? querySeats.length
      : Math.max(1, Math.min(20, Number(url.searchParams.get("tickets") || 1)));

    const lockToCustomer = Boolean(loggedInCustomer && !staffLogged);

    if (method === "GET") {
      const { customerOptions, showOptions, initialTotal, activeShowId } = buildBookingFormOptions(
        loggedInCustomer ? loggedInCustomer.CustomerID : 0,
        queryShowId,
        lockToCustomer,
      );
      const bookedSeats = activeShowId ? clsOrder.getBookedSeatsForShow(activeShowId) : [];

      return await renderView("./views/order-form.html", {
        ERROR_BOX: "",
        CUSTOMER_OPTIONS: customerOptions,
        SHOW_OPTIONS: showOptions,
        TICKET_COUNT: String(queryTickets),
        SELECTED_SEATS: querySeats.join(", "),
        BOOKED_SEATS_JSON: JSON.stringify(bookedSeats),
        INITIAL_TOTAL: initialTotal,
      });
    }

    if (method === "POST") {
      const form = await req.formData();
      const customerId = lockToCustomer && loggedInCustomer
        ? loggedInCustomer.CustomerID
        : Number(form.get("customerId") ?? form.get("CustomerID") ?? 0);
      const showId = Number(form.get("showId") ?? form.get("ShowID") ?? 0);
      const seatNumbers = String(form.get("seatNumbers") ?? form.get("SeatNumbers") ?? "").trim();
      const parsedSeats = clsOrder.parseSeatList(seatNumbers);
      const ticketCount = parsedSeats.length || Number(form.get("ticketCount") ?? 1);
      const isPaid = form.get("isPaid") === "0" ? 0 : 1;

      const order = new clsOrder(0, customerId, showId, ticketCount, "", "Confirmed", 0, isPaid, seatNumbers);
      const result = order.createBooking();

      if (!result.ok) {
        const { customerOptions, showOptions, initialTotal } = buildBookingFormOptions(
          customerId,
          showId,
          lockToCustomer,
        );
        const bookedSeats = showId ? clsOrder.getBookedSeatsForShow(showId) : [];

        return await renderView("./views/order-form.html", {
          ERROR_BOX: buildAlertBox(result.errors || ["Booking failed."], "error"),
          CUSTOMER_OPTIONS: customerOptions,
          SHOW_OPTIONS: showOptions,
          TICKET_COUNT: String(ticketCount || 1),
          SELECTED_SEATS: parsedSeats.join(", "),
          BOOKED_SEATS_JSON: JSON.stringify(bookedSeats),
          INITIAL_TOTAL: initialTotal,
        });
      }

      // If staff created a box-office order, return to /admin/orders; otherwise customer dashboard
      if (staffLogged && !loggedInCustomer) {
        return Response.redirect(`${url.origin}/admin/orders?msg=created`, 303);
      }

      return new Response(null, {
        status: 303,
        headers: {
          Location: "/customer/dashboard?msg=booked",
          "Set-Cookie": `customer_id=${customerId}; Path=/; HttpOnly; SameSite=Lax`,
        },
      });
    }
  }

  // 3. Staff admin: view all orders, booked seats, search, and revenue totals
  if (pathname === "/admin/orders") {
    if (!isStaffLoggedIn(req)) {
      return Response.redirect(`${url.origin}/login`, 303);
    }

    const search = url.searchParams.get("search") || "";
    const status = url.searchParams.get("status") || "ALL";
    const msg = url.searchParams.get("msg");

    const collection = new clsOrderCollection();
    const orders = collection.loadAll(status, search);
    const confirmedCount = orders.filter((o) => o.OrderStatus === "Confirmed").length;
    const totalRevenue = collection.getTotalRevenue();

    const successText = msg === "created"
      ? "Box office ticket booking created and seats locked."
      : msg === "updated"
      ? "Order status and seat availability updated."
      : msg === "deleted"
      ? "Order deleted and seats restored to available."
      : "";

    const orderRows = orders.length === 0
      ? `<tr><td colspan="8" style="text-align:center;opacity:0.75;padding:18px;">No orders found.</td></tr>`
      : orders
          .map(
            (o) => `
          <tr>
            <td>#${o.OrderID}</td>
            <td>
              <strong>${escapeHtml(o.CustomerName)}</strong><br/>
              <small style="opacity:0.75;">${escapeHtml(o.CustomerEmail)}</small>
            </td>
            <td>
              <strong>${escapeHtml(o.ShowTitle)}</strong><br/>
              <small style="opacity:0.75;">${escapeHtml(o.ShowDate)}</small>
            </td>
            <td>
              ${o.TicketCount} ticket(s)<br/>
              <small style="color:#f59e0b;font-weight:700;">Seats: ${escapeHtml(o.SeatNumbers || "General")}</small>
            </td>
            <td>${o.TotalAmount.toFixed(2)} DKK</td>
            <td>${o.IsPaid ? "Paid" : "Unpaid"}</td>
            <td><span class="badge">${escapeHtml(o.OrderStatus)}</span></td>
            <td>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <form method="POST" action="/admin/orders/edit" style="display:inline-flex;gap:4px;align-items:center;">
                  <input type="hidden" name="orderId" value="${o.OrderID}" />
                  <select name="orderStatus" style="padding:4px 6px;border-radius:6px;">
                    <option value="Confirmed" ${o.OrderStatus === "Confirmed" ? "selected" : ""}>Confirmed</option>
                    <option value="Pending" ${o.OrderStatus === "Pending" ? "selected" : ""}>Pending</option>
                    <option value="Cancelled" ${o.OrderStatus === "Cancelled" ? "selected" : ""}>Cancelled</option>
                  </select>
                  <select name="isPaid" style="padding:4px 6px;border-radius:6px;">
                    <option value="1" ${o.IsPaid === 1 ? "selected" : ""}>Paid</option>
                    <option value="0" ${o.IsPaid === 0 ? "selected" : ""}>Unpaid</option>
                  </select>
                  <button type="submit" class="btn btn-sm">Save</button>
                </form>
                <form method="POST" action="/admin/orders/delete" style="display:inline;" onsubmit="return confirm('Delete Order #${o.OrderID} and release its seats?');">
                  <input type="hidden" name="orderId" value="${o.OrderID}" />
                  <button type="submit" class="btn btn-sm btn-danger">Delete</button>
                </form>
              </div>
            </td>
          </tr>
        `,
          )
          .join("");

    return await renderView("./views/admin-orders.html", {
      SUCCESS_BOX: successText ? buildAlertBox([successText], "success") : "",
      SEARCH_ID: escapeHtml(search),
      TOTAL_ORDERS: String(orders.length),
      CONFIRMED_COUNT: String(confirmedCount),
      TOTAL_REVENUE: totalRevenue.toFixed(2),
      ORDER_ROWS: orderRows,
    });
  }

  // 4. Staff admin: update order status (cancelling releases those seats automatically)
  if ((pathname === "/admin/orders/edit" || pathname === "/api/orders/edit") && method === "POST") {
    if (!isStaffLoggedIn(req)) return Response.redirect(`${url.origin}/login`, 303);

    const form = await req.formData();
    const orderId = Number(form.get("orderId") ?? form.get("OrderID") ?? 0);
    const orderStatus = String(form.get("orderStatus") ?? form.get("OrderStatus") ?? "Confirmed");
    const isPaid = Number(form.get("isPaid") ?? form.get("IsPaid") ?? 1);

    if (orderId > 0) {
      clsOrder.updateStatus(orderId, orderStatus, isPaid);
    }
    return Response.redirect(`${url.origin}/admin/orders?msg=updated`, 303);
  }

  // 5. Staff admin: delete order and free its seats
  if ((pathname === "/admin/orders/delete" || pathname === "/api/orders/delete") && method === "POST") {
    if (!isStaffLoggedIn(req)) return Response.redirect(`${url.origin}/login`, 303);

    const form = await req.formData();
    const orderId = Number(form.get("orderId") ?? form.get("OrderID") ?? 0);
    if (orderId > 0) {
      clsOrder.deleteById(orderId);
    }
    return Response.redirect(`${url.origin}/admin/orders?msg=deleted`, 303);
  }

  return new Response("Order route not found", { status: 404 });
}