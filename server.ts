// SERVER ROUTER: server.ts
// Entry point for the Boris Theater web application.

import { ShowController } from "./controllers/showController.ts";

console.log("Boris Theater Server running at http://localhost:8000 ...");

function getImageContentType(path: string): string {
    if (path.endsWith(".svg")) return "image/svg+xml";
    if (path.endsWith(".png")) return "image/png";
    if (path.endsWith(".webp")) return "image/webp";
    if (path.endsWith(".gif")) return "image/gif";
    return "image/jpeg";
}

Deno.serve({ port: 8000 }, async (req) => {
    try {
        const url = new URL(req.url);

        // Serve CSS and Movie Poster Images (both built-in and staff-uploaded)
        if (url.pathname === "/style.css") {
            const css = await Deno.readTextFile("./publics/style.css");
            return new Response(css, {
                headers: { "content-type": "text/css; charset=utf-8" },
            });
        }
        if (
            (url.pathname.startsWith("/posters/") ||
                url.pathname.startsWith("/uploads/")) &&
            !url.pathname.includes("..")
        ) {
            const fileBytes = await Deno.readFile(`./publics${url.pathname}`);
            return new Response(fileBytes, {
                headers: { "content-type": getImageContentType(url.pathname) },
            });
        }

        // Audience Routes
        if (url.pathname === "/") return await ShowController.getMenuPage(req);
        if (url.pathname === "/browse") {
            return await ShowController.getBrowsePage(req);
        }
        if (url.pathname === "/show") {
            return await ShowController.getShowDetailsPage(req);
        }

        // Staff Authentication
        if (url.pathname === "/login" && req.method === "GET") {
            return await ShowController.getLoginPage();
        }
        if (url.pathname === "/api/login" && req.method === "POST") {
            return await ShowController.handleLogin(req);
        }
        if (url.pathname === "/logout") return ShowController.handleLogout();

        // Staff Box Office Dashboard & Poster/Schedule Management
        if (url.pathname === "/admin") {
            return await ShowController.getAdminDashboard(req);
        }
        if (url.pathname === "/admin/add-show" && req.method === "GET") {
            return await ShowController.getAddShowPage(req);
        }
        if (url.pathname === "/api/add-show" && req.method === "POST") {
            return await ShowController.handleAddShow(req);
        }
        if (url.pathname === "/admin/edit-show" && req.method === "GET") {
            return await ShowController.getEditShowPage(req);
        }
        if (url.pathname === "/api/edit-show" && req.method === "POST") {
            return await ShowController.handleEditShow(req);
        }
        if (url.pathname === "/api/delete-poster" && req.method === "POST") {
            return await ShowController.handleDeletePoster(req);
        }
        if (url.pathname === "/api/deactivate-show" && req.method === "POST") {
            return await ShowController.handleDeactivateShow(req);
        }
        if (url.pathname === "/api/restore-show" && req.method === "POST") {
            return await ShowController.handleRestoreShow(req);
        }

        return new Response("404 - Page Not Found", { status: 404 });
    } catch (err) {
        console.error("Server Error:", err);
        return new Response(`Server Error: ${(err as Error).message}`, {
            status: 500,
        });
    }
});
