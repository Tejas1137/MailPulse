-- CreateTable
CREATE TABLE `email_templates` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `created_by_user_id` CHAR(36) NULL,
    `updated_by_user_id` CHAR(36) NULL,
    `name` VARCHAR(150) NOT NULL,
    `subject` VARCHAR(255) NULL,
    `preview_text` VARCHAR(255) NULL,
    `status` ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `schema_version` INTEGER NOT NULL DEFAULT 1,
    `design_json` JSON NOT NULL,
    `compiled_html` LONGTEXT NULL,
    `plain_text` LONGTEXT NULL,
    `thumbnail_url` VARCHAR(512) NULL,
    `is_starter` BOOLEAN NOT NULL DEFAULT false,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_email_templates_organization_id`(`organization_id`),
    INDEX `idx_email_templates_org_deleted_status`(`organization_id`, `deleted_at`, `status`),
    INDEX `idx_email_templates_org_updated_at`(`organization_id`, `updated_at`),
    INDEX `idx_email_templates_created_by_user_id`(`created_by_user_id`),
    INDEX `idx_email_templates_updated_by_user_id`(`updated_by_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `email_templates` ADD CONSTRAINT `email_templates_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_templates` ADD CONSTRAINT `email_templates_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_templates` ADD CONSTRAINT `email_templates_updated_by_user_id_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
