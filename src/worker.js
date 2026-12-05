// Dream Show Studio — Cloudflare Worker. Public channel analysis uses a server-side YouTube Data API key.
function apiJson(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": status === 200 ? "public, max-age=300" : "no-store", "X-Content-Type-Options": "nosniff" } });
}
function parseChannel(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 300) return null;
  let input = value.trim();
  if (/^https?:\/\//i.test(input)) {
    let url;
    try { url = new URL(input); } catch { return null; }
    if (!["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname.toLowerCase())) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length === 1 && parts[0].startsWith("@")) input = parts[0];
    else if (parts.length === 2 && parts[0] === "channel") input = parts[1];
    else if (parts.length === 2 && parts[0] === "user") input = "user:" + parts[1];
    else return null;
  }
  if (/^UC[A-Za-z0-9_-]{22}$/.test(input)) return { filter: "id", value: input };
  if (input.startsWith("@") && /^@[\p{L}\p{N}._-]{3,30}$/u.test(input)) return { filter: "forHandle", value: input };
  if (input.startsWith("user:") && /^user:[A-Za-z0-9._-]{1,100}$/.test(input)) return { filter: "forUsername", value: input.slice(5) };
  return null;
}
async function youtubeApi(endpoint, params, key) {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + endpoint);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("key", key);
  const response = await fetch(url, { headers: { Accept: "application/json" }, cf: { cacheTtl: 300, cacheEverything: true } });
  if (!response.ok) {
    let details = "";
    try { const parsed = await response.json(); details = parsed.error?.errors?.[0]?.reason || parsed.error?.status || ""; } catch {}
    if (response.status === 403 && /quota/i.test(details)) throw { code: 429, message: "YouTube API quota has been reached. Please try again later." };
    if (response.status === 400 || response.status === 403) throw { code: 502, message: "YouTube API access is not configured or authorized correctly." };
    throw { code: 502, message: "YouTube could not provide channel data right now." };
  }
  return response.json();
}
async function channelAnalysis(request, env) {
  if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
  const url = new URL(request.url);
  const input = parseChannel(url.searchParams.get("channel"));
  if (!input) return apiJson({ error: "Use a YouTube @handle or channel URL (youtube.com/@handle or youtube.com/channel/UC...)." }, 400);
  if (!env.YOUTUBE_API_KEY) return apiJson({ error: "Channel Analysis needs a YouTube Data API key configured securely on the server." }, 503);
  try {
    const chData = await youtubeApi("channels", { part: "snippet,statistics,contentDetails", [input.filter]: input.value }, env.YOUTUBE_API_KEY);
    const ch = chData.items?.[0];
    if (!ch) return apiJson({ error: "No public YouTube channel matched that link or handle." }, 404);
    const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
    const list = uploads ? await youtubeApi("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "20" }, env.YOUTUBE_API_KEY) : { items: [] };
    const ids = (list.items || []).map(item => item.contentDetails?.videoId).filter(id => /^[A-Za-z0-9_-]{11}$/.test(id));
    const data = ids.length ? await youtubeApi("videos", { part: "snippet,statistics,contentDetails", id: ids.join(",") }, env.YOUTUBE_API_KEY) : { items: [] };
    const byId = new Map((data.items || []).map(video => [video.id, video]));
    const videos = ids.map(id => byId.get(id)).filter(Boolean).map(v => ({
      id: v.id, title: v.snippet?.title || "", description: v.snippet?.description || "",
      publishedAt: v.snippet?.publishedAt || "", duration: v.contentDetails?.duration || "",
      views: v.statistics?.viewCount === undefined ? null : Number(v.statistics.viewCount),
      likes: v.statistics?.likeCount === undefined ? null : Number(v.statistics.likeCount),
      comments: v.statistics?.commentCount === undefined ? null : Number(v.statistics.commentCount),
      url: "https://www.youtube.com/watch?v=" + v.id
    }));
    const sorted = [...videos].filter(v => v.views !== null).sort((a, b) => b.views - a.views);
    const count = sorted.length;
    const avg = count ? Math.round(sorted.reduce((sum, v) => sum + v.views, 0) / count) : null;
    return apiJson({
      channel: { id: ch.id, name: ch.snippet?.title || "", description: ch.snippet?.description || "",
        publishedAt: ch.snippet?.publishedAt || "", url: "https://www.youtube.com/channel/" + ch.id,
        subscribers: ch.statistics?.hiddenSubscriberCount ? null : (ch.statistics?.subscriberCount === undefined ? null : Number(ch.statistics.subscriberCount)),
        totalViews: ch.statistics?.viewCount === undefined ? null : Number(ch.statistics.viewCount),
        totalVideos: ch.statistics?.videoCount === undefined ? null : Number(ch.statistics.videoCount) },
      videos, sampleSize: videos.length, averageViewsInSample: avg,
      topInSample: sorted.slice(0, 5).map(v => v.id), analyzedAt: new Date().toISOString(),
      note: "Public data only. Top videos and average views refer only to the newest accessible 20 uploads, not the entire channel. Private watch time, audience retention and revenue require owner OAuth."
    });
  } catch (e) { return apiJson({ error: e?.message || "Could not retrieve YouTube channel data." }, e?.code || 502); }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") return Response.redirect(new URL("/login", url).href, 302);
    if (url.pathname === "/home" || url.pathname === "/home/") {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    if (url.pathname === "/login" || url.pathname === "/login/") {
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      return env.ASSETS.fetch(new Request(new URL("/login", url), request));
    }
    // Same-origin proxy for the licensed 3D explorer. Third-party CDNs
    // may not permit direct cross-origin WebGL/GLB loads in mobile browsers.
    // This avoids a CORS dependency without changing the model's licence.
    if (url.pathname === "/api/forest-character.glb") {
      if (!["GET", "HEAD"].includes(request.method))
        return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      const source = "https://vinish-models.pages.dev/casual-people/man-with-backpack.glb";
      try {
        const upstream = await fetch(source, { cf: { cacheEverything: true, cacheTtl: 86400 } });
        const type = upstream.headers.get("Content-Type") || "";
        if (!upstream.ok || /text\/html|application\/json/i.test(type)) {
          return new Response("3D character asset unavailable", { status: 502, headers: { "Cache-Control": "no-store" } });
        }
        const headers = new Headers({
          "Content-Type": "model/gltf-binary",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff"
        });
        const size = upstream.headers.get("Content-Length");
        if (size) headers.set("Content-Length", size);
        return new Response(request.method === "HEAD" ? null : upstream.body, { status: 200, headers });
      } catch (error) {
        console.error("Forest GLB fetch failed", String(error));
        return new Response("3D character asset fetch failed", { status: 502, headers: { "Cache-Control": "no-store" } });
      }
    }
    // Same-origin proxy for the one-handed Viking sword model (CC BY 4.0).
    // Keeps the GLB load working even when the source CDN blocks browser CORS.
    if (url.pathname === "/api/forest-sword.glb") {
      if (!["GET", "HEAD"].includes(request.method))
        return new Response("Method Not Allowed", {status:405,headers:{Allow:"GET, HEAD"}});
      try {
        const source="https://vinish-models.pages.dev/swords/viking-sword.glb";
        const upstream=await fetch(source,{cf:{cacheEverything:true,cacheTtl:86400}});
        const contentType=upstream.headers.get("Content-Type")||"";
        if(!upstream.ok || /text\/html|application\/json/i.test(contentType))
          return new Response("Sword model unavailable",{status:502,headers:{"Cache-Control":"no-store"}});
        const headers=new Headers({
          "Content-Type":"model/gltf-binary",
          "Cache-Control":"public, max-age=86400",
          "X-Content-Type-Options":"nosniff"
        });
        const size=upstream.headers.get("Content-Length");
        if(size)headers.set("Content-Length",size);
        return new Response(request.method==="HEAD"?null:upstream.body,{status:200,headers});
      }catch(err){
        console.error("Forest sword model fetch error",String(err));
        return new Response("Sword model fetch failed",{status:502,headers:{"Cache-Control":"no-store"}});
      }
    }
    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
      return apiJson({ status: "ok", service: "dream-show-studio", authentication: "not-configured", database: "not-configured", channelAnalysis: env.YOUTUBE_API_KEY ? "configured" : "awaiting-api-key" });
    }
    if (url.pathname === "/api/channel-analysis") return channelAnalysis(request, env);
    if (url.pathname.startsWith("/api/")) return apiJson({ error: "Endpoint not available" }, 404);
    return env.ASSETS.fetch(request);
  }
};
