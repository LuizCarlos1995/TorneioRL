-- CreateTable
CREATE TABLE `seasons` (
    `id` CHAR(26) NOT NULL,
    `name` VARCHAR(60) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT false,
    `starts_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ends_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `seasons_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tournaments` (
    `id` CHAR(26) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(1000) NULL,
    `team_size` TINYINT NOT NULL,
    `best_of` TINYINT NOT NULL,
    `max_teams` SMALLINT NOT NULL,
    `check_in_required` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('REGISTRATION', 'CHECK_IN', 'IN_PROGRESS', 'FINISHED', 'CANCELED') NOT NULL DEFAULT 'REGISTRATION',
    `starts_at` DATETIME(3) NULL,
    `started_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `bracket_size` SMALLINT NULL,
    `champion_team_id` CHAR(26) NULL,
    `organizer_id` CHAR(26) NULL,
    `season_id` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `tournaments_status_created_at_idx`(`status`, `created_at`),
    INDEX `tournaments_organizer_id_idx`(`organizer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `teams` (
    `id` CHAR(26) NOT NULL,
    `tournament_id` CHAR(26) NOT NULL,
    `name` VARCHAR(32) NOT NULL,
    `seed` SMALLINT NULL,
    `checked_in_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `teams_tournament_id_name_key`(`tournament_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `team_members` (
    `team_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `tournament_id` CHAR(26) NOT NULL,
    `is_captain` BOOLEAN NOT NULL DEFAULT false,
    `joined_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `team_members_user_id_idx`(`user_id`),
    UNIQUE INDEX `team_members_tournament_id_user_id_key`(`tournament_id`, `user_id`),
    PRIMARY KEY (`team_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matches` (
    `id` CHAR(26) NOT NULL,
    `tournament_id` CHAR(26) NOT NULL,
    `round` TINYINT NOT NULL,
    `position` SMALLINT NOT NULL,
    `team1_id` CHAR(26) NULL,
    `team2_id` CHAR(26) NULL,
    `score1` TINYINT NULL,
    `score2` TINYINT NULL,
    `winner_team_id` CHAR(26) NULL,
    `status` ENUM('PENDING', 'READY', 'REPORTED', 'DISPUTED', 'COMPLETED', 'BYE') NOT NULL DEFAULT 'PENDING',
    `reported_by_team_id` CHAR(26) NULL,
    `reported_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `matches_team1_id_idx`(`team1_id`),
    INDEX `matches_team2_id_idx`(`team2_id`),
    UNIQUE INDEX `matches_tournament_id_round_position_key`(`tournament_id`, `round`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ranking_awards` (
    `id` CHAR(26) NOT NULL,
    `season_id` CHAR(26) NOT NULL,
    `tournament_id` CHAR(26) NULL,
    `user_id` CHAR(26) NULL,
    `legacy_key` VARCHAR(255) NULL,
    `display_name` VARCHAR(100) NOT NULL,
    `points` DECIMAL(8, 1) NOT NULL,
    `tournaments` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ranking_awards_season_id_idx`(`season_id`),
    INDEX `ranking_awards_tournament_id_idx`(`tournament_id`),
    INDEX `ranking_awards_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `tournaments` ADD CONSTRAINT `tournaments_organizer_id_fkey` FOREIGN KEY (`organizer_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tournaments` ADD CONSTRAINT `tournaments_season_id_fkey` FOREIGN KEY (`season_id`) REFERENCES `seasons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `teams` ADD CONSTRAINT `teams_tournament_id_fkey` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `team_members` ADD CONSTRAINT `team_members_team_id_fkey` FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `team_members` ADD CONSTRAINT `team_members_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matches` ADD CONSTRAINT `matches_tournament_id_fkey` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matches` ADD CONSTRAINT `matches_team1_id_fkey` FOREIGN KEY (`team1_id`) REFERENCES `teams`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matches` ADD CONSTRAINT `matches_team2_id_fkey` FOREIGN KEY (`team2_id`) REFERENCES `teams`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ranking_awards` ADD CONSTRAINT `ranking_awards_season_id_fkey` FOREIGN KEY (`season_id`) REFERENCES `seasons`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ranking_awards` ADD CONSTRAINT `ranking_awards_tournament_id_fkey` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ranking_awards` ADD CONSTRAINT `ranking_awards_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
