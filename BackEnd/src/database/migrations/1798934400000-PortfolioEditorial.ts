import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Editorial fields on projects, all nullable, none replacing an existing one:
 *  - card_title, card_summary: the name and sentence shown on portfolio cards.
 *    `title` and `summary` keep their meaning (page title, search description).
 *  - curation_suggested: preliminary ratings proposed to the office, with reasons.
 *
 * `up` accepts a column auto-sync already created only if it is jsonb; another
 * type stops the migration. `down` refuses to run while any of the three holds
 * data, so a rollback never silently destroys editorial work.
 */
const COLUMNS = ['card_title', 'card_summary', 'curation_suggested'] as const;

export class PortfolioEditorial1798934400000 implements MigrationInterface {
    name = 'PortfolioEditorial1798934400000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        const existing: { column_name: string; data_type: string }[] = await queryRunner.query(
            `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'projects' AND column_name = ANY($1)`,
            [COLUMNS],
        );
        const wrong = existing.filter((c) => c.data_type !== 'jsonb');
        if (wrong.length)
            throw new Error(`projects.${wrong[0].column_name} already exists as ${wrong[0].data_type}; expected jsonb. Nothing was changed.`);
        for (const column of COLUMNS) await queryRunner.query(`ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "${column}" jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const [{ count }]: { count: string }[] = await queryRunner.query(
            `SELECT count(*)::text AS count FROM "projects" WHERE "card_title" IS NOT NULL OR "card_summary" IS NOT NULL OR "curation_suggested" IS NOT NULL`,
        );
        if (Number(count) > 0)
            throw new Error(`${count} projects carry card text or suggested ratings; clear them before rolling this migration back. Nothing was changed.`);
        for (const column of COLUMNS) await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "${column}"`);
    }

}
