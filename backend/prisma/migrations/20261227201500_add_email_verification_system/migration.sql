-- AlterTable
ALTER TABLE `contacts` ADD COLUMN `verification_status` ENUM('VALID', 'INVALID', 'CATCH_ALL', 'UNKNOWN', 'SPAMTRAP', 'ABUSE', 'DO_NOT_MAIL') NULL,
    ADD COLUMN `verification_sub_status` ENUM('NONE', 'DISPOSABLE', 'ROLE_BASED', 'ROLE_BASED_CATCH_ALL', 'GLOBAL_SUPPRESSION', 'TOXIC', 'POSSIBLE_TRAP', 'MAILBOX_NOT_FOUND', 'FAILED_SYNTAX_CHECK', 'NO_DNS_ENTRIES', 'GREYLISTED', 'ANTISPAM_SYSTEM', 'MAIL_SERVER_DID_NOT_RESPOND', 'TIMEOUT_EXCEEDED', 'MAILBOX_QUOTA_EXCEEDED', 'OTHER') NULL,
    ADD COLUMN `verified_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `email_verification_batches` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `created_by_user_id` CHAR(36) NULL,
    `filename` VARCHAR(255) NOT NULL,
    `status` ENUM('QUEUED', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED') NOT NULL DEFAULT 'QUEUED',
    `input_emails` JSON NULL,
    `total_emails` INTEGER NOT NULL DEFAULT 0,
    `processed_emails` INTEGER NOT NULL DEFAULT 0,
    `valid_count` INTEGER NOT NULL DEFAULT 0,
    `invalid_count` INTEGER NOT NULL DEFAULT 0,
    `catch_all_count` INTEGER NOT NULL DEFAULT 0,
    `unknown_count` INTEGER NOT NULL DEFAULT 0,
    `spamtrap_count` INTEGER NOT NULL DEFAULT 0,
    `abuse_count` INTEGER NOT NULL DEFAULT 0,
    `do_not_mail_count` INTEGER NOT NULL DEFAULT 0,
    `disposable_count` INTEGER NOT NULL DEFAULT 0,
    `role_based_count` INTEGER NOT NULL DEFAULT 0,
    `error_count` INTEGER NOT NULL DEFAULT 0,
    `error_summary` VARCHAR(500) NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_email_verification_batches_org_id`(`organization_id`),
    INDEX `idx_email_verification_batches_org_status_created`(`organization_id`, `status`, `created_at`),
    INDEX `idx_email_verification_batches_created_by`(`created_by_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `email_verifications` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `batch_id` CHAR(36) NULL,
    `email` VARCHAR(255) NOT NULL,
    `normalized_email` VARCHAR(255) NOT NULL,
    `provider` VARCHAR(50) NOT NULL,
    `status` ENUM('VALID', 'INVALID', 'CATCH_ALL', 'UNKNOWN', 'SPAMTRAP', 'ABUSE', 'DO_NOT_MAIL') NOT NULL,
    `sub_status` ENUM('NONE', 'DISPOSABLE', 'ROLE_BASED', 'ROLE_BASED_CATCH_ALL', 'GLOBAL_SUPPRESSION', 'TOXIC', 'POSSIBLE_TRAP', 'MAILBOX_NOT_FOUND', 'FAILED_SYNTAX_CHECK', 'NO_DNS_ENTRIES', 'GREYLISTED', 'ANTISPAM_SYSTEM', 'MAIL_SERVER_DID_NOT_RESPOND', 'TIMEOUT_EXCEEDED', 'MAILBOX_QUOTA_EXCEEDED', 'OTHER') NOT NULL DEFAULT 'NONE',
    `provider_status` VARCHAR(80) NULL,
    `provider_sub_status` VARCHAR(80) NULL,
    `verified_at` DATETIME(3) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `provider_response` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_email_verifications_org_id`(`organization_id`),
    INDEX `idx_email_verifications_org_status_expires`(`organization_id`, `status`, `expires_at`),
    INDEX `idx_email_verifications_batch_id`(`batch_id`),
    UNIQUE INDEX `uq_email_verifications_org_email`(`organization_id`, `normalized_email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `email_verification_batches` ADD CONSTRAINT `email_verification_batches_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_verification_batches` ADD CONSTRAINT `email_verification_batches_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_verifications` ADD CONSTRAINT `email_verifications_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `email_verifications` ADD CONSTRAINT `email_verifications_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `email_verification_batches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
