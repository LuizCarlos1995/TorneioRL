-- AlterTable
ALTER TABLE `comments` ADD COLUMN `hidden_at` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `notifications` ADD COLUMN `message` VARCHAR(300) NULL,
    MODIFY `actor_id` CHAR(26) NULL,
    MODIFY `type` ENUM('POST_LIKE', 'POST_COMMENT', 'COMMENT_REPLY', 'FOLLOW', 'MENTION', 'CONTENT_REMOVED', 'REPORT_RESOLVED') NOT NULL;

-- AlterTable
ALTER TABLE `posts` ADD COLUMN `hidden_at` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `suspended_until` DATETIME(3) NULL,
    ADD COLUMN `suspension_reason` VARCHAR(300) NULL;

-- CreateTable
CREATE TABLE `reports` (
    `id` CHAR(26) NOT NULL,
    `reporter_id` CHAR(26) NULL,
    `target_type` ENUM('POST', 'COMMENT', 'USER') NOT NULL,
    `target_id` CHAR(26) NOT NULL,
    `target_user_id` CHAR(26) NULL,
    `reason` ENUM('SPAM', 'HARASSMENT', 'HATE', 'SEXUAL', 'SCAM', 'CHEATING', 'OTHER') NOT NULL,
    `details` VARCHAR(500) NULL,
    `status` ENUM('OPEN', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    `action` ENUM('DISMISS', 'REMOVE') NULL,
    `note` VARCHAR(300) NULL,
    `resolved_by_id` CHAR(26) NULL,
    `resolved_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `reports_status_target_type_target_id_idx`(`status`, `target_type`, `target_id`),
    INDEX `reports_reporter_id_target_type_target_id_idx`(`reporter_id`, `target_type`, `target_id`),
    INDEX `reports_target_user_id_idx`(`target_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `blocks` (
    `blocker_id` CHAR(26) NOT NULL,
    `blocked_id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `blocks_blocked_id_idx`(`blocked_id`),
    PRIMARY KEY (`blocker_id`, `blocked_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `reports` ADD CONSTRAINT `reports_reporter_id_fkey` FOREIGN KEY (`reporter_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reports` ADD CONSTRAINT `reports_target_user_id_fkey` FOREIGN KEY (`target_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blocks` ADD CONSTRAINT `blocks_blocker_id_fkey` FOREIGN KEY (`blocker_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `blocks` ADD CONSTRAINT `blocks_blocked_id_fkey` FOREIGN KEY (`blocked_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
