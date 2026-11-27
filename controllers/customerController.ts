// Customer controller - handles registration, login (with returnTo redirect), dashboard, and admin pages (Ranjit)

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
  const cookies = getCookies(req);
  return Boolean(cookies["staff_auth"]);
}

// Allow only safe internal relative redirect paths (e.g. /book?showId=1&seats=B4,B5)
function sanitizeReturnTo(raw: string): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "";
  return raw;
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

export async function handleCustomerRoutes(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pathname = url.pathname;
  const method = req.method;
  const cookies = getCookies(req);

  // Customer portal landing page
  if (pathname === "/customer" || pathname === "/customer/portal") {
    return await renderView("./views/customer-portal.html");
  }

  // Customer registration (supports returnTo redirect back to selected seats)
  if (pathname === "/customer/register") {
    const queryReturnTo = sanitizeReturnTo(url.searchParams.get("returnTo") || "");

    if (method === "GET") {
      return await renderView("./views/customer-register.html", {
        ERROR_BOX: "",
        FULL_NAME: "",
        EMAIL: "",
        PHONE: "",
        RETURN_TO: escapeHtml(queryReturnTo),
        RETURN_QUERY: queryReturnTo ? `?returnTo=${encodeURIComponent(queryReturnTo)}` : "",
      });
    }

    if (method === "POST") {
      const form = await req.formData();
      const fullName = String(form.get("fullName") ?? form.get("FullName") ?? "").trim();
      const emailAddress = String(form.get("emailAddress") ?? form.get("EmailAddress") ?? "").trim();
      const phoneNumber = String(form.get("phoneNumber") ?? form.get("PhoneNumber") ?? "").trim();
      const isLoyalty = form.get("isLoyaltyMember") || form.get("IsLoyaltyMember") ? 1 : 0;
      const returnTo = sanitizeReturnTo(String(form.get("returnTo") ?? queryReturnTo));

      const customer = new clsCustomer(0, fullName, emailAddress, phoneNumber, "", isLoyalty);
      const result = customer.save();

      if (!result.ok) {
        return await renderView("./views/customer-register.html", {
          ERROR_BOX: buildAlertBox(result.errors || ["Registration failed."], "error"),
          FULL_NAME: escapeHtml(fullName),
          EMAIL: escapeHtml(emailAddress),
          PHONE: escapeHtml(phoneNumber),
          RETURN_TO: escapeHtml(returnTo),
          RETURN_QUERY: returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "",
        });
      }

      const nextLocation = returnTo || "/customer/dashboard?msg=registered";
      return new Response(null, {
        status: 303,
        headers: {
          Location: nextLocation,
          "Set-Cookie": `customer_id=${result.id}; Path=/; HttpOnly; SameSite=Lax`,
        },
      });
    }
  }

  // Customer login by email (supports returnTo redirect back to selected seats)
  if (pathname === "/customer/login") {
    const queryReturnTo = sanitizeReturnTo(url.searchParams.get("returnTo") || "");
    const needLogin = url.searchParams.get("notice") === "seat";

    if (method === "GET") {
      return await renderView("./views/customer-login.html", {
        ERROR_BOX: needLogin
          ? buildAlertBox(["Please sign in or create an account to complete your seat booking."], "success")
          : "",
        EMAIL: "",
        RETURN_TO: escapeHtml(queryReturnTo),
        RETURN_QUERY: queryReturnTo ? `?returnTo=${encodeURIComponent(queryReturnTo)}` : "",
      });
    }

    if (method === "POST") {
      const form = await req.formData();
      const emailAddress = String(form.get("emailAddress") ?? form.get("EmailAddress") ?? "").trim();
      const returnTo = sanitizeReturnTo(String(form.get("returnTo") ?? queryReturnTo));
      const customer = clsCustomer.findByEmail(emailAddress);

      if (!customer) {
        return await renderView("./views/customer-login.html", {
          ERROR_BOX: buildAlertBox(["No customer account found with that email address."], "error"),
          EMAIL: escapeHtml(emailAddress),
          RETURN_TO: escapeHtml(returnTo),
          RETURN_QUERY: returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "",
        });
      }

      const nextLocation = returnTo || "/customer/dashboard?msg=welcome";
      return new Response(null, {
        status: 303,
        headers: {
          Location: nextLocation,
          "Set-Cookie": `customer_id=${customer.CustomerID}; Path=/; HttpOnly; SameSite=Lax`,
        },
      });
    }
  }

  // Clear customer cookie on logout
  if (pathname === "/customer/logout") {
    return new Response(null, {
      status: 303,
      headers: {
        Location: "/customer/portal",
        "Set-Cookie": "customer_id=; Path=/; Max-Age=0",
      },
    });
  }

  // Customer dashboard showing profile info and booked tickets + seat numbers
  if (pathname === "/customer/dashboard") {
    const cid = Number(url.searchParams.get("id") || cookies["customer_id"] || 0);
    if (!cid) {
      return Response.redirect(`${url.origin}/customer/login`, 303);
    }

    const customer = clsCustomer.findById(cid);
    if (!customer) {
      return Response.redirect(`${url.origin}/customer/login`, 303);
    }

    const msg = url.searchParams.get("msg");
    const msgMap: Record<string, string> = {
      registered: "Account created successfully! Welcome to Boris Theater.",
      welcome: `Welcome back, ${customer.FullName}!`,
      updated: "Your profile details have been updated.",
      booked: "Tickets booked successfully! Your reserved seats are now locked for you below.",
    };

    const history = customer.getOrderHistory();
    const orderRows = history.length === 0
      ? `<tr><td colspan="7" style="text-align:center;opacity:0.75;padding:18px;">No ticket bookings yet. <a href="/browse">Pick a show &amp; choose seats →</a></td></tr>`
      : history.map((o) => `
        <tr>
          <td>#${o.OrderID}</td>
          <td><strong>${escapeHtml(o.ShowTitle)}</strong></td>
          <td>${escapeHtml(o.ShowDate)}</td>
          <td>${o.TicketCount}</td>
          <td><span class="badge">${escapeHtml(o.SeatNumbers || "General")}</span></td>
          <td>${o.TotalAmount.toFixed(2)} DKK</td>
          <td><span class="badge">${escapeHtml(o.OrderStatus)}</span></td>
        </tr>
      `).join("");

    return await renderView("./views/customer-dashboard.html", {
      SUCCESS_BOX: msg && msgMap[msg] ? buildAlertBox([msgMap[msg]], "success") : "",
      CUSTOMER_ID: String(customer.CustomerID),
      FULL_NAME: escapeHtml(customer.FullName),
      EMAIL: escapeHtml(customer.EmailAddress),
      PHONE: escapeHtml(customer.PhoneNumber),
      DATE_JOINED: escapeHtml(customer.DateJoined),
      LOYALTY_STATUS: customer.IsLoyaltyMember ? "VIP Loyalty Member (10% Off)" : "Standard Member",
      ORDER_ROWS: orderRows,
    });
  }

  // Customer edit own profile
  if (pathname === "/customer/edit") {
    const cid = Number(cookies["customer_id"] || url.searchParams.get("id") || 0);
    if (!cid) return Response.redirect(`${url.origin}/customer/login`, 303);

    const customer = clsCustomer.findById(cid);
    if (!customer) return Response.redirect(`${url.origin}/customer/login`, 303);

    if (method === "GET") {
      return await renderView("./views/customer-edit.html", {
        ERROR_BOX: "",
        CUSTOMER_ID: String(customer.CustomerID),
        FULL_NAME: escapeHtml(customer.FullName),
        EMAIL: escapeHtml(customer.EmailAddress),
        PHONE: escapeHtml(customer.PhoneNumber),
        LOYALTY_CHECKED: customer.IsLoyaltyMember ? "checked" : "",
      });
    }

    if (method === "POST") {
      const form = await req.formData();
      const fullName = String(form.get("fullName") ?? form.get("FullName") ?? "").trim();
      const emailAddress = String(form.get("emailAddress") ?? form.get("EmailAddress") ?? "").trim();
      const phoneNumber = String(form.get("phoneNumber") ?? form.get("PhoneNumber") ?? "").trim();
      const isLoyalty = form.get("isLoyaltyMember") || form.get("IsLoyaltyMember") ? 1 : 0;

      const updated = new clsCustomer(cid, fullName, emailAddress, phoneNumber, customer.DateJoined, isLoyalty);
      const res = updated.save();

      if (!res.ok) {
        return await renderView("./views/customer-edit.html", {
          ERROR_BOX: buildAlertBox(res.errors || ["Update failed."], "error"),
          CUSTOMER_ID: String(cid),
          FULL_NAME: escapeHtml(fullName),
          EMAIL: escapeHtml(emailAddress),
          PHONE: escapeHtml(phoneNumber),
          LOYALTY_CHECKED: isLoyalty ? "checked" : "",
        });
      }

      return Response.redirect(`${url.origin}/customer/dashboard?msg=updated`, 303);
    }
  }

  // Staff admin: customer list, search, loyalty filter, and CSV download
  if (pathname === "/admin/customers") {
    if (!isStaffLoggedIn(req)) {
      return Response.redirect(`${url.origin}/login`, 303);
    }

    const search = url.searchParams.get("search") || "";
    const loyaltyParam = url.searchParams.get("loyalty") || "all";
    const loyaltyOnly = loyaltyParam === "true" || loyaltyParam === "1";

    const collection = new clsCustomerCollection();
    let customers = collection.loadAll(search, loyaltyOnly);
    if (loyaltyParam === "false" || loyaltyParam === "0") {
      customers = customers.filter((c) => c.IsLoyaltyMember === 0);
    }

    if (url.searchParams.get("export") === "csv") {
      return new Response(collection.toCSV(), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="boris_theater_customers.csv"',
        },
      });
    }

    const allCustomers = new clsCustomerCollection().loadAll();
    const loyaltyCount = allCustomers.filter((c) => c.IsLoyaltyMember === 1).length;
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayCount = allCustomers.filter((c) => c.DateJoined.startsWith(todayPrefix)).length;

    const msg = url.searchParams.get("msg");
    const successText = msg === "updated"
      ? "Customer record updated."
      : msg === "deleted"
      ? "Customer record deleted."
      : "";

    const customerRows = customers.length === 0
      ? `<tr><td colspan="7" style="text-align:center;opacity:0.75;padding:18px;">No matching customers found.</td></tr>`
      : customers.map((c) => `
        <tr>
          <td>#${c.CustomerID}</td>
          <td><strong>${escapeHtml(c.FullName)}</strong></td>
          <td>${escapeHtml(c.EmailAddress)}</td>
          <td>${escapeHtml(c.PhoneNumber)}</td>
          <td>${escapeHtml(c.DateJoined)}</td>
          <td>${c.IsLoyaltyMember ? "VIP (10%)" : "Standard"}</td>
          <td style="display:flex;gap:6px;flex-wrap:wrap;">
            <a class="btn btn-sm" href="/admin/customer-history?id=${c.CustomerID}">History</a>
            <a class="btn btn-sm" href="/admin/edit-customer?id=${c.CustomerID}">Edit</a>
            <form method="POST" action="/admin/customers/delete" style="display:inline;" onsubmit="return confirm('Delete this customer and their orders?');">
              <input type="hidden" name="customerId" value="${c.CustomerID}" />
              <button type="submit" class="btn btn-sm btn-danger">Delete</button>
            </form>
          </td>
        </tr>
      `).join("");

    return await renderView("./views/admin-customers.html", {
      SUCCESS_BOX: successText ? buildAlertBox([successText], "success") : "",
      TOTAL_CUSTOMERS: String(allCustomers.length),
      LOYALTY_COUNT: String(loyaltyCount),
      TODAY_COUNT: String(todayCount),
      SEARCH: escapeHtml(search),
      SEL_ALL: loyaltyParam === "all" ? "selected" : "",
      SEL_TRUE: loyaltyParam === "true" ? "selected" : "",
      SEL_FALSE: loyaltyParam === "false" ? "selected" : "",
      CUSTOMER_ROWS: customerRows,
    });
  }

  // Staff admin: edit customer details
  if (pathname === "/admin/edit-customer") {
    if (!isStaffLoggedIn(req)) return Response.redirect(`${url.origin}/login`, 303);

    if (method === "GET") {
      const id = Number(url.searchParams.get("id") || 0);
      const customer = clsCustomer.findById(id);
      if (!customer) return Response.redirect(`${url.origin}/admin/customers`, 303);

      return await renderView("./views/admin-edit-customer.html", {
        ERROR_BOX: "",
        CUSTOMER_ID: String(customer.CustomerID),
        FULL_NAME: escapeHtml(customer.FullName),
        EMAIL: escapeHtml(customer.EmailAddress),
        PHONE: escapeHtml(customer.PhoneNumber),
        LOYALTY_CHECKED: customer.IsLoyaltyMember ? "checked" : "",
      });
    }

    if (method === "POST") {
      const form = await req.formData();
      const id = Number(form.get("customerId") ?? form.get("CustomerID") ?? 0);
      const fullName = String(form.get("fullName") ?? form.get("FullName") ?? "").trim();
      const emailAddress = String(form.get("emailAddress") ?? form.get("EmailAddress") ?? "").trim();
      const phoneNumber = String(form.get("phoneNumber") ?? form.get("PhoneNumber") ?? "").trim();
      const isLoyalty = form.get("isLoyaltyMember") || form.get("IsLoyaltyMember") ? 1 : 0;

      const updated = new clsCustomer(id, fullName, emailAddress, phoneNumber, "", isLoyalty);
      const res = updated.save();

      if (!res.ok) {
        return await renderView("./views/admin-edit-customer.html", {
          ERROR_BOX: buildAlertBox(res.errors || ["Update failed."], "error"),
          CUSTOMER_ID: String(id),
          FULL_NAME: escapeHtml(fullName),
          EMAIL: escapeHtml(emailAddress),
          PHONE: escapeHtml(phoneNumber),
          LOYALTY_CHECKED: isLoyalty ? "checked" : "",
        });
      }

      return Response.redirect(`${url.origin}/admin/customers?msg=updated`, 303);
    }
  }

  // Staff admin: view a customer's booking history
  if (pathname === "/admin/customer-history") {
    if (!isStaffLoggedIn(req)) return Response.redirect(`${url.origin}/login`, 303);

    const id = Number(url.searchParams.get("id") || 0);
    const customer = clsCustomer.findById(id);
    if (!customer) return Response.redirect(`${url.origin}/admin/customers`, 303);

    const history = customer.getOrderHistory();
    const rows = history.length === 0
      ? `<tr><td colspan="6" style="text-align:center;opacity:0.75;padding:18px;">No orders found for this customer.</td></tr>`
      : history.map((o) => `
        <tr>
          <td>#${o.OrderID}</td>
          <td>${escapeHtml(o.ShowTitle)} (${escapeHtml(o.SeatNumbers || "General")})</td>
          <td>${escapeHtml(o.ShowDate)}</td>
          <td>${o.TicketCount}</td>
          <td>${o.TotalAmount.toFixed(2)} DKK</td>
          <td>${escapeHtml(o.OrderStatus)}</td>
        </tr>
      `).join("");

    return await renderView("./views/admin-customer-history.html", {
      CUSTOMER_ID: String(customer.CustomerID),
      FULL_NAME: escapeHtml(customer.FullName),
      EMAIL: escapeHtml(customer.EmailAddress),
      PHONE: escapeHtml(customer.PhoneNumber),
      LOYALTY_STATUS: customer.IsLoyaltyMember ? "VIP Loyalty Member" : "Standard Member",
      ORDER_ROWS: rows,
    });
  }

  // Staff admin: delete customer
  if ((pathname === "/admin/customers/delete" || pathname === "/api/customers/delete") && method === "POST") {
    if (!isStaffLoggedIn(req)) return Response.redirect(`${url.origin}/login`, 303);
    const form = await req.formData();
    const id = Number(form.get("customerId") ?? form.get("CustomerID") ?? 0);
    if (id > 0) clsCustomer.deleteById(id);
    return Response.redirect(`${url.origin}/admin/customers?msg=deleted`, 303);
  }

  return new Response("Customer route not found", { status: 404 });
}