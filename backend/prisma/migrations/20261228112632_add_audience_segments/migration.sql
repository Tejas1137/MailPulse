-- AlterTable
ALTER TABLE `contacts` ADD COLUMN `city` VARCHAR(100) NULL,
    ADD COLUMN `state` VARCHAR(100) NULL;

-- CreateTable
CREATE TABLE `segments` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `created_by_user_id` CHAR(36) NULL,
    `updated_by_user_id` CHAR(36) NULL,
    `name` VARCHAR(150) NOT NULL,
    `description` VARCHAR(500) NULL,
    `match_type` ENUM('ALL', 'ANY') NOT NULL DEFAULT 'ALL',
    `filter_config` JSON NOT NULL,
    `cached_count` INTEGER NOT NULL DEFAULT 0,
    `cached_eligible_count` INTEGER NOT NULL DEFAULT 0,
    `cached_catch_all_count` INTEGER NOT NULL DEFAULT 0,
    `count_updated_at` DATETIME(3) NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_segments_organization_id`(`organization_id`),
    INDEX `idx_segments_org_deleted_updated`(`organization_id`, `deleted_at`, `updated_at`),
    INDEX `idx_segments_org_deleted_name`(`organization_id`, `deleted_at`, `name`),
    INDEX `idx_segments_created_by_user_id`(`created_by_user_id`),
    INDEX `idx_segments_updated_by_user_id`(`updated_by_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `segments` ADD CONSTRAINT `segments_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `segments` ADD CONSTRAINT `segments_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `segments` ADD CONSTRAINT `segments_updated_by_user_id_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
