CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at_utc` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `business_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`trade_name` text NOT NULL,
	`legal_name` text NOT NULL,
	`tax_id_label` text NOT NULL,
	`tax_id_number` text NOT NULL,
	`logo_url` text,
	`signature_url` text,
	`phone` text,
	`whats_app` text,
	`email` text,
	`address` text,
	`website` text,
	`manager_name` text,
	`manager_title` text,
	`bank_info_json` text,
	`brand_primary_hex` text DEFAULT '#1F4E79' NOT NULL,
	`country_code` text DEFAULT 'PE' NOT NULL,
	`currency_iso` text DEFAULT 'PEN' NOT NULL,
	`currency_decimals` integer DEFAULT 2 NOT NULL,
	`tax_mode` text DEFAULT 'IMPUESTO_ANADIDO' NOT NULL,
	`tax_rate_bps` integer DEFAULT 1800 NOT NULL,
	`boleta_id_threshold_minor` integer DEFAULT 70000 NOT NULL,
	`pdf_preferences_json` text,
	`ticket_width_mm` integer DEFAULT 80 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_categories_name` ON `categories` (`company_id`,`name`);--> statement-breakpoint
CREATE TABLE `clients` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`document_type` text DEFAULT 'SIN_DOCUMENTO' NOT NULL,
	`document_number` text,
	`name` text NOT NULL,
	`phone` text,
	`email` text,
	`address` text,
	`notes` text
);
--> statement-breakpoint
CREATE INDEX `idx_clients_name` ON `clients` (`company_id`,`name`);--> statement-breakpoint
CREATE TABLE `commercial_conditions` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`display_order` integer DEFAULT 0 NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_commercial_conditions_order` ON `commercial_conditions` (`company_id`,`display_order`);--> statement-breakpoint
CREATE TABLE `document_series` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`document_type` text NOT NULL,
	`series_code` text NOT NULL,
	`last_correlative` integer DEFAULT 0 NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`is_electronic` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ux_document_series_code` ON `document_series` (`company_id`,`document_type`,`series_code`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`category_id` text,
	`code` text,
	`name` text NOT NULL,
	`description` text,
	`unit` text NOT NULL,
	`purchase_price_minor` integer DEFAULT 0 NOT NULL,
	`sale_price_minor` integer DEFAULT 0 NOT NULL,
	`tax_affectation` text DEFAULT 'GRAVADO' NOT NULL,
	`default_waste_bps` integer DEFAULT 0 NOT NULL,
	`commercial_yield` real,
	`commercial_step` real,
	`is_active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_products_name` ON `products` (`company_id`,`name`);--> statement-breakpoint
CREATE TABLE `sync_media_queue` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`field_name` text NOT NULL,
	`folder` text NOT NULL,
	`local_uri` text NOT NULL,
	`remote_url` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`error_message` text,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_sync_media_status` ON `sync_media_queue` (`status`,`created_at_utc`);--> statement-breakpoint
CREATE TABLE `sync_outbox` (
	`idempotency_key` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`operation` text NOT NULL,
	`base_version` integer DEFAULT 0 NOT NULL,
	`payload_json` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`next_retry_at_utc` text,
	`error_code` text,
	`error_message` text,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_sync_outbox_status` ON `sync_outbox` (`status`,`next_retry_at_utc`,`created_at_utc`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at_utc` text NOT NULL
);
