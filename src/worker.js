// Dream Show Studio — Cloudflare Worker entry point.
// Phase 1 foundation only. Authentication and D1 are not yet configured.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/login" || url.pathname === "/login/") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      return env.ASSETS.fetch(new Request(new URL("/login.html", url), request));
    }
    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      }
      return Response.json(
        { status: "ok", service: "dream-show-studio", authentication: "not-configured", database: "not-configured" },
        { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } }
      );
    }
    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "Endpoint not available" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    return env.ASSETS.fetch(request);
  }
};
