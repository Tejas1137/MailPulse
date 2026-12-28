-- AlterTable
ALTER TABLE `organizations` ADD COLUMN `address_line_1` VARCHAR(200) NULL,
    ADD COLUMN `address_line_2` VARCHAR(200) NULL,
    ADD COLUMN `billing_email` VARCHAR(255) NULL,
    ADD COLUMN `billing_name` VARCHAR(180) NULL,
    ADD COLUMN `city` VARCHAR(100) NULL,
    ADD COLUMN `country` CHAR(2) NULL,
    ADD COLUMN `currency` CHAR(3) NOT NULL DEFAULT 'USD',
    ADD COLUMN `language` VARCHAR(16) NOT NULL DEFAULT 'en',
    ADD COLUMN `postal_code` VARCHAR(32) NULL,
    ADD COLUMN `state` VARCHAR(100) NULL,
    ADD COLUMN `tax_id` VARCHAR(64) NULL;

-- CreateTable
CREATE TABLE `plans` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `is_dev_default` BOOLEAN NOT NULL DEFAULT false,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_plans_code`(`code`),
    INDEX `idx_plans_active_sort`(`active`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `plan_prices` (
    `id` CHAR(36) NOT NULL,
    `plan_id` CHAR(36) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `billing_interval` ENUM('MONTHLY', 'ANNUAL') NOT NULL,
    `amount_minor` INTEGER NOT NULL,
    `is_dev_placeholder` BOOLEAN NOT NULL DEFAULT true,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_plan_prices_plan_active`(`plan_id`, `active`),
    UNIQUE INDEX `uq_plan_prices_plan_currency_interval`(`plan_id`, `currency`, `billing_interval`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `plan_entitlements` (
    `id` CHAR(36) NOT NULL,
    `plan_id` CHAR(36) NOT NULL,
    `feature_key` VARCHAR(80) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `limit_value` BIGINT NULL,
    `soft_limit_ratio` INTEGER NULL,
    `limit_mode` ENUM('HARD', 'SOFT') NOT NULL DEFAULT 'HARD',
    `configuration` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_plan_entitlements_feature_key`(`feature_key`),
    UNIQUE INDEX `uq_plan_entitlements_plan_feature`(`plan_id`, `feature_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `subscriptions` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `plan_id` CHAR(36) NOT NULL,
    `plan_price_id` CHAR(36) NULL,
    `status` ENUM('TRIALING', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'EXPIRED', 'CANCELED') NOT NULL DEFAULT 'TRIALING',
    `billing_interval` ENUM('MONTHLY', 'ANNUAL') NOT NULL DEFAULT 'MONTHLY',
    `currency` CHAR(3) NOT NULL DEFAULT 'USD',
    `amount_minor` INTEGER NOT NULL DEFAULT 0,
    `trial_starts_at` DATETIME(3) NULL,
    `trial_ends_at` DATETIME(3) NULL,
    `current_period_starts_at` DATETIME(3) NOT NULL,
    `current_period_ends_at` DATETIME(3) NOT NULL,
    `cancel_at_period_end` BOOLEAN NOT NULL DEFAULT false,
    `canceled_at` DATETIME(3) NULL,
    `grace_period_ends_at` DATETIME(3) NULL,
    `pending_plan_id` CHAR(36) NULL,
    `pending_plan_price_id` CHAR(36) NULL,
    `pending_change_effective_at` DATETIME(3) NULL,
    `provider_name` VARCHAR(50) NOT NULL DEFAULT 'none',
    `provider_customer_id` VARCHAR(120) NULL,
    `provider_subscription_id` VARCHAR(120) NULL,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_subscriptions_org_status`(`organization_id`, `status`),
    INDEX `idx_subscriptions_org_created`(`organization_id`, `created_at`),
    INDEX `idx_subscriptions_status_period_end`(`status`, `current_period_ends_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `subscription_change_requests` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `subscription_id` CHAR(36) NOT NULL,
    `requested_by_user_id` CHAR(36) NULL,
    `change_type` ENUM('UPGRADE', 'DOWNGRADE', 'RENEWAL', 'INTERVAL_CHANGE', 'CANCEL', 'REACTIVATE', 'DEV_INIT') NOT NULL,
    `status` ENUM('REQUESTED', 'APPLIED', 'CANCELED') NOT NULL DEFAULT 'REQUESTED',
    `from_plan_id` CHAR(36) NOT NULL,
    `to_plan_id` CHAR(36) NULL,
    `to_plan_price_id` CHAR(36) NULL,
    `effective_at` DATETIME(3) NULL,
    `notes` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_sub_change_req_org_created`(`organization_id`, `created_at`),
    INDEX `idx_sub_change_req_sub_status`(`subscription_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `usage_records` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `metric_key` ENUM('ACTIVE_CONTACTS', 'EMAILS_SENT', 'CAMPAIGN_SENDS', 'TEAM_MEMBERS', 'API_REQUESTS', 'EMAIL_TEMPLATES', 'FORMS', 'LANDING_PAGES', 'STORAGE_BYTES') NOT NULL,
    `quantity` BIGINT NOT NULL,
    `period_start` DATETIME(3) NOT NULL,
    `period_end` DATETIME(3) NOT NULL,
    `source_type` VARCHAR(60) NOT NULL,
    `source_id` VARCHAR(120) NULL,
    `idempotency_key` VARCHAR(191) NOT NULL,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `uq_usage_records_idempotency_key`(`idempotency_key`),
    INDEX `idx_usage_records_org_metric_period`(`organization_id`, `metric_key`, `period_start`, `period_end`),
    INDEX `idx_usage_records_org_created`(`organization_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoices` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `subscription_id` CHAR(36) NULL,
    `invoice_number` VARCHAR(64) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `subtotal_minor` INTEGER NOT NULL,
    `tax_minor` INTEGER NOT NULL DEFAULT 0,
    `total_minor` INTEGER NOT NULL,
    `tax_rate_basis_points` INTEGER NOT NULL DEFAULT 0,
    `tax_label` VARCHAR(60) NULL,
    `status` ENUM('DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE') NOT NULL DEFAULT 'DRAFT',
    `is_dev_simulation` BOOLEAN NOT NULL DEFAULT true,
    `billing_snapshot` JSON NULL,
    `issued_at` DATETIME(3) NULL,
    `due_at` DATETIME(3) NULL,
    `paid_at` DATETIME(3) NULL,
    `voided_at` DATETIME(3) NULL,
    `notes` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_invoices_invoice_number`(`invoice_number`),
    INDEX `idx_invoices_org_created`(`organization_id`, `created_at`),
    INDEX `idx_invoices_org_status`(`organization_id`, `status`),
    INDEX `idx_invoices_subscription_id`(`subscription_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_lines` (
    `id` CHAR(36) NOT NULL,
    `invoice_id` CHAR(36) NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `unit_amount_minor` INTEGER NOT NULL,
    `total_minor` INTEGER NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,

    INDEX `idx_invoice_lines_invoice_id`(`invoice_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_audit_logs` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `actor_user_id` CHAR(36) NULL,
    `action` VARCHAR(80) NOT NULL,
    `entity_type` VARCHAR(60) NOT NULL,
    `entity_id` CHAR(36) NULL,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_billing_audit_logs_org_created`(`organization_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `plan_prices` ADD CONSTRAINT `plan_prices_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_entitlements` ADD CONSTRAINT `plan_entitlements_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_plan_price_id_fkey` FOREIGN KEY (`plan_price_id`) REFERENCES `plan_prices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_pending_plan_id_fkey` FOREIGN KEY (`pending_plan_id`) REFERENCES `plans`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_pending_plan_price_id_fkey` FOREIGN KEY (`pending_plan_price_id`) REFERENCES `plan_prices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_change_requests` ADD CONSTRAINT `subscription_change_requests_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_change_requests` ADD CONSTRAINT `subscription_change_requests_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_change_requests` ADD CONSTRAINT `subscription_change_requests_from_plan_id_fkey` FOREIGN KEY (`from_plan_id`) REFERENCES `plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_change_requests` ADD CONSTRAINT `subscription_change_requests_to_plan_id_fkey` FOREIGN KEY (`to_plan_id`) REFERENCES `plans`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_change_requests` ADD CONSTRAINT `subscription_change_requests_to_plan_price_id_fkey` FOREIGN KEY (`to_plan_price_id`) REFERENCES `plan_prices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `usage_records` ADD CONSTRAINT `usage_records_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `billing_audit_logs` ADD CONSTRAINT `billing_audit_logs_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
