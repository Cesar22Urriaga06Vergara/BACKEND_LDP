import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Roles1700000002000 implements MigrationInterface {
  name = 'Roles1700000002000';

  async up(db: QueryRunner) {
    await db.query(
      "ALTER TABLE actores MODIFY COLUMN rol ENUM('SUPERADMIN', 'GERENTE', 'FISICO', 'RUTAS', 'PLANTA', 'COMERCIAL', 'CALIDAD') NOT NULL",
    );
  }

  async down() {}
}
