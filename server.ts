// Main Deno server router connecting Show, Customer, Order, and Staff modules

import { serveFile } from "https://deno.land/std@0.224.0/http/file_server.ts";
import { ShowController } from "./controllers/showController.ts";
import { handleCustomerRoutes } from "./controllers/customerController.ts";
import { handleOrderRoutes } from "./controllers/orderController.ts";
import { handleStaffRoutes } from "./controllers/staffController.ts";

const PORT = 8000;

Deno.serve({ port: PORT }, async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const pathname = url.pathname;
  const method = req.method;

  try {
    // 1. Static files (/publics/*, /style.css, /posters/*, /uploads/*)
    if (pathname.startsWith("/publics/")) {
      try {
        return await serveFile(req, `.${pathname}`);
      } catch {
        return new Response("Static file not found", { status: 404 });
      }
    }
    if (pathname === "/style.css") {
      try {
        return await serveFile(req, "./publics/style.css");
      } catch {
        return new Response("CSS not found", { status: 404 });
      }
    }
    if (pathname.startsWith("/posters/") || pathname.startsWith("/uploads/")) {
      try {
        return await serveFile(req, `./publics${pathname}`);
      } catch {
        return new Response("Poster not found", { status: 404 });
      }
    }

    // 2. Customer Management Module (Ranjit)
    if (
      pathname.startsWith("/customer") ||
      pathname.startsWith("/admin/customers") ||
      pathname.startsWith("/admin/edit-customer") ||
      pathname.startsWith("/admin/customer-history") ||
      pathname.startsWith("/api/customers")
    ) {
      return await handleCustomerRoutes(req);
    }

    // 3. Order / Ticket Booking & Seat Availability Module (Dibash)
    if (
      pathname === "/book" ||
      pathname === "/api/booked-seats" ||
      pathname.startsWith("/admin/orders") ||
      pathname.startsWith("/api/orders")
    ) {
      return await handleOrderRoutes(req);
    }

    // 4. Staff Management Module (Abhishek)
    if (pathname === "/admin/staff" || pathname.startsWith("/api/staff")) {
      return await handleStaffRoutes(req);
    }

    // 5. Show Management & Staff Auth (Bipen)
    if (pathname === "/" || pathname === "/menu") {
      return await ShowController.getMenuPage(req);
    }
    if (pathname === "/browse") {
      return await ShowController.getBrowsePage(req);
    }
    if (pathname === "/show") {
      return await ShowController.getShowDetailsPage(req);
    }
    if (pathname === "/login") {
      return method === "POST"
        ? await ShowController.handleLogin(req)
        : await ShowController.getLoginPage();
    }
    if (pathname === "/api/login" && method === "POST") {
      return await ShowController.handleLogin(req);
    }
    if (pathname === "/logout") {
      return await ShowController.handleLogout();
    }
    if (pathname === "/admin") {
      return await ShowController.getAdminDashboard(req);
    }
    if (pathname === "/admin/export-shows") {
      return ShowController.exportShows(req);
    }
    if (pathname === "/api/delete-show" && method === "POST") {
      return await ShowController.handleDeleteShow(req);
    }
    if (pathname === "/admin/add-show") {
      return method === "POST"
        ? await ShowController.handleAddShow(req)
        : await ShowController.getAddShowPage(req);
    }
    if (pathname === "/api/add-show" && method === "POST") {
      return await ShowController.handleAddShow(req);
    }
    if (pathname === "/admin/edit-show") {
      return method === "POST"
        ? await ShowController.handleEditShow(req)
        : await ShowController.getEditShowPage(req);
    }
    if (pathname === "/api/edit-show" && method === "POST") {
      return await ShowController.handleEditShow(req);
    }
    if ((pathname === "/api/delete-poster" || pathname === "/admin/delete-poster") && method === "POST") {
      return await ShowController.handleDeletePoster(req);
    }
    if ((pathname === "/api/deactivate-show" || pathname === "/admin/deactivate-show") && method === "POST") {
      return await ShowController.handleDeactivateShow(req);
    }
    if ((pathname === "/api/restore-show" || pathname === "/admin/restore-show") && method === "POST") {
      return await ShowController.handleRestoreShow(req);
    }

    return new Response("404 - Page Not Found", { status: 404 });
  } catch (err) {
    console.error(`Error on ${method} ${pathname}:`, err);
    const message = err instanceof Error ? err.message : String(err);
    return new Response(`Server Error on ${pathname}: ${message}`, { status: 500 });
  }
});

console.log(`Boris Theater Unified Server running at http://localhost:${PORT}`);