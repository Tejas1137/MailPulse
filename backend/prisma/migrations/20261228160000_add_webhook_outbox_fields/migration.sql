-- AlterTable
ALTER TABLE `webhook_events` ADD COLUMN `dispatched_at` DATETIME(3) NULL,
    ADD COLUMN `outbox_status` ENUM('PENDING', 'DISPATCHED') NOT NULL DEFAULT 'PENDING';

-- CreateIndex
CREATE UNIQUE INDEX `uq_webhook_deliveries_sub_event` ON `webhook_deliveries`(`subscription_id`, `webhook_event_id`);

-- CreateIndex
CREATE INDEX `idx_webhook_events_outbox_created` ON `webhook_events`(`outbox_status`, `created_at`);
