-- AlterTable
ALTER TABLE `campaign_events` ADD COLUMN `external_event_id` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `campaigns` ADD COLUMN `last_processed_at` DATETIME(3) NULL,
    ADD COLUMN `paused_at` DATETIME(3) NULL,
    ADD COLUMN `queued_at` DATETIME(3) NULL,
    ADD COLUMN `sending_completed_at` DATETIME(3) NULL,
    ADD COLUMN `sending_config` JSON NULL,
    ADD COLUMN `sending_started_at` DATETIME(3) NULL,
    ADD COLUMN `skipped_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `total_attempts` INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `campaign_recipients` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `contact_id` CHAR(36) NOT NULL,
    `email_snapshot` VARCHAR(255) NOT NULL,
    `status` ENUM('PENDING', 'QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'BOUNCED', 'COMPLAINED', 'FAILED', 'SKIPPED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `attempt_count` INTEGER NOT NULL DEFAULT 0,
    `last_attempt_at` DATETIME(3) NULL,
    `sent_at` DATETIME(3) NULL,
    `delivered_at` DATETIME(3) NULL,
    `failed_at` DATETIME(3) NULL,
    `last_error_code` VARCHAR(80) NULL,
    `safe_error_message` VARCHAR(500) NULL,
    `skip_reason` VARCHAR(120) NULL,
    `message_id` VARCHAR(255) NULL,
    `idempotency_key` VARCHAR(160) NOT NULL,
    `processing_token` CHAR(36) NULL,
    `claimed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_campaign_recipients_idempotency_key`(`idempotency_key`),
    INDEX `idx_campaign_recipients_organization_id`(`organization_id`),
    INDEX `idx_campaign_recipients_campaign_status`(`campaign_id`, `status`),
    INDEX `idx_campaign_recipients_contact_id`(`contact_id`),
    INDEX `idx_campaign_recipients_message_id`(`message_id`),
    UNIQUE INDEX `uq_campaign_recipients_campaign_contact`(`campaign_id`, `contact_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `organization_suppressions` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `normalized_email` VARCHAR(255) NOT NULL,
    `reason` ENUM('UNSUBSCRIBED', 'HARD_BOUNCE', 'COMPLAINT', 'MANUAL', 'ADMINISTRATIVE') NOT NULL,
    `source` VARCHAR(120) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_org_suppressions_organization_id`(`organization_id`),
    INDEX `idx_org_suppressions_org_reason`(`organization_id`, `reason`),
    UNIQUE INDEX `uq_org_suppressions_org_email`(`organization_id`, `normalized_email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `uq_campaign_events_external_event_id` ON `campaign_events`(`external_event_id`);

-- AddForeignKey
ALTER TABLE `campaign_recipients` ADD CONSTRAINT `campaign_recipients_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_recipients` ADD CONSTRAINT `campaign_recipients_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_recipients` ADD CONSTRAINT `campaign_recipients_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `organization_suppressions` ADD CONSTRAINT `organization_suppressions_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
