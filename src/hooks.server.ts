import type { Handle } from "@sveltejs/kit";
import { runCleanupIfDue } from "$lib/server/cleanup";
import { bindDb } from "$lib/server/db";

const CACHEABLE = /^\/(about|referral-codes|compare|speeds)/;

// the old blog was removed; point its backlinks at the closest live page
const BLOG_REDIRECTS: Record<string, string> = {
  "cape-phone-plan-comparison": "/compare",
  "cape-vs-traditional-carriers": "/compare",
  "is-cape-worth-it": "/compare",
};

function blogRedirect(pathname: string): string | null {
  const m = pathname.match(/^\/blog(?:\/([^/]+))?\/?$/);
  if (!m) return null;
  return (m[1] && BLOG_REDIRECTS[m[1]]) || "/about";
}

export const handle: Handle = async ({ event, resolve }) => {
  // answered before we touch the database
  const moved = blogRedirect(event.url.pathname);
  if (moved) {
    return new Response(null, {
      status: 301,
      headers: { location: moved, "cache-control": "public, max-age=86400" },
    });
  }

  const platform = event.platform;
  const d1 = platform?.env?.DB;
  if (!d1) throw new Error("D1 binding DB is missing");
  bindDb(d1);

  // Workers have no long-lived timers; run the 15-minute sweep on the next
  // request instead. Overlapping isolates are harmless (deletes are idempotent).
  const ctx = (platform as unknown as { ctx?: { waitUntil(p: Promise<unknown>): void } } | undefined)?.ctx;
  ctx?.waitUntil(runCleanupIfDue());

  const response = await resolve(event);

  response.headers.set(
    "strict-transport-security",
    "max-age=31536000; includeSubDomains",
  );

  if (event.request.method === "GET" && CACHEABLE.test(event.url.pathname)) {
    response.headers.set(
      "cache-control",
      "public, max-age=60, stale-while-revalidate=3600",
    );
  }

  return response;
};
