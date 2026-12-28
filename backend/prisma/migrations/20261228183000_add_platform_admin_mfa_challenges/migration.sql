-- AlterTable
ALTER TABLE `platform_admins` ADD COLUMN `mfa_enrolled_at` DATETIME(3) NULL,
    ADD COLUMN `mfa_pending_secret_encrypted` VARCHAR(500) NULL;

-- CreateTable
CREATE TABLE `platform_admin_mfa_challenges` (
    `id` CHAR(36) NOT NULL,
    `platform_admin_id` CHAR(36) NOT NULL,
    `challenge_token_hash` VARCHAR(128) NOT NULL,
    `attempt_count` INTEGER NOT NULL DEFAULT 0,
    `max_attempts` INTEGER NOT NULL DEFAULT 5,
    `expires_at` DATETIME(3) NOT NULL,
    `consumed_at` DATETIME(3) NULL,
    `ip_address` VARCHAR(64) NULL,
    `user_agent` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `uq_platform_mfa_challenge_hash`(`challenge_token_hash`),
    INDEX `idx_platform_mfa_challenge_admin_exp`(`platform_admin_id`, `expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `platform_admin_mfa_challenges` ADD CONSTRAINT `platform_admin_mfa_challenges_platform_admin_id_fkey` FOREIGN KEY (`platform_admin_id`) REFERENCES `platform_admins`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
