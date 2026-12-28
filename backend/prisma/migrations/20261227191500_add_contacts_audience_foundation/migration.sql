-- CreateTable
CREATE TABLE `contacts` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `active_email` VARCHAR(255) NULL,
    `first_name` VARCHAR(100) NULL,
    `last_name` VARCHAR(100) NULL,
    `status` ENUM('PENDING', 'SUBSCRIBED', 'UNSUBSCRIBED', 'BOUNCED', 'COMPLAINED') NOT NULL DEFAULT 'PENDING',
    `phone` VARCHAR(40) NULL,
    `company` VARCHAR(150) NULL,
    `job_title` VARCHAR(120) NULL,
    `country` VARCHAR(100) NULL,
    `timezone` VARCHAR(64) NULL,
    `custom_fields` JSON NULL,
    `consent_status` ENUM('UNKNOWN', 'GRANTED', 'DENIED', 'WITHDRAWN') NOT NULL DEFAULT 'UNKNOWN',
    `consent_source` VARCHAR(100) NULL,
    `consented_at` DATETIME(3) NULL,
    `consent_updated_at` DATETIME(3) NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_contacts_organization_id`(`organization_id`),
    INDEX `idx_contacts_org_email`(`organization_id`, `email`),
    INDEX `idx_contacts_org_deleted_status`(`organization_id`, `deleted_at`, `status`),
    INDEX `idx_contacts_org_deleted_consent`(`organization_id`, `deleted_at`, `consent_status`),
    INDEX `idx_contacts_org_deleted_created`(`organization_id`, `deleted_at`, `created_at`),
    INDEX `idx_contacts_org_deleted_name`(`organization_id`, `deleted_at`, `first_name`, `last_name`),
    UNIQUE INDEX `uq_contacts_org_active_email`(`organization_id`, `active_email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contact_lists` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_contact_lists_organization_id`(`organization_id`),
    INDEX `idx_contact_lists_org_deleted_name`(`organization_id`, `deleted_at`, `name`),
    INDEX `idx_contact_lists_org_deleted_created`(`organization_id`, `deleted_at`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contact_list_members` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `contact_id` CHAR(36) NOT NULL,
    `contact_list_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_contact_list_members_organization_id`(`organization_id`),
    INDEX `idx_contact_list_members_contact_id`(`contact_id`),
    INDEX `idx_contact_list_members_list_id`(`contact_list_id`),
    UNIQUE INDEX `uq_contact_list_members_org_contact_list`(`organization_id`, `contact_id`, `contact_list_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tags` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `name` VARCHAR(60) NOT NULL,
    `color` VARCHAR(16) NOT NULL DEFAULT '#4F46E5',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_tags_organization_id`(`organization_id`),
    UNIQUE INDEX `uq_tags_org_name`(`organization_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contact_tags` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `contact_id` CHAR(36) NOT NULL,
    `tag_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_contact_tags_organization_id`(`organization_id`),
    INDEX `idx_contact_tags_contact_id`(`contact_id`),
    INDEX `idx_contact_tags_tag_id`(`tag_id`),
    UNIQUE INDEX `uq_contact_tags_org_contact_tag`(`organization_id`, `contact_id`, `tag_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `custom_field_definitions` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `key` VARCHAR(64) NOT NULL,
    `field_type` ENUM('TEXT', 'NUMBER', 'DATE', 'BOOLEAN', 'DROPDOWN') NOT NULL,
    `options` JSON NULL,
    `is_required` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_custom_field_definitions_organization_id`(`organization_id`),
    UNIQUE INDEX `uq_custom_field_definitions_org_key`(`organization_id`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `contacts` ADD CONSTRAINT `contacts_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contact_lists` ADD CONSTRAINT `contact_lists_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contact_list_members` ADD CONSTRAINT `contact_list_members_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contact_list_members` ADD CONSTRAINT `contact_list_members_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contact_list_members` ADD CONSTRAINT `contact_list_members_contact_list_id_fkey` FOREIGN KEY (`contact_list_id`) REFERENCES `contact_lists`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tags` ADD CONSTRAINT `tags_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contact_tags` ADD CONSTRAINT `contact_tags_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contact_tags` ADD CONSTRAINT `contact_tags_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contact_tags` ADD CONSTRAINT `contact_tags_tag_id_fkey` FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `custom_field_definitions` ADD CONSTRAINT `custom_field_definitions_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
