-- AlterTable
ALTER TABLE `campaign_events` ADD COLUMN `variant_id` CHAR(36) NULL;

-- AlterTable
ALTER TABLE `organization_suppressions` MODIFY `reason` ENUM('UNSUBSCRIBED', 'HARD_BOUNCE', 'SOFT_BOUNCE_THRESHOLD', 'COMPLAINT', 'MANUAL', 'ADMINISTRATIVE') NOT NULL;

-- CreateTable
CREATE TABLE `campaign_experiments` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `created_by_user_id` CHAR(36) NULL,
    `updated_by_user_id` CHAR(36) NULL,
    `name` VARCHAR(150) NOT NULL,
    `description` VARCHAR(500) NULL,
    `test_type` ENUM('SUBJECT_LINE', 'SENDER_NAME', 'EMAIL_TEMPLATE') NOT NULL,
    `status` ENUM('DRAFT', 'READY', 'RUNNING', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `winning_metric` ENUM('UNIQUE_CLICK_RATE', 'TRACKED_OPEN_RATE', 'DELIVERY_RATE') NOT NULL DEFAULT 'UNIQUE_CLICK_RATE',
    `selection_mode` ENUM('MANUAL', 'RULE_BASED') NOT NULL DEFAULT 'MANUAL',
    `min_sample_size` INTEGER NOT NULL DEFAULT 50,
    `min_observation_hours` INTEGER NOT NULL DEFAULT 24,
    `include_catch_all` BOOLEAN NOT NULL DEFAULT true,
    `winning_variant_id` CHAR(36) NULL,
    `winner_selection_method` ENUM('MANUAL', 'RULE_BASED') NULL,
    `winner_metric_value` DOUBLE NULL,
    `winner_selected_at` DATETIME(3) NULL,
    `winner_selected_by_user_id` CHAR(36) NULL,
    `winner_notes` VARCHAR(500) NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_campaign_experiments_org_id`(`organization_id`),
    INDEX `idx_campaign_experiments_org_camp_del`(`organization_id`, `campaign_id`, `deleted_at`),
    INDEX `idx_campaign_experiments_org_status`(`organization_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaign_experiment_variants` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `experiment_id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `traffic_percent` INTEGER NOT NULL,
    `subject` VARCHAR(255) NULL,
    `sender_name` VARCHAR(120) NULL,
    `template_id` CHAR(36) NULL,
    `is_control` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_experiment_variants_org_id`(`organization_id`),
    INDEX `idx_experiment_variants_exp_id`(`experiment_id`),
    INDEX `idx_experiment_variants_template_id`(`template_id`),
    UNIQUE INDEX `uq_experiment_variants_exp_name`(`experiment_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaign_experiment_assignments` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `experiment_id` CHAR(36) NOT NULL,
    `campaign_id` CHAR(36) NOT NULL,
    `variant_id` CHAR(36) NOT NULL,
    `contact_id` CHAR(36) NOT NULL,
    `email_snapshot` VARCHAR(255) NOT NULL,
    `allocation_hash` CHAR(64) NOT NULL,
    `assigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_experiment_assignments_org_id`(`organization_id`),
    INDEX `idx_experiment_assignments_exp_variant`(`experiment_id`, `variant_id`),
    INDEX `idx_experiment_assignments_contact_id`(`contact_id`),
    UNIQUE INDEX `uq_experiment_assignments_exp_contact`(`experiment_id`, `contact_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `idx_campaign_events_variant_id` ON `campaign_events`(`variant_id`);

-- AddForeignKey
ALTER TABLE `campaign_events` ADD CONSTRAINT `campaign_events_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `campaign_experiment_variants`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiments` ADD CONSTRAINT `campaign_experiments_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiments` ADD CONSTRAINT `campaign_experiments_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiments` ADD CONSTRAINT `campaign_experiments_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiments` ADD CONSTRAINT `campaign_experiments_updated_by_user_id_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiments` ADD CONSTRAINT `campaign_experiments_winner_selected_by_user_id_fkey` FOREIGN KEY (`winner_selected_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_variants` ADD CONSTRAINT `campaign_experiment_variants_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_variants` ADD CONSTRAINT `campaign_experiment_variants_experiment_id_fkey` FOREIGN KEY (`experiment_id`) REFERENCES `campaign_experiments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_variants` ADD CONSTRAINT `campaign_experiment_variants_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_variants` ADD CONSTRAINT `campaign_experiment_variants_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `email_templates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_assignments` ADD CONSTRAINT `campaign_experiment_assignments_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_assignments` ADD CONSTRAINT `campaign_experiment_assignments_experiment_id_fkey` FOREIGN KEY (`experiment_id`) REFERENCES `campaign_experiments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_assignments` ADD CONSTRAINT `campaign_experiment_assignments_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_assignments` ADD CONSTRAINT `campaign_experiment_assignments_variant_id_fkey` FOREIGN KEY (`variant_id`) REFERENCES `campaign_experiment_variants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaign_experiment_assignments` ADD CONSTRAINT `campaign_experiment_assignments_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
