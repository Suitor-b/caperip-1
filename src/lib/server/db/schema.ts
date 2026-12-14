import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// D1 stores timestamps as integer milliseconds.
const nowMs = sql`(unixepoch() * 1000)`;

export const codes = sqliteTable(
  "codes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    code: text("code").notNull(),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" })
      .notNull()
      .default(nowMs),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    impressions: integer("impressions").notNull().default(0),
    claimedCount: integer("claimed_count").notNull().default(0),
    reportCount: integer("report_count").notNull().default(0),
    status: text("status").notNull().default("active"),
    submitterIpHash: text("submitter_ip_hash").notNull(),
  },
  (t) => ({
    codeUnique: uniqueIndex("codes_code_unique").on(t.code),
    statusIdx: index("codes_status_idx").on(t.status),
  }),
);

export const reports = sqliteTable(
  "reports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    codeId: integer("code_id")
      .notNull()
      .references(() => codes.id, { onDelete: "cascade" }),
    ipHash: text("ip_hash").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(nowMs),
  },
  (t) => ({
    uniqPerIp: uniqueIndex("reports_code_ip_unique").on(t.codeId, t.ipHash),
  }),
);

// Rate limiting only. Rows older than 7 days are deleted by the cleanup run.
export const rateEvents = sqliteTable(
  "rate_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ipHash: text("ip_hash").notNull(),
    action: text("action").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(nowMs),
  },
  (t) => ({
    lookupIdx: index("rate_events_lookup_idx").on(t.ipHash, t.action, t.createdAt),
  }),
);

export const speedReports = sqliteTable(
  "speed_reports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    city: text("city").notNull(),
    state: text("state").notNull(),
    downMbps: real("down_mbps").notNull(),
    upMbps: real("up_mbps").notNull(),
    pingMs: real("ping_ms").notNull(),
    timeBucket: text("time_bucket").notNull(),
    device: text("device"),
    source: text("source").notNull().default("cape.rip"),
    lat: real("lat"), // Rounded to 2 decimal places
    lng: real("lng"), // Rounded to 2 decimal places
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(nowMs),
    fingerprint: text("fingerprint"), // IP hash
    status: text("status").notNull().default("active"),
  },
  (t) => ({
    cityStateIdx: index("speed_reports_city_state_idx").on(t.city, t.state),
    statusIdx: index("speed_reports_status_idx").on(t.status),
  }),
);

export type Code = typeof codes.$inferSelect;
