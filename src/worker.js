// Dream Show Studio — Cloudflare Worker entry point.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      return Response.json(
        { status: "ok", service: "dream-show-studio", authentication: "not-configured", database: "not-configured" },
        { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } }
      );
    }
    if (url.pathname === "/api/keyword-suggestions") {
      if (request.method !== "GET") return Response.json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "GET" } });
      const q = (url.searchParams.get("q") || "").trim();
      if (!q || q.length > 120) return Response.json({ error: "Enter a topic up to 120 characters." }, { status: 400 });
      try {
        const endpoint = "https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=" + encodeURIComponent(q);
        const upstream = await fetch(endpoint, { headers: { "Accept": "application/json" } });
        if (!upstream.ok) throw new Error("Suggestion provider unavailable");
        const payload = await upstream.json();
        const suggestions = Array.isArray(payload?.[1]) ? [...new Set(payload[1].filter(x => typeof x === "string").slice(0, 20))] : [];
        return Response.json({ query: q, source: "YouTube autocomplete", suggestions }, {
          headers: { "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" }
        });
      } catch {
        return Response.json({ error: "YouTube suggestions are temporarily unavailable." }, { status: 502, headers: { "Cache-Control": "no-store" } });
      }
    }
    if (url.pathname.startsWith("/api/")) return Response.json({ error: "Endpoint not available" }, { status: 404, headers: { "Cache-Control": "no-store" } });
    return env.ASSETS.fetch(request);
  }
};
