import { env } from "$env/dynamic/private";

// Canonical origin used by the sitemap and IndexNow. Override with
// PUBLIC_ORIGIN when deploying somewhere other than cape.rip.
export function siteOrigin(): string {
  return (env.PUBLIC_ORIGIN || "https://cape.rip").replace(/\/$/, "");
}
