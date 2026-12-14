import { error } from "@sveltejs/kit";
import { eq, and, desc, sql } from "drizzle-orm";
import { db } from "$lib/server/db";
import { speedReports } from "$lib/server/db/schema";
import { MIN_INDEXABLE_REPORTS, topCities } from "$lib/server/speeds";
import { RECENT_MIN_REPORTS, RECENT_WINDOW_MONTHS } from "$lib/constants";

const RECENT = sql`created_at > (strftime('%s', 'now', ${sql.raw(
  `'-${RECENT_WINDOW_MONTHS} months'`,
)}) * 1000)`;
import type { PageServerLoad } from "./$types";

function titleCase(str: string): string {
  return str
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

export const load: PageServerLoad = async ({ params }) => {
  const slug = params.city_state;
  const lastDash = slug.lastIndexOf("-");
  if (lastDash < 1) throw error(404, "Not found");

  const rawCity = slug.slice(0, lastDash).replace(/-/g, " ");
  const rawState = slug.slice(lastDash + 1);

  if (rawState.length !== 2) throw error(404, "Not found");

  const city = titleCase(rawCity);
  const state = rawState.toUpperCase();

  const condition = and(
    eq(speedReports.city, city),
    eq(speedReports.state, state),
    eq(speedReports.status, "active"),
  );

  const statsRows = await db
    .select({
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
    })
    .from(speedReports)
    .where(condition);

  const raw = statsRows[0];
  if (raw.count === 0) throw error(404, "No speed reports found for this city");

  const windowed =
    raw.recentCount >= RECENT_MIN_REPORTS && raw.recentDown != null;
  const stats = {
    count: raw.count,
    recentCount: raw.recentCount,
    windowed,
    avgDown: windowed ? raw.recentDown! : raw.allDown,
    avgUp: windowed ? raw.recentUp! : raw.allUp,
    avgPing: windowed ? raw.recentPing! : raw.allPing,
  };

  const scope = windowed ? and(condition, RECENT) : condition;

  const [reports, byTime, byDay, byWeekday, byDevice] = await Promise.all([
    db
      .select({
        id: speedReports.id,
        downMbps: speedReports.downMbps,
        upMbps: speedReports.upMbps,
        pingMs: speedReports.pingMs,
        timeBucket: speedReports.timeBucket,
        device: speedReports.device,
        createdAt: speedReports.createdAt,
      })
      .from(speedReports)
      .where(condition)
      .orderBy(desc(speedReports.createdAt))
      .limit(20),
    db
      .select({
        timeBucket: speedReports.timeBucket,
        avgDown: sql<number>`round(avg(down_mbps), 1)`,
        avgUp: sql<number>`round(avg(up_mbps), 1)`,
        avgPing: sql<number>`cast(round(avg(ping_ms)) as integer)`,
        count: sql<number>`count(*)`,
      })
      .from(speedReports)
      .where(scope)
      .groupBy(speedReports.timeBucket),
    db
      .select({
        day: sql<string>`strftime('%Y-%m-%d', created_at / 1000, 'unixepoch')`,
        avgDown: sql<number>`round(avg(down_mbps), 1)`,
        avgUp: sql<number>`round(avg(up_mbps), 1)`,
        count: sql<number>`count(*)`,
      })
      .from(speedReports)
      .where(
        and(
          condition,
          sql`created_at > (strftime('%s', 'now', '-30 days') * 1000)`,
        ),
      )
      .groupBy(sql`strftime('%Y-%m-%d', created_at / 1000, 'unixepoch')`)
      .orderBy(sql`strftime('%Y-%m-%d', created_at / 1000, 'unixepoch')`),
    db
      .select({
        weekday: sql<number>`cast(strftime('%w', created_at / 1000, 'unixepoch') as integer)`,
        avgDown: sql<number>`round(avg(down_mbps), 1)`,
        avgUp: sql<number>`round(avg(up_mbps), 1)`,
        count: sql<number>`count(*)`,
      })
      .from(speedReports)
      .where(scope)
      .groupBy(
        sql`cast(strftime('%w', created_at / 1000, 'unixepoch') as integer)`,
      )
      .orderBy(
        sql`cast(strftime('%w', created_at / 1000, 'unixepoch') as integer)`,
      ),
    db
      .select({
        device: sql<string>`coalesce(nullif(device, ''), 'Unknown')`,
        count: sql<number>`count(*)`,
        avgDown: sql<number>`round(avg(down_mbps), 1)`,
      })
      .from(speedReports)
      .where(scope)
      .groupBy(sql`coalesce(nullif(device, ''), 'Unknown')`)
      .orderBy(sql`count(*) desc`),
  ]);

  if (reports.length === 0)
    throw error(404, "No speed reports found for this city");

  const timeOrder = ["morning", "afternoon", "evening", "night"];
  const sortedByTime = timeOrder
    .map((t) => byTime.find((r) => r.timeBucket === t))
    .filter((r): r is NonNullable<typeof r> => r != null);

  const nearby = (await topCities().catch(() => []))
    .filter((c) => c.state === state && c.city !== city)
    .slice(0, 6);

  return {
    city,
    state,
    indexable: stats.count >= MIN_INDEXABLE_REPORTS,
    nearby,
    reports: reports.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    })),
    stats,
    byTime: sortedByTime,
    byDay,
    byWeekday,
    byDevice,
  };
};
