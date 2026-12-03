import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Emision1700000001000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query("ALTER TABLE actores MODIFY rol ENUM('FISICO','RUTAS','PLANTA','CALIDAD') NOT NULL");
    await db.query("ALTER TABLE ordenes MODIFY numero VARCHAR(40) NULL");
    await db.query(`CREATE TABLE IF NOT EXISTS formatos_versiones (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      codigo_formato VARCHAR(7) NOT NULL, version VARCHAR(20) NOT NULL,
      fecha_vigencia DATE NOT NULL, activo BOOLEAN NOT NULL DEFAULT TRUE,
      observaciones_cambio VARCHAR(1000) NOT NULL, actor_id INT UNSIGNED NOT NULL,
      UNIQUE KEY uq_formato_version (codigo_formato, version),
      FOREIGN KEY (actor_id) REFERENCES actores(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS series_documentales (
      codigo VARCHAR(7) PRIMARY KEY, ultimo BIGINT UNSIGNED NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query("INSERT IGNORE INTO series_documentales (codigo) VALUES ('R-LG-04'), ('R-ES-02')");
    await db.query(`UPDATE series_documentales SET ultimo = (
      SELECT MAX(CAST(numero AS UNSIGNED)) FROM ordenes WHERE numero REGEXP '^[0-9]{1,12}$'
    ) WHERE codigo = 'R-ES-02' AND ultimo IS NULL`);
  }

  async down(): Promise<void> {
    throw new Error('Emisión conserva histórico. Para revertir utiliza una migración correctiva.');
  }
}
