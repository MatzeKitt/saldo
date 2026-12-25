CREATE TABLE `asset` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`title` text NOT NULL,
	`date` text NOT NULL,
	`cost` integer NOT NULL,
	`years` integer NOT NULL,
	`group` text NOT NULL,
	`note` text NOT NULL,
	`disposed` text,
	`source` text NOT NULL,
	`external_id` text,
	`deleted_at` integer,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `asset_external` ON `asset` (`user_id`,`source`,`external_id`);--> statement-breakpoint
CREATE TABLE `booking` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`date` text NOT NULL,
	`title` text NOT NULL,
	`amount` integer,
	`category_id` text,
	`note` text NOT NULL,
	`occasion` text NOT NULL,
	`guests` text NOT NULL,
	`recurring_id` text,
	`source` text NOT NULL,
	`external_id` text,
	`review` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `booking_date` ON `booking` (`user_id`,`date`);--> statement-breakpoint
CREATE UNIQUE INDEX `booking_external` ON `booking` (`user_id`,`source`,`external_id`);--> statement-breakpoint
CREATE TABLE `category` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`area` text NOT NULL,
	`target` text NOT NULL,
	`share` integer NOT NULL,
	`tag` text NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `connection` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`token` text NOT NULL,
	`secret` text NOT NULL,
	`config` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_at` integer,
	`problem` text,
	`removed_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `recurring` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`title` text NOT NULL,
	`amount` integer NOT NULL,
	`category_id` text NOT NULL,
	`interval` text NOT NULL,
	`anchor` text NOT NULL,
	`next` text NOT NULL,
	`note` text NOT NULL,
	PRIMARY KEY(`user_id`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `session` (
	`hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`locale` text DEFAULT 'de' NOT NULL,
	`time_zone` text DEFAULT 'Europe/Berlin' NOT NULL,
	`created_at` integer NOT NULL
);
