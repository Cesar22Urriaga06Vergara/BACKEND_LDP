import type { MigrationInterface, QueryRunner } from 'typeorm';

const SEGMENTOS_COMERCIALES = [
  'ESTERILIZACION INDUSTRIAL',
  'ESTERILIZACION INSTITUCIONAL',
  'LAVANDERIA INDUSTRIAL',
  'MANTENIMIENTO',
  'VENTA DE INSUMOS',
];

export class LineasNegocio1700000004000 implements MigrationInterface {
  name = 'LineasNegocio1700000004000';

  async up(db: QueryRunner) {
    await db.query('ALTER TABLE actas ADD COLUMN IF NOT EXISTS segmento_codigo VARCHAR(40) NULL');
    for (const codigo of SEGMENTOS_COMERCIALES) {
      await db.query('INSERT IGNORE INTO segmentos (codigo) VALUES (?)', [codigo]);
    }
  }

  async down() {}
}
