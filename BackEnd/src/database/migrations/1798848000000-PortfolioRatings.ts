import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Office ratings on projects (visual quality, architectural significance,
 * strategic relevance), read by the weekly ordering assessment. One nullable
 * column; no existing value is rewritten.
 *
 * `up` accepts a column that auto-sync already created, but only if it is the
 * expected type; anything else stops the migration instead of being adopted.
 * `down` refuses to run while any project still carries ratings, so a rollback
 * can never silently destroy the office's input: clear them first, on purpose.
 */
export class PortfolioRatings1798848000000 implements MigrationInterface {
    name = 'PortfolioRatings1798848000000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const existing: { data_type: string }[] = await queryRunner.query(
            `SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'projects' AND column_name = 'curation_ratings'`,
        );
        if (existing.length && existing[0].data_type !== 'jsonb')
            throw new Error(`projects.curation_ratings already exists as ${existing[0].data_type}; expected jsonb. Nothing was changed.`);
        await queryRunner.query(`ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "curation_ratings" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const [{ count }]: { count: string }[] = await queryRunner.query(`SELECT count(*)::text AS count FROM "projects" WHERE "curation_ratings" IS NOT NULL`);
        if (Number(count) > 0)
            throw new Error(`${count} projects carry office ratings; clear them before rolling this migration back. Nothing was changed.`);
        await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "curation_ratings"`);
    }

}
