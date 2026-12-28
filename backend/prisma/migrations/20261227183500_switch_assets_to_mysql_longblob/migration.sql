-- AlterTable
ALTER TABLE `email_template_assets` ADD COLUMN `alt_text` VARCHAR(300) NULL,
    ADD COLUMN `file_data` LONGBLOB NULL,
    ADD COLUMN `public_id` CHAR(36) NULL,
    ADD COLUMN `public_token_hash` VARCHAR(255) NULL,
    ADD COLUMN `stored_filename` VARCHAR(255) NULL,
    MODIFY `storage_provider` VARCHAR(32) NOT NULL DEFAULT 'database';

-- CreateIndex
CREATE UNIQUE INDEX `uq_email_template_assets_public_id` ON `email_template_assets`(`public_id`);

-- CreateIndex
CREATE INDEX `idx_email_template_assets_org_deleted_mime` ON `email_template_assets`(`organization_id`, `deleted_at`, `mime_type`);
