import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RutasHorario1700000005000 implements MigrationInterface {
  name = 'RutasHorario1700000005000';

  async up(db: QueryRunner) {
    await db.query("ALTER TABLE rutas ADD COLUMN IF NOT EXISTS tipo ENUM('RECOGIDA','ENTREGA') NOT NULL DEFAULT 'RECOGIDA'");
    await db.query('ALTER TABLE rutas ADD COLUMN IF NOT EXISTS hora_estimada VARCHAR(5) NULL');
  }

  async down() {}
}
