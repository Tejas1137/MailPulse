-- CreateTable
CREATE TABLE `automation_workflows` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `created_by_user_id` CHAR(36) NULL,
    `updated_by_user_id` CHAR(36) NULL,
    `name` VARCHAR(150) NOT NULL,
    `description` VARCHAR(500) NULL,
    `status` ENUM('DRAFT', 'READY', 'ACTIVE', 'PAUSED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `trigger_type` VARCHAR(60) NOT NULL,
    `trigger_config` JSON NULL,
    `entry_node_key` VARCHAR(80) NULL,
    `max_steps_per_execution` INTEGER NOT NULL DEFAULT 50,
    `published_at` DATETIME(3) NULL,
    `paused_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `deleted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_automation_workflows_org_id`(`organization_id`),
    INDEX `idx_automation_workflows_org_del_status`(`organization_id`, `deleted_at`, `status`),
    INDEX `idx_automation_workflows_org_trigger_status`(`organization_id`, `deleted_at`, `trigger_type`, `status`),
    INDEX `idx_automation_workflows_created_by`(`created_by_user_id`),
    INDEX `idx_automation_workflows_updated_by`(`updated_by_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `automation_nodes` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `workflow_id` CHAR(36) NOT NULL,
    `node_key` VARCHAR(80) NOT NULL,
    `node_type` ENUM('TRIGGER', 'ACTION', 'CONDITION', 'WAIT') NOT NULL,
    `sub_type` VARCHAR(60) NOT NULL,
    `label` VARCHAR(150) NOT NULL,
    `config` JSON NULL,
    `position_x` INTEGER NOT NULL DEFAULT 0,
    `position_y` INTEGER NOT NULL DEFAULT 0,
    `next_node_key` VARCHAR(80) NULL,
    `true_node_key` VARCHAR(80) NULL,
    `false_node_key` VARCHAR(80) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_automation_nodes_org_id`(`organization_id`),
    INDEX `idx_automation_nodes_workflow_id`(`workflow_id`),
    UNIQUE INDEX `uq_automation_nodes_workflow_key`(`workflow_id`, `node_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `automation_executions` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `workflow_id` CHAR(36) NOT NULL,
    `workflow_version` INTEGER NOT NULL,
    `contact_id` CHAR(36) NOT NULL,
    `trigger_event_key` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'RUNNING', 'WAITING', 'COMPLETED', 'FAILED', 'CANCELLED', 'PAUSED') NOT NULL DEFAULT 'PENDING',
    `current_node_key` VARCHAR(80) NULL,
    `step_count` INTEGER NOT NULL DEFAULT 0,
    `scheduled_for` DATETIME(3) NULL,
    `error_code` VARCHAR(80) NULL,
    `error_message` VARCHAR(500) NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_automation_executions_org_id`(`organization_id`),
    INDEX `idx_automation_executions_org_status_created`(`organization_id`, `status`, `created_at`),
    INDEX `idx_automation_executions_wf_status_created`(`workflow_id`, `status`, `created_at`),
    INDEX `idx_automation_executions_contact_id`(`contact_id`),
    INDEX `idx_automation_executions_scheduled_for`(`scheduled_for`),
    UNIQUE INDEX `uq_automation_exec_workflow_contact_trigger`(`workflow_id`, `contact_id`, `trigger_event_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `automation_execution_steps` (
    `id` CHAR(36) NOT NULL,
    `organization_id` CHAR(36) NOT NULL,
    `execution_id` CHAR(36) NOT NULL,
    `node_id` CHAR(36) NULL,
    `node_key` VARCHAR(80) NOT NULL,
    `node_type` ENUM('TRIGGER', 'ACTION', 'CONDITION', 'WAIT') NOT NULL,
    `sub_type` VARCHAR(60) NOT NULL,
    `status` ENUM('PENDING', 'RUNNING', 'COMPLETED', 'SKIPPED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `attempt_count` INTEGER NOT NULL DEFAULT 0,
    `input_summary` JSON NULL,
    `output_summary` JSON NULL,
    `error_message` VARCHAR(500) NULL,
    `idempotency_key` VARCHAR(191) NOT NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `uq_automation_steps_idempotency_key`(`idempotency_key`),
    INDEX `idx_automation_steps_org_id`(`organization_id`),
    INDEX `idx_automation_steps_exec_created`(`execution_id`, `created_at`),
    INDEX `idx_automation_steps_node_id`(`node_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `automation_workflows` ADD CONSTRAINT `automation_workflows_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_workflows` ADD CONSTRAINT `automation_workflows_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_workflows` ADD CONSTRAINT `automation_workflows_updated_by_user_id_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_nodes` ADD CONSTRAINT `automation_nodes_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_nodes` ADD CONSTRAINT `automation_nodes_workflow_id_fkey` FOREIGN KEY (`workflow_id`) REFERENCES `automation_workflows`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_executions` ADD CONSTRAINT `automation_executions_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_executions` ADD CONSTRAINT `automation_executions_workflow_id_fkey` FOREIGN KEY (`workflow_id`) REFERENCES `automation_workflows`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_executions` ADD CONSTRAINT `automation_executions_contact_id_fkey` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_execution_steps` ADD CONSTRAINT `automation_execution_steps_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_execution_steps` ADD CONSTRAINT `automation_execution_steps_execution_id_fkey` FOREIGN KEY (`execution_id`) REFERENCES `automation_executions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `automation_execution_steps` ADD CONSTRAINT `automation_execution_steps_node_id_fkey` FOREIGN KEY (`node_id`) REFERENCES `automation_nodes`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
