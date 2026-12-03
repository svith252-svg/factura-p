CREATE TABLE `quote_conditions` (
	`id` text PRIMARY KEY NOT NULL,
	`quote_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`display_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `quote_dimensions` (
	`id` text PRIMARY KEY NOT NULL,
	`quote_id` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`unit` text DEFAULT 'm' NOT NULL,
	`is_derived` integer DEFAULT false NOT NULL,
	`is_manual_override` integer DEFAULT false NOT NULL,
	`formula` text,
	`value` real DEFAULT 0 NOT NULL,
	`display_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_quote_dimensions_quote` ON `quote_dimensions` (`quote_id`,`display_order`);--> statement-breakpoint
CREATE TABLE `quote_items` (
	`id` text PRIMARY KEY NOT NULL,
	`quote_id` text NOT NULL,
	`template_item_id` text,
	`product_id` text,
	`name` text NOT NULL,
	`concept_type` text DEFAULT 'MATERIAL' NOT NULL,
	`inclusion_rule` text DEFAULT 'OBLIGATORIO' NOT NULL,
	`unit` text DEFAULT 'und' NOT NULL,
	`formula_used` text,
	`base_quantity` real DEFAULT 0 NOT NULL,
	`apply_waste` integer DEFAULT false NOT NULL,
	`waste_bps` integer DEFAULT 0 NOT NULL,
	`quantity_with_waste` real DEFAULT 0 NOT NULL,
	`rounding_mode` text DEFAULT 'NONE' NOT NULL,
	`commercial_step` real,
	`rounding_decimals` integer,
	`final_quantity` real DEFAULT 0 NOT NULL,
	`catalog_purchase_price_minor` integer DEFAULT 0 NOT NULL,
	`original_unit_price_minor` integer DEFAULT 0 NOT NULL,
	`applied_unit_price_minor` integer DEFAULT 0 NOT NULL,
	`line_discount_type` text DEFAULT 'NONE' NOT NULL,
	`line_discount_bps` integer DEFAULT 0 NOT NULL,
	`line_discount_minor` integer DEFAULT 0 NOT NULL,
	`line_gross_minor` integer DEFAULT 0 NOT NULL,
	`line_net_minor` integer DEFAULT 0 NOT NULL,
	`tax_affectation` text DEFAULT 'GRAVADO' NOT NULL,
	`is_included` integer DEFAULT true NOT NULL,
	`exclusion_reason` text,
	`is_manual` integer DEFAULT false NOT NULL,
	`is_quantity_manual` integer DEFAULT false NOT NULL,
	`is_eligible_for_global_discount` integer DEFAULT true NOT NULL,
	`display_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_quote_items_quote` ON `quote_items` (`quote_id`,`display_order`);--> statement-breakpoint
CREATE TABLE `quote_payment_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`quote_id` text NOT NULL,
	`installment_number` integer NOT NULL,
	`title` text NOT NULL,
	`percentage_bps` integer DEFAULT 0 NOT NULL,
	`due_amount_minor` integer DEFAULT 0 NOT NULL,
	`paid_amount_minor` integer DEFAULT 0 NOT NULL,
	`due_date_utc` text NOT NULL,
	`status` text DEFAULT 'PENDIENTE' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_quote_schedules_quote` ON `quote_payment_schedules` (`quote_id`,`installment_number`);--> statement-breakpoint
CREATE TABLE `quotes` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`local_code` text NOT NULL,
	`quote_number` text,
	`client_id` text NOT NULL,
	`template_id` text,
	`project_name` text NOT NULL,
	`project_address` text,
	`status` text DEFAULT 'BORRADOR' NOT NULL,
	`currency_iso` text DEFAULT 'PEN' NOT NULL,
	`currency_decimals` integer DEFAULT 2 NOT NULL,
	`tax_mode` text DEFAULT 'IMPUESTO_ANADIDO' NOT NULL,
	`tax_rate_bps` integer DEFAULT 1800 NOT NULL,
	`subtotal_minor` integer DEFAULT 0 NOT NULL,
	`line_discount_total_minor` integer DEFAULT 0 NOT NULL,
	`global_discount_type` text DEFAULT 'NONE' NOT NULL,
	`global_discount_bps` integer DEFAULT 0 NOT NULL,
	`global_discount_minor` integer DEFAULT 0 NOT NULL,
	`additional_charges_minor` integer DEFAULT 0 NOT NULL,
	`taxable_base_minor` integer DEFAULT 0 NOT NULL,
	`tax_amount_minor` integer DEFAULT 0 NOT NULL,
	`total_final_minor` integer DEFAULT 0 NOT NULL,
	`issued_at_utc` text NOT NULL,
	`valid_until_utc` text NOT NULL,
	`validity_days` integer DEFAULT 15 NOT NULL,
	`notes` text,
	`snapshot_json` text,
	`created_by_user_id` text NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_quotes_company_status` ON `quotes` (`company_id`,`status`,`updated_at_utc`);--> statement-breakpoint
CREATE TABLE `service_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at_utc` text NOT NULL,
	`updated_at_utc` text NOT NULL,
	`deleted_at_utc` text,
	`sync_status` text DEFAULT 'synced' NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`category_name` text,
	`is_active` integer DEFAULT true NOT NULL,
	`is_demo` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_service_templates_name` ON `service_templates` (`company_id`,`name`);--> statement-breakpoint
CREATE TABLE `template_conditions` (
	`id` text PRIMARY KEY NOT NULL,
	`service_template_id` text NOT NULL,
	`commercial_condition_id` text,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`display_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `template_item_dependencies` (
	`id` text PRIMARY KEY NOT NULL,
	`service_template_id` text NOT NULL,
	`source_item_id` text NOT NULL,
	`dependent_item_id` text NOT NULL,
	`relation_type` text DEFAULT 'OBLIGATORIA' NOT NULL,
	`factor_or_formula` text,
	`is_mandatory` integer DEFAULT true NOT NULL,
	`update_policy` text DEFAULT 'AUTO_EXCLUDE' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_template_deps_tpl` ON `template_item_dependencies` (`service_template_id`);--> statement-breakpoint
CREATE TABLE `template_items` (
	`id` text PRIMARY KEY NOT NULL,
	`service_template_id` text NOT NULL,
	`product_id` text,
	`name` text NOT NULL,
	`concept_type` text DEFAULT 'MATERIAL' NOT NULL,
	`inclusion_rule` text DEFAULT 'OBLIGATORIO' NOT NULL,
	`unit` text DEFAULT 'und' NOT NULL,
	`quantity_formula` text,
	`default_quantity` real DEFAULT 1 NOT NULL,
	`apply_waste` integer DEFAULT false NOT NULL,
	`waste_bps` integer DEFAULT 0 NOT NULL,
	`rounding_mode` text DEFAULT 'NONE' NOT NULL,
	`commercial_step` real,
	`rounding_decimals` integer,
	`default_unit_price_minor` integer DEFAULT 0 NOT NULL,
	`tax_affectation` text DEFAULT 'GRAVADO' NOT NULL,
	`is_eligible_for_global_discount` integer DEFAULT true NOT NULL,
	`display_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_template_items_tpl` ON `template_items` (`service_template_id`,`display_order`);--> statement-breakpoint
CREATE TABLE `template_variables` (
	`id` text PRIMARY KEY NOT NULL,
	`service_template_id` text NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`unit` text DEFAULT 'm' NOT NULL,
	`is_derived` integer DEFAULT false NOT NULL,
	`formula` text,
	`default_value` real DEFAULT 0 NOT NULL,
	`min_value` real,
	`max_value` real,
	`display_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_template_variables_tpl` ON `template_variables` (`service_template_id`,`display_order`);