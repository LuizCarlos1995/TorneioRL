-- CreateTable
CREATE TABLE `posts` (
    `id` CHAR(26) NOT NULL,
    `type` ENUM('USER', 'TOURNAMENT') NOT NULL DEFAULT 'USER',
    `author_id` CHAR(26) NULL,
    `body` VARCHAR(2000) NOT NULL DEFAULT '',
    `video_provider` ENUM('YOUTUBE', 'TWITCH_CLIP', 'TWITCH_VOD', 'STREAMABLE') NULL,
    `video_id` VARCHAR(100) NULL,
    `video_url` VARCHAR(255) NULL,
    `video_title` VARCHAR(200) NULL,
    `video_thumbnail` VARCHAR(500) NULL,
    `tournament_id` CHAR(26) NULL,
    `tournament_event` ENUM('CREATED', 'STARTED', 'FINISHED') NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `edited_at` DATETIME(3) NULL,
    `deleted_at` DATETIME(3) NULL,
    `deleted_by_id` CHAR(26) NULL,

    INDEX `posts_deleted_at_id_idx`(`deleted_at`, `id`),
    INDEX `posts_author_id_id_idx`(`author_id`, `id`),
    UNIQUE INDEX `posts_tournament_id_tournament_event_key`(`tournament_id`, `tournament_event`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `post_images` (
    `id` CHAR(26) NOT NULL,
    `uploader_id` CHAR(26) NOT NULL,
    `post_id` CHAR(26) NULL,
    `storage_key` VARCHAR(100) NOT NULL,
    `width` SMALLINT NOT NULL,
    `height` SMALLINT NOT NULL,
    `bytes` INTEGER NOT NULL,
    `position` TINYINT NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `post_images_storage_key_key`(`storage_key`),
    INDEX `post_images_post_id_idx`(`post_id`),
    INDEX `post_images_uploader_id_post_id_idx`(`uploader_id`, `post_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `posts` ADD CONSTRAINT `posts_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `posts` ADD CONSTRAINT `posts_tournament_id_fkey` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `post_images` ADD CONSTRAINT `post_images_uploader_id_fkey` FOREIGN KEY (`uploader_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `post_images` ADD CONSTRAINT `post_images_post_id_fkey` FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
