import type { MigrationInterface, QueryRunner } from 'typeorm';
import actores from './sql/actores';
import clientes from './sql/clientes';
import subclientes from './sql/subclientes';
import contratos from './sql/contratos';
import segmentos from './sql/segmentos';
import clientes_segmentos from './sql/clientes_segmentos';
import actas from './sql/actas';
import acta_lineas from './sql/acta_lineas';
import ordenes from './sql/ordenes';
import rutas from './sql/rutas';
import compromisos from './sql/compromisos';
import avance_lineas from './sql/avance_lineas';
import movimientos from './sql/movimientos';
import documentos from './sql/documentos';
import auditoria from './sql/auditoria';

const schema = { actores, clientes, subclientes, contratos, segmentos, clientes_segmentos, actas, acta_lineas, ordenes, rutas, compromisos, avance_lineas, movimientos, documentos, auditoria };

export class Inicio1700000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    for (const statement of Object.values(schema)) await runner.query(statement);
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const table of Object.keys(schema).reverse()) {
      await runner.query('DROP TABLE IF EXISTS ' + table);
    }
  }
}
