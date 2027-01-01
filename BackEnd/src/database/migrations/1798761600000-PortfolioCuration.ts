import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Portfolio curation: a "pending curation" mark on projects and the table of
 * ordering assessments. Existing projects get the default (not pending) and
 * keep their display order; no existing value is rewritten. Safe to run on a
 * database where auto-sync already created these (IF NOT EXISTS). `down`
 * removes exactly what `up` adds.
 */

export class PortfolioCuration1798761600000 implements MigrationInterface {
    name = 'PortfolioCuration1798761600000';

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "curation_pending" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`CREATE TABLE IF NOT EXISTS "portfolio_order_reviews" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "trigger" character varying NOT NULL, "requested_by" character varying NOT NULL DEFAULT '', "state_hash" character varying NOT NULL, "proposal" jsonb NOT NULL, "status" character varying NOT NULL DEFAULT 'proposed', "decided_by" character varying NOT NULL DEFAULT '', "decided_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_8c9fcdfd3f34ba790e1de3ffb80" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_243c85daf1015f5933ec9391ee" ON "portfolio_order_reviews" ("status") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_243c85daf1015f5933ec9391ee"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "portfolio_order_reviews"`);
        await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN IF EXISTS "curation_pending"`);
    }

}
