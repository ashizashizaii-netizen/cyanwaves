// Dream Show Studio — Cloudflare Worker entry point.
// Phase 1 foundation only. Authentication and D1 are not yet configured.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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
