// CIRRUS is a static canvas game. This Worker serves the bundled assets
// from the platform-injected ASSETS binding; no application logic runs here.
//
// The assets were uploaded without MIME metadata, so Cloudflare serves them
// as application/octet-stream and browsers download the page instead of
// rendering it. Rewrite Content-Type by file extension on the way out.
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".wasm": "application/wasm",
};

export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const { pathname } = new URL(request.url);
    const ext = pathname === "/" ? ".html" : pathname.slice(pathname.lastIndexOf(".")).toLowerCase();
    const type = TYPES[ext];
    if (!type || response.headers.get("content-type") === type) return response;
    const headers = new Headers(response.headers);
    headers.set("content-type", type);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
