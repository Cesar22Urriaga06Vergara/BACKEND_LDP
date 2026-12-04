import type { MigrationInterface, QueryRunner } from 'typeorm';

const ESQUEMA_RLG04 = {
  metadatos: { codigo: 'R-LG-04', titulo: 'ACTA DE SERVICIO', version: '03', fechaVigencia: '18/11/2024' },
  secciones: [
    {
      id: 'encabezado',
      titulo: 'Datos del Cliente y Servicio',
      tipo: 'formulario',
      columnasGrid: 12,
      campos: [
        { key: 'cliente', label: 'Cliente', tipo: 'text', requerido: true, soloLectura: false, colSpan: 6, opciones: null, valorPorDefecto: null, formula: null },
        { key: 'tipo_servicio', label: 'Tipo de servicio', tipo: 'select', requerido: true, soloLectura: false, colSpan: 3, opciones: ['EtO', 'Vapor'], valorPorDefecto: 'EtO', formula: null },
        { key: 'fecha_recepcion', label: 'Fecha recepción', tipo: 'date', requerido: true, soloLectura: false, colSpan: 3, opciones: null, valorPorDefecto: null, formula: null },
        { key: 'empaque', label: 'Aplica empaque', tipo: 'checkbox', requerido: false, soloLectura: false, colSpan: 3, opciones: null, valorPorDefecto: false, formula: null },
        { key: 'transporte', label: 'Aplica transporte', tipo: 'checkbox', requerido: false, soloLectura: false, colSpan: 3, opciones: null, valorPorDefecto: false, formula: null },
      ],
    },
    {
      id: 'materiales',
      titulo: 'Materiales y Lotes Recibidos',
      tipo: 'tabla_dinamica',
      columnasGrid: 12,
      columnasTabla: [
        { key: 'producto', label: 'Descripción del producto', tipo: 'text', requerido: true, ancho: '40%', formula: null },
        { key: 'lote', label: 'Lote', tipo: 'text', requerido: true, ancho: '20%', formula: null },
        { key: 'cantidad', label: 'Cantidad', tipo: 'number', requerido: true, ancho: '20%', formula: null },
        { key: 'cajas', label: 'Cajas', tipo: 'number', requerido: true, ancho: '20%', formula: null },
      ],
    },
    {
      id: 'firmas',
      titulo: 'Constancias y Firmas',
      tipo: 'bloque_firmas',
      columnasGrid: 12,
      campos: [
        { key: 'entregado_por', label: 'Entregado por (Cliente)', tipo: 'text', requerido: false, soloLectura: false, colSpan: 6, opciones: null, valorPorDefecto: null, formula: null },
        { key: 'recibido_por', label: 'Recibido por (Sterinova)', tipo: 'text', requerido: true, soloLectura: false, colSpan: 6, opciones: null, valorPorDefecto: null, formula: null },
      ],
    },
  ],
};

const ESQUEMA_RES02 = {
  metadatos: { codigo: 'R-ES-02', titulo: 'ORDEN DE ESTERILIZACIÓN', version: '03', fechaVigencia: '15/10/2024' },
  secciones: [
    {
      id: 'encabezado',
      titulo: 'Identificación de la Orden',
      tipo: 'formulario',
      columnasGrid: 12,
      campos: [
        { key: 'cliente', label: 'Institución / Cliente', tipo: 'text', requerido: true, soloLectura: false, colSpan: 6, opciones: null, valorPorDefecto: null, formula: null },
        { key: 'metodo', label: 'Método', tipo: 'select', requerido: true, soloLectura: false, colSpan: 3, opciones: ['GAS', 'VAPOR'], valorPorDefecto: 'GAS', formula: null },
        { key: 'acta_ref', label: 'Acta de Servicio', tipo: 'text', requerido: true, soloLectura: false, colSpan: 3, opciones: null, valorPorDefecto: null, formula: null },
      ],
    },
    {
      id: 'materiales',
      titulo: 'Detalle de Material a Esterilizar',
      tipo: 'tabla_dinamica',
      columnasGrid: 12,
      columnasTabla: [
        { key: 'producto', label: 'Material', tipo: 'text', requerido: true, ancho: '45%', formula: null },
        { key: 'lote', label: 'Lote', tipo: 'text', requerido: true, ancho: '25%', formula: null },
        { key: 'cantidad', label: 'Cantidad verificada', tipo: 'number', requerido: true, ancho: '30%', formula: null },
      ],
    },
  ],
};

const HTML_BASE = `<!doctype html><html><body><h2>{{metadatos.titulo}} ({{metadatos.codigo}} v{{metadatos.version}})</h2><p>Vigencia: {{metadatos.fechaVigencia}} · Consecutivo: {{consecutivo}}</p></body></html>`;

export class MotorFormatos1700000007000 implements MigrationInterface {
  name = 'MotorFormatos1700000007000';

  async up(db: QueryRunner) {
    await db.query(`
      CREATE TABLE IF NOT EXISTS formatos (
        id CHAR(36) PRIMARY KEY,
        codigo VARCHAR(40) NOT NULL,
        nombre VARCHAR(160) NOT NULL,
        modulo VARCHAR(60) NOT NULL,
        activo BOOLEAN NOT NULL DEFAULT 1,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        UNIQUE KEY uq_formatos_codigo (codigo)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS formato_versiones (
        id CHAR(36) PRIMARY KEY,
        formato_id CHAR(36) NOT NULL,
        numero_version VARCHAR(20) NOT NULL,
        fecha_vigencia DATE NOT NULL,
        estado ENUM('BORRADOR','VIGENTE','OBSOLETO') NOT NULL DEFAULT 'BORRADOR',
        esquema_json JSON NOT NULL,
        plantilla_html LONGTEXT NOT NULL,
        nota_cambio TEXT NULL,
        creado_por_id INT UNSIGNED NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        KEY ix_formato_versiones_formato (formato_id, estado),
        CONSTRAINT fk_formato_versiones_1 FOREIGN KEY (formato_id) REFERENCES formatos(id),
        CONSTRAINT fk_formato_versiones_2 FOREIGN KEY (creado_por_id) REFERENCES actores(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS registros_documentales (
        id CHAR(36) PRIMARY KEY,
        formato_version_id CHAR(36) NOT NULL,
        consecutivo VARCHAR(40) NOT NULL,
        entidad_referencia_tipo VARCHAR(60) NULL,
        entidad_referencia_id VARCHAR(64) NULL,
        datos_json JSON NOT NULL,
        estado ENUM('EN_PROCESO','FINALIZADO','ANULADO') NOT NULL DEFAULT 'EN_PROCESO',
        creado_por_id INT UNSIGNED NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        KEY ix_registros_doc_version (formato_version_id),
        CONSTRAINT fk_registros_doc_1 FOREIGN KEY (formato_version_id) REFERENCES formato_versiones(id),
        CONSTRAINT fk_registros_doc_2 FOREIGN KEY (creado_por_id) REFERENCES actores(id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const f1 = '00000000-0000-4000-8000-000000000001';
    const f2 = '00000000-0000-4000-8000-000000000002';
    const v1 = '00000000-0000-4000-8000-000000000101';
    const v2 = '00000000-0000-4000-8000-000000000102';

    await db.query(
      "INSERT IGNORE INTO formatos (id, codigo, nombre, modulo, activo) VALUES (?, 'R-LG-04', 'Acta de Servicio', 'DESPACHO', 1), (?, 'R-ES-02', 'Orden de Esterilización', 'LOGISTICA', 1)",
      [f1, f2],
    );
    await db.query(
      "INSERT IGNORE INTO formato_versiones (id, formato_id, numero_version, fecha_vigencia, estado, esquema_json, plantilla_html, nota_cambio) VALUES (?, ?, '03', '2024-11-18', 'VIGENTE', ?, ?, 'Versión inicial R-LG-04 v03'), (?, ?, '03', '2024-10-15', 'VIGENTE', ?, ?, 'Versión inicial R-ES-02 v03')",
      [v1, f1, JSON.stringify(ESQUEMA_RLG04), HTML_BASE, v2, f2, JSON.stringify(ESQUEMA_RES02), HTML_BASE],
    );
  }

  async down() {}
}
