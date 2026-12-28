-- CreateTable
CREATE TABLE `signup_forms` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `created_by_user_id` CHAR(36) NULL,
    `updated_by_user_id` CHAR(36) NULL,
    `name` VARCHAR(150) NOT NULL,
    `public_slug` VARCHAR(120) NOT NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'PAUSED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `heading` VARCHAR(200) NULL,
    `description` VARCHAR(1000) NULL,
    `submit_button_label` VARCHAR(80) NOT NULL DEFAULT 'Subscribe',
    `success_message` VARCHAR(500) NOT NULL DEFAULT 'Thank you for subscribing!',
    `redirect_url` VARCHAR(1024) NULL,
    `fields_config` JSON NOT NULL,
    `consent_config` JSON NULL,
    `style_config` JSON NULL,
    `double_opt_in_enabled` BOOLEAN NOT NULL DEFAULT false,
    `target_list_id` CHAR(36) NULL,
    `tag_ids` JSON NULL,
    `include_catch_all` BOOLEAN NOT NULL DEFAULT true,
    `published_at` DATETIME(3) NULL,
    `paused_at` DATETIME(3) NULL,
    `archived_at` DATETIME(3) NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_signup_forms_public_slug`(`public_slug`),
    INDEX `idx_signup_forms_org_id`(`organization_id`),
    INDEX `idx_signup_forms_org_del_status`(`organization_id`, `deleted_at`, `status`),
    INDEX `idx_signup_forms_target_list_id`(`target_list_id`),
    INDEX `idx_signup_forms_created_by`(`created_by_user_id`),
    INDEX `idx_signup_forms_updated_by`(`updated_by_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `form_submissions` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `form_id` CHAR(36) NOT NULL,
    `contact_id` CHAR(36) NULL,
    `submission_key` CHAR(64) NOT NULL,
    `email_normalized` VARCHAR(255) NOT NULL,
    `status` ENUM('ACCEPTED', 'PENDING_VERIFICATION', 'REJECTED', 'SUPPRESSED', 'DUPLICATE', 'SPAM_BLOCKED') NOT NULL,
    `contact_created` BOOLEAN NOT NULL DEFAULT false,
    `contact_existed` BOOLEAN NOT NULL DEFAULT false,
    `list_added` BOOLEAN NOT NULL DEFAULT false,
    `verification_status` VARCHAR(40) NULL,
    `verification_sub` VARCHAR(60) NULL,
    `verification_warning` VARCHAR(500) NULL,
    `consent_granted` BOOLEAN NOT NULL DEFAULT false,
    `consent_evidence` JSON NULL,
    `double_opt_in_pending` BOOLEAN NOT NULL DEFAULT false,
    `submitted_data` JSON NULL,
    `processing_notes` VARCHAR(500) NULL,
    `error_code` VARCHAR(80) NULL,
    `error_message` VARCHAR(500) NULL,
    `source_hash` CHAR(64) NULL,
    `submitted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `uq_form_submissions_key`(`submission_key`),
    INDEX `idx_form_submissions_org_id`(`organization_id`),
    INDEX `idx_form_submissions_org_form_time`(`organization_id`, `form_id`, `submitted_at`),
    INDEX `idx_form_submissions_form_status_time`(`form_id`, `status`, `submitted_at`),
    INDEX `idx_form_submissions_form_email`(`form_id`, `email_normalized`),
    INDEX `idx_form_submissions_contact_id`(`contact_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `signup_forms` ADD CONSTRAINT `signup_forms_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `signup_forms` ADD CONSTRAINT `signup_forms_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `signup_forms` ADD CONSTRAINT `signup_forms_updated_by_user_id_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `signup_forms` ADD CONSTRAINT `signup_forms_target_list_id_fkey` FOREIGN KEY (`target_list_id`) REFERENCES `contact_lists`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `form_submissions` ADD CONSTRAINT `form_submissions_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `form_submissions` ADD CONSTRAINT `form_submissions_form_id_fkey` FOREIGN KEY (`form_id`) REFERENCES `signup_forms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `form_submissions` ADD CONSTRAINT `form_submissions_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
