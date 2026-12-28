-- AlterTable
ALTER TABLE `campaign_events` ADD COLUMN `bounce_type` ENUM('HARD_BOUNCE', 'SOFT_BOUNCE', 'UNKNOWN_BOUNCE') NULL,
    ADD COLUMN `campaign_recipient_id` CHAR(36) NULL,
    ADD COLUMN `provider_message_id` VARCHAR(255) NULL,
    ADD COLUMN `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);

-- AlterTable
ALTER TABLE `campaign_recipients` ADD COLUMN `click_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `first_clicked_at` DATETIME(3) NULL,
    ADD COLUMN `first_opened_at` DATETIME(3) NULL,
    ADD COLUMN `last_clicked_at` DATETIME(3) NULL,
    ADD COLUMN `last_opened_at` DATETIME(3) NULL,
    ADD COLUMN `open_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `soft_bounce_count` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `campaigns` ADD COLUMN `hard_bounce_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `soft_bounce_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `tracked_click_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `tracked_open_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `unique_click_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `unique_open_count` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `unsubscribe_count` INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `campaign_tracked_links` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `short_code` VARCHAR(64) NOT NULL,
    `destination_url` VARCHAR(2048) NOT NULL,
    `click_count` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `uq_campaign_tracked_links_short_code`(`short_code`),
    INDEX `idx_campaign_tracked_links_org_id`(`organization_id`),
    INDEX `idx_campaign_tracked_links_campaign_id`(`campaign_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `idx_campaign_events_org_type_time` ON `campaign_events`(`organization_id`, `event_type`, `occurred_at`);

-- CreateIndex
CREATE INDEX `idx_campaign_events_org_contact_time` ON `campaign_events`(`organization_id`, `contact_id`, `occurred_at`);

-- CreateIndex
CREATE INDEX `idx_campaign_events_recipient_id` ON `campaign_events`(`campaign_recipient_id`);

-- AddForeignKey
ALTER TABLE `campaign_events` ADD CONSTRAINT `campaign_events_campaign_recipient_id_fkey` FOREIGN KEY (`campaign_recipient_id`) REFERENCES `campaign_recipients`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_tracked_links` ADD CONSTRAINT `campaign_tracked_links_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_tracked_links` ADD CONSTRAINT `campaign_tracked_links_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
