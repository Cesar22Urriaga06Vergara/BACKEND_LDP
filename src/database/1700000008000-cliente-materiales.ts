import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ClienteMateriales1700000008000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      CREATE TABLE IF NOT EXISTS cliente_materiales (
        id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        cliente_id INT UNSIGNED NOT NULL,
        subcliente_id INT UNSIGNED NULL,
        clave CHAR(64) NOT NULL,
        descripcion VARCHAR(240) NOT NULL,
        referencia VARCHAR(160) NULL,
        empaque VARCHAR(160) NULL,
        creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_cliente_materiales_clave (cliente_id, clave),
        KEY idx_cliente_materiales_cliente (cliente_id),
        KEY idx_cliente_materiales_subcliente (subcliente_id),
        CONSTRAINT fk_cliente_materiales_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON DELETE CASCADE,
        CONSTRAINT fk_cliente_materiales_subcliente FOREIGN KEY (subcliente_id) REFERENCES subclientes(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  }

  async down(q: QueryRunner) {
    await q.query('DROP TABLE IF EXISTS cliente_materiales');
  }
}
