-- AlterTable
ALTER TABLE `form_submissions` ADD COLUMN `opt_in_confirmed_at` DATETIME(3) NULL,
    ADD COLUMN `opt_in_status` ENUM('PENDING', 'CONFIRMED', 'EXPIRED', 'CANCELLED') NULL;

-- CreateTable
CREATE TABLE `landing_pages` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `created_by_user_id` CHAR(36) NULL,
    `updated_by_user_id` CHAR(36) NULL,
    `name` VARCHAR(150) NOT NULL,
    `public_slug` VARCHAR(120) NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `published_version` INTEGER NULL,
    `sections_config` JSON NOT NULL,
    `page_settings` JSON NULL,
    `seo_title` VARCHAR(160) NULL,
    `seo_description` VARCHAR(320) NULL,
    `social_title` VARCHAR(160) NULL,
    `social_image_url` VARCHAR(1024) NULL,
    `canonical_url` VARCHAR(1024) NULL,
    `published_at` DATETIME(3) NULL,
    `unpublished_at` DATETIME(3) NULL,
    `archived_at` DATETIME(3) NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_landing_pages_public_slug`(`public_slug`),
    INDEX `idx_landing_pages_org_id`(`organization_id`),
    INDEX `idx_landing_pages_org_del_status`(`organization_id`, `deleted_at`, `status`),
    INDEX `idx_landing_pages_created_by`(`created_by_user_id`),
    INDEX `idx_landing_pages_updated_by`(`updated_by_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `landing_page_versions` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `landing_page_id` CHAR(36) NOT NULL,
    `version_number` INTEGER NOT NULL,
    `sections_config` JSON NOT NULL,
    `page_settings` JSON NULL,
    `seo_title` VARCHAR(160) NULL,
    `seo_description` VARCHAR(320) NULL,
    `social_title` VARCHAR(160) NULL,
    `social_image_url` VARCHAR(1024) NULL,
    `canonical_url` VARCHAR(1024) NULL,
    `published_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_lp_versions_org_id`(`organization_id`),
    UNIQUE INDEX `uq_lp_versions_page_num`(`landing_page_id`, `version_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `double_opt_in_tokens` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `contact_id` CHAR(36) NOT NULL,
    `form_id` CHAR(36) NULL,
    `submission_id` CHAR(36) NULL,
    `token_hash` CHAR(64) NOT NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `consent_source` VARCHAR(120) NOT NULL,
    `consent_evidence` JSON NULL,
    `email_dispatched` BOOLEAN NOT NULL DEFAULT false,
    `dispatch_note` VARCHAR(300) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `confirmed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_double_opt_in_submission_id`(`submission_id`),
    UNIQUE INDEX `uq_double_opt_in_token_hash`(`token_hash`),
    INDEX `idx_double_opt_in_org_id`(`organization_id`),
    INDEX `idx_double_opt_in_contact_status`(`contact_id`, `status`),
    INDEX `idx_double_opt_in_expires_at`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `page_analytics_events` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `landing_page_id` CHAR(36) NULL,
    `form_id` CHAR(36) NULL,
    `event_type` ENUM('PAGE_VIEW', 'FORM_VIEW', 'FORM_SUBMISSION', 'OPT_IN_CONFIRMED') NOT NULL,
    `visitor_hash` CHAR(64) NOT NULL,
    `event_date` CHAR(10) NOT NULL,
    `dedupe_key` VARCHAR(191) NOT NULL,
    `occurred_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `uq_page_analytics_dedupe_key`(`dedupe_key`),
    INDEX `idx_page_analytics_org_date`(`organization_id`, `event_date`),
    INDEX `idx_page_analytics_page_type_date`(`landing_page_id`, `event_type`, `event_date`),
    INDEX `idx_page_analytics_form_type_date`(`form_id`, `event_type`, `event_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `landing_pages` ADD CONSTRAINT `landing_pages_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `landing_pages` ADD CONSTRAINT `landing_pages_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `landing_pages` ADD CONSTRAINT `landing_pages_updated_by_user_id_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `landing_page_versions` ADD CONSTRAINT `landing_page_versions_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `landing_page_versions` ADD CONSTRAINT `landing_page_versions_landing_page_id_fkey` FOREIGN KEY (`landing_page_id`) REFERENCES `landing_pages`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `double_opt_in_tokens` ADD CONSTRAINT `double_opt_in_tokens_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `double_opt_in_tokens` ADD CONSTRAINT `double_opt_in_tokens_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `double_opt_in_tokens` ADD CONSTRAINT `double_opt_in_tokens_form_id_fkey` FOREIGN KEY (`form_id`) REFERENCES `signup_forms`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `double_opt_in_tokens` ADD CONSTRAINT `double_opt_in_tokens_submission_id_fkey` FOREIGN KEY (`submission_id`) REFERENCES `form_submissions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_analytics_events` ADD CONSTRAINT `page_analytics_events_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_analytics_events` ADD CONSTRAINT `page_analytics_events_landing_page_id_fkey` FOREIGN KEY (`landing_page_id`) REFERENCES `landing_pages`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `page_analytics_events` ADD CONSTRAINT `page_analytics_events_form_id_fkey` FOREIGN KEY (`form_id`) REFERENCES `signup_forms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
