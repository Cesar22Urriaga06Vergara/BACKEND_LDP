import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Usuarios1700000003000 implements MigrationInterface {
  name = 'Usuarios1700000003000';

  async up(db: QueryRunner) {
    await db.query('ALTER TABLE actores ADD COLUMN IF NOT EXISTS correo VARCHAR(160) NULL');
    await db.query('ALTER TABLE actores ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255) NULL');
    const indices = (await db.query("SHOW INDEX FROM actores WHERE Key_name = 'uq_actores_correo'")) as unknown[];
    if (!indices.length) {
      await db.query('CREATE UNIQUE INDEX uq_actores_correo ON actores (correo)');
    }
  }

  async down() {}
}
