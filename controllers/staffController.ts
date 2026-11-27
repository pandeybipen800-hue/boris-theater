// Staff controller - handles /admin/staff page and /api/staff endpoints (Abhishek)

import { clsStaff } from "../models/clsStaff.ts";
import { clsStaffCollection } from "../models/clsStaffCollection.ts";

// Parse cookies from the request header
function getCookies(req: Request): Record<string, string> {
  const header = req.headers.get("cookie") || "";
  const map: Record<string, string> = {};
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k) map[k] = decodeURIComponent(v.join("="));
  }
  return map;
}

// Check if staff admin is logged in
function isStaffLoggedIn(req: Request): boolean {
  return Boolean(getCookies(req)["staff_auth"]);
}

// Helper to send JSON responses
function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

// Read JSON or FormData body from request
async function parseBody(req: Request): Promise<Record<string, unknown>> {
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return await req.json();
  }
  const form = await req.formData();
  const obj: Record<string, unknown> = {};
  for (const [k, v] of form.entries()) {
    obj[k] = v;
  }
  return obj;
}

export async function handleStaffRoutes(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pathname = url.pathname;
  const method = req.method;

  // Load admin staff page (redirect to login if not logged in)
  if (pathname === "/admin/staff") {
    if (!isStaffLoggedIn(req)) {
      return Response.redirect(`${url.origin}/login`, 303);
    }
    const html = await Deno.readTextFile("./views/admin-staff.html");
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  // Staff API endpoints (/api/staff)
  if (pathname === "/api/staff") {
    if (!isStaffLoggedIn(req)) {
      return jsonResponse({ ok: false, error: "Unauthorized staff session." }, 401);
    }

    // GET: list/filter staff and calculate active payroll
    if (method === "GET") {
      const search = url.searchParams.get("search") || "";
      const activeOnly =
        url.searchParams.get("activeOnly") === "true" ||
        url.searchParams.get("activeOnly") === "1";

      const collection = new clsStaffCollection();
      const staff = collection.loadAll(search, activeOnly);

      return jsonResponse({
        ok: true,
        staff,
        activeCount: collection.getActiveCount(),
        totalPayroll: collection.getTotalPayroll(),
      });
    }

    // POST: add a new staff member
    if (method === "POST") {
      const body = await parseBody(req);
      const fullName = String(body.FullName ?? body.fullName ?? "").trim();
      const jobRole = String(body.JobRole ?? body.jobRole ?? "").trim();
      const hireDate = String(body.HireDate ?? body.hireDate ?? "").trim();
      const salary = Number(body.Salary ?? body.salary ?? 0);
      const isActive =
        body.IsActive === false || body.IsActive === 0 || body.isActive === "0" ? 0 : 1;

      const staff = new clsStaff(0, fullName, jobRole, hireDate, salary, isActive);
      const res = staff.save();

      if (!res.ok) {
        return jsonResponse({ ok: false, errors: res.errors }, 400);
      }
      return jsonResponse({ ok: true, id: res.id, staff }, 201);
    }

    // PUT: update existing staff details
    if (method === "PUT") {
      const body = await parseBody(req);
      const staffId = Number(body.StaffID ?? body.staffId ?? 0);
      if (!staffId) {
        return jsonResponse({ ok: false, errors: ["StaffID is required."] }, 400);
      }

      const fullName = String(body.FullName ?? body.fullName ?? "").trim();
      const jobRole = String(body.JobRole ?? body.jobRole ?? "").trim();
      const hireDate = String(body.HireDate ?? body.hireDate ?? "").trim();
      const salary = Number(body.Salary ?? body.salary ?? 0);
      const isActive =
        body.IsActive === false || body.IsActive === 0 || body.isActive === "0" ? 0 : 1;

      const staff = new clsStaff(staffId, fullName, jobRole, hireDate, salary, isActive);
      const res = staff.save();

      if (!res.ok) {
        return jsonResponse({ ok: false, errors: res.errors }, 400);
      }
      return jsonResponse({ ok: true, staff });
    }

    // PATCH: activate or deactivate staff status
    if (method === "PATCH") {
      const body = await parseBody(req);
      const staffId = Number(body.StaffID ?? body.staffId ?? 0);
      const isActive = Boolean(body.IsActive ?? body.isActive);
      if (!staffId) {
        return jsonResponse({ ok: false, error: "StaffID is required." }, 400);
      }
      const updated = clsStaff.setActiveStatus(staffId, isActive);
      return jsonResponse({ ok: updated });
    }

    // DELETE: remove staff record from database
    if (method === "DELETE") {
      const queryId = Number(url.searchParams.get("id") || 0);
      let staffId = queryId;
      if (!staffId) {
        const body = await parseBody(req).catch(() => ({} as Record<string, unknown>));
        staffId = Number(body.StaffID ?? body.staffId ?? 0);
      }
      if (!staffId) {
        return jsonResponse({ ok: false, error: "StaffID is required." }, 400);
      }
      const deleted = clsStaff.deleteById(staffId);
      return jsonResponse({ ok: deleted });
    }
  }

  return new Response("Staff route not found", { status: 404 });
}