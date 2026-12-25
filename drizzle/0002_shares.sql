ALTER TABLE `asset` ADD `share` integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE `booking` ADD `share` integer;--> statement-breakpoint
ALTER TABLE `recurring` ADD `share` integer;