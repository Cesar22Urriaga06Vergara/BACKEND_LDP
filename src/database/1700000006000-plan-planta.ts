import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PlanPlanta1700000006000 implements MigrationInterface {
  name = 'PlanPlanta1700000006000';

  async up(db: QueryRunner) {
    await db.query('ALTER TABLE actas ADD COLUMN IF NOT EXISTS salida_prevista_planta DATE NULL');
  }

  async down() {}
}
