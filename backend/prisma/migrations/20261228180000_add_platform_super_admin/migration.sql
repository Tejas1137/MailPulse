-- CreateTable
CREATE TABLE `platform_admins` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `first_name` VARCHAR(100) NOT NULL,
    `last_name` VARCHAR(100) NOT NULL,
    `role` ENUM('SUPER_ADMIN', 'SUPPORT_ADMIN', 'SECURITY_ADMIN', 'READ_ONLY') NOT NULL DEFAULT 'READ_ONLY',
    `status` ENUM('ACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
    `failed_login_attempts` INTEGER NOT NULL DEFAULT 0,
    `locked_until` DATETIME(3) NULL,
    `last_login_at` DATETIME(3) NULL,
    `mfa_enabled` BOOLEAN NOT NULL DEFAULT false,
    `mfa_secret_encrypted` VARCHAR(500) NULL,
    `mfa_recovery_codes_hash` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_platform_admins_email`(`email`),
    INDEX `idx_platform_admins_status`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `platform_admin_sessions` (
    `id` CHAR(36) NOT NULL,
    `platform_admin_id` CHAR(36) NOT NULL,
    `refresh_token_hash` VARCHAR(128) NOT NULL,
    `token_family_id` CHAR(36) NOT NULL,
    `ip_address` VARCHAR(64) NULL,
    `user_agent` VARCHAR(500) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `last_used_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `revoked_reason` VARCHAR(120) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_platform_admin_sessions_token_hash`(`refresh_token_hash`),
    INDEX `idx_platform_admin_sessions_lookup`(`platform_admin_id`, `revoked_at`, `expires_at`),
    INDEX `idx_platform_admin_sessions_family`(`token_family_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `platform_admin_audit_logs` (
    `id` CHAR(36) NOT NULL,
    `platform_admin_id` CHAR(36) NULL,
    `action` VARCHAR(100) NOT NULL,
    `target_type` VARCHAR(60) NOT NULL,
    `target_id` VARCHAR(120) NULL,
    `reason` VARCHAR(500) NULL,
    `ip_address` VARCHAR(64) NULL,
    `user_agent` VARCHAR(500) NULL,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_platform_audit_admin_created`(`platform_admin_id`, `created_at`),
    INDEX `idx_platform_audit_action_created`(`action`, `created_at`),
    INDEX `idx_platform_audit_target`(`target_type`, `target_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `platform_admin_sessions` ADD CONSTRAINT `platform_admin_sessions_platform_admin_id_fkey` FOREIGN KEY (`platform_admin_id`) REFERENCES `platform_admins`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_admin_audit_logs` ADD CONSTRAINT `platform_admin_audit_logs_platform_admin_id_fkey` FOREIGN KEY (`platform_admin_id`) REFERENCES `platform_admins`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
