CREATE TABLE `codes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`submitted_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`expires_at` integer NOT NULL,
	`impressions` integer DEFAULT 0 NOT NULL,
	`claimed_count` integer DEFAULT 0 NOT NULL,
	`report_count` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`submitter_ip_hash` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `codes_code_unique` ON `codes` (`code`);--> statement-breakpoint
CREATE INDEX `codes_status_idx` ON `codes` (`status`);--> statement-breakpoint
CREATE TABLE `rate_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ip_hash` text NOT NULL,
	`action` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rate_events_lookup_idx` ON `rate_events` (`ip_hash`,`action`,`created_at`);--> statement-breakpoint
CREATE TABLE `reports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code_id` integer NOT NULL,
	`ip_hash` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`code_id`) REFERENCES `codes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reports_code_ip_unique` ON `reports` (`code_id`,`ip_hash`);--> statement-breakpoint
CREATE TABLE `speed_reports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`city` text NOT NULL,
	`state` text NOT NULL,
	`down_mbps` real NOT NULL,
	`up_mbps` real NOT NULL,
	`ping_ms` real NOT NULL,
	`time_bucket` text NOT NULL,
	`device` text,
	`source` text DEFAULT 'cape.rip' NOT NULL,
	`lat` real,
	`lng` real,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`fingerprint` text,
	`status` text DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `speed_reports_city_state_idx` ON `speed_reports` (`city`,`state`);--> statement-breakpoint
CREATE INDEX `speed_reports_status_idx` ON `speed_reports` (`status`);