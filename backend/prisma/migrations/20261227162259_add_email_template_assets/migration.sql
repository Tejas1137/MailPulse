-- CreateTable
CREATE TABLE `email_template_assets` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `uploaded_by_user_id` CHAR(36) NULL,
    `original_filename` VARCHAR(255) NOT NULL,
    `storage_provider` VARCHAR(32) NOT NULL DEFAULT 'r2',
    `storage_key` VARCHAR(512) NOT NULL,
    `mime_type` VARCHAR(100) NOT NULL,
    `size_bytes` INTEGER NOT NULL,
    `width` INTEGER NULL,
    `height` INTEGER NULL,
    `public_url` VARCHAR(1024) NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_email_template_assets_storage_key`(`storage_key`),
    INDEX `idx_email_template_assets_organization_id`(`organization_id`),
    INDEX `idx_email_template_assets_org_deleted_created`(`organization_id`, `deleted_at`, `created_at`),
    INDEX `idx_email_template_assets_uploaded_by_user_id`(`uploaded_by_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `email_template_assets` ADD CONSTRAINT `email_template_assets_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_template_assets` ADD CONSTRAINT `email_template_assets_uploaded_by_user_id_fkey` FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
