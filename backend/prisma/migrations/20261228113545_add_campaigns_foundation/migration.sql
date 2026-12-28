-- CreateTable
CREATE TABLE `campaigns` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `created_by_user_id` CHAR(36) NULL,
    `updated_by_user_id` CHAR(36) NULL,
    `name` VARCHAR(150) NOT NULL,
    `subject` VARCHAR(255) NULL,
    `preview_text` VARCHAR(255) NULL,
    `from_name` VARCHAR(120) NULL,
    `from_email` VARCHAR(255) NULL,
    `reply_to_email` VARCHAR(255) NULL,
    `campaign_type` ENUM('REGULAR', 'AUTOMATED') NOT NULL DEFAULT 'REGULAR',
    `status` ENUM('DRAFT', 'READY', 'SCHEDULED', 'QUEUED', 'SENDING', 'PAUSED', 'COMPLETED', 'CANCELLED', 'FAILED') NOT NULL DEFAULT 'DRAFT',
    `recipient_source` ENUM('ALL_CONTACTS', 'CONTACT_LIST', 'SEGMENT') NOT NULL DEFAULT 'ALL_CONTACTS',
    `recipient_config` JSON NULL,
    `template_id` CHAR(36) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `idempotency_key` VARCHAR(128) NULL,
    `scheduled_at` DATETIME(3) NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `last_validated_at` DATETIME(3) NULL,
    `recipient_count` INTEGER NOT NULL DEFAULT 0,
    `eligible_count` INTEGER NOT NULL DEFAULT 0,
    `excluded_count` INTEGER NOT NULL DEFAULT 0,
    `valid_count` INTEGER NOT NULL DEFAULT 0,
    `catch_all_count` INTEGER NOT NULL DEFAULT 0,
    `sent_count` INTEGER NOT NULL DEFAULT 0,
    `delivered_count` INTEGER NOT NULL DEFAULT 0,
    `bounced_count` INTEGER NOT NULL DEFAULT 0,
    `complained_count` INTEGER NOT NULL DEFAULT 0,
    `failed_count` INTEGER NOT NULL DEFAULT 0,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_campaigns_organization_id`(`organization_id`),
    INDEX `idx_campaigns_org_deleted_status`(`organization_id`, `deleted_at`, `status`),
    INDEX `idx_campaigns_org_deleted_updated`(`organization_id`, `deleted_at`, `updated_at`),
    INDEX `idx_campaigns_org_template_id`(`organization_id`, `template_id`),
    INDEX `idx_campaigns_created_by_user_id`(`created_by_user_id`),
    INDEX `idx_campaigns_updated_by_user_id`(`updated_by_user_id`),
    UNIQUE INDEX `uq_campaigns_org_idempotency_key`(`organization_id`, `idempotency_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaign_events` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `contact_id` CHAR(36) NULL,
    `email` VARCHAR(255) NOT NULL,
    `event_type` ENUM('QUEUED', 'SENT', 'DELIVERED', 'OPENED', 'CLICKED', 'BOUNCED', 'COMPLAINED', 'UNSUBSCRIBED', 'FAILED') NOT NULL,
    `metadata` JSON NULL,
    `occurred_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_campaign_events_organization_id`(`organization_id`),
    INDEX `idx_campaign_events_campaign_type_time`(`campaign_id`, `event_type`, `occurred_at`),
    INDEX `idx_campaign_events_contact_id`(`contact_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_updated_by_user_id_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `email_templates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_events` ADD CONSTRAINT `campaign_events_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_events` ADD CONSTRAINT `campaign_events_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_events` ADD CONSTRAINT `campaign_events_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
