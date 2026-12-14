import { eq, sql } from "drizzle-orm";
import { db } from "./db";
import { speedReports } from "./db/schema";
import type { CityStats } from "$lib/types";
import { RECENT_MIN_REPORTS, RECENT_WINDOW_MONTHS } from "$lib/constants";

const TTL_MS = 60_000;

export const MIN_INDEXABLE_REPORTS = 5;

export const FINGERPRINT_RETENTION_DAYS = 30;

const RECENT = sql`created_at > (strftime('%s', 'now', ${sql.raw(
  `'-${RECENT_WINDOW_MONTHS} months'`,
)}) * 1000)`;

let cache: { data: CityStats[]; at: number } | null = null;
let inflight: Promise<CityStats[]> | null = null;

function refresh(): Promise<CityStats[]> {
  if (inflight) return inflight;
  const run = db
    .select({
      city: speedReports.city,
      state: speedReports.state,
      count: sql<number>`count(*)`,
      recentCount: sql<number>`coalesce(sum(case when ${RECENT} then 1 else 0 end), 0)`,
      allDown: sql<number>`cast(round(avg(down_mbps)) as integer)`,
      allUp: sql<number>`cast(round(avg(up_mbps)) as integer)`,
      allPing: sql<number>`cast(round(avg(ping_ms)) as integer)`,
      recentDown: sql<
        number | null
      >`cast(round(avg(case when ${RECENT} then down_mbps end)) as integer)`,
      recentUp: sql<
        number | null
      >`cast(round(avg(case when ${RECENT} then up_mbps end)) as integer)`,
      recentPing: sql<
        number | null
      >`cast(round(avg(case when ${RECENT} then ping_ms end)) as integer)`,
      lat: sql<number | null>`avg(lat)`,
      lng: sql<number | null>`avg(lng)`,
      updatedAt: sql<string>`strftime('%Y-%m-%d', max(created_at) / 1000, 'unixepoch')`,
    })
    .from(speedReports)
    .where(eq(speedReports.status, "active"))
    .groupBy(speedReports.city, speedReports.state)
    .orderBy(sql`count(*) DESC`)
    .then((rows) => {
      const data = rows.map((r) => {
        const windowed =
          r.recentCount >= RECENT_MIN_REPORTS && r.recentDown != null;
        return {
          city: r.city,
          state: r.state,
          count: r.count,
          recentCount: r.recentCount,
          windowed,
          avgDown: windowed ? r.recentDown! : r.allDown,
          avgUp: windowed ? r.recentUp! : r.allUp,
          avgPing: windowed ? r.recentPing! : r.allPing,
          lat: r.lat,
          lng: r.lng,
          updatedAt: r.updatedAt,
        };
      });
      cache = { data, at: Date.now() };
      return data;
    })
    .finally(() => {
      inflight = null;
    });
  inflight = run;
  return run;
}

export async function topCities(): Promise<CityStats[]> {
  if (!cache) return refresh();
  if (Date.now() - cache.at >= TTL_MS) refresh().catch(() => {});
  return cache.data;
}

export async function clearOldFingerprints(): Promise<void> {
  await db.run(
    sql`UPDATE speed_reports SET fingerprint = NULL
        WHERE fingerprint IS NOT NULL
          AND created_at < (strftime('%s', 'now', ${sql.raw(
            `'-${FINGERPRINT_RETENTION_DAYS} days'`,
          )}) * 1000)`,
  );
}

export async function indexableCities(): Promise<CityStats[]> {
  const cities = await topCities();
  return cities.filter((c) => c.count >= MIN_INDEXABLE_REPORTS);
}
