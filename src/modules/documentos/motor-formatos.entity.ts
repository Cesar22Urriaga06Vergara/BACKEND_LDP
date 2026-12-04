import { EntitySchema } from 'typeorm';

export interface CampoEsquema {
  key: string;
  label: string;
  tipo: 'text' | 'number' | 'currency' | 'date' | 'time' | 'select' | 'checkbox' | 'textarea';
  requerido: boolean;
  soloLectura: boolean;
  colSpan: number;
  opciones: string[] | null;
  valorPorDefecto: string | number | boolean | null;
  formula: string | null;
}

export interface ColumnaTablaEsquema {
  key: string;
  label: string;
  tipo: 'text' | 'number' | 'currency' | 'checkbox';
  requerido: boolean;
  ancho: string;
  formula: string | null;
}

export interface SeccionEsquema {
  id: string;
  titulo: string;
  tipo: 'formulario' | 'tabla_dinamica' | 'bloque_firmas' | 'resumen_totales';
  columnasGrid: number;
  campos?: CampoEsquema[];
  columnasTabla?: ColumnaTablaEsquema[];
}

export interface EsquemaFormato {
  metadatos: {
    codigo: string;
    titulo: string;
    version: string;
    fechaVigencia: string;
  };
  secciones: SeccionEsquema[];
}

export const FormatoEntity = new EntitySchema<{
  id: string;
  codigo: string;
  nombre: string;
  modulo: string;
  activo: boolean;
  created_at: Date;
  updated_at: Date;
}>({
  name: 'formatos',
  columns: {
    id: { type: 'char', length: 36, primary: true },
    codigo: { type: 'varchar', length: 40 },
    nombre: { type: 'varchar', length: 160 },
    modulo: { type: 'varchar', length: 60 },
    activo: { type: 'boolean', default: 1 },
    created_at: { type: 'datetime', precision: 3 },
    updated_at: { type: 'datetime', precision: 3 },
  },
  indices: [{ name: 'uq_formatos_codigo', columns: ['codigo'], unique: true }],
});

export const FormatoVersionEntity = new EntitySchema<{
  id: string;
  formato_id: string;
  numero_version: string;
  fecha_vigencia: string;
  estado: 'BORRADOR' | 'VIGENTE' | 'OBSOLETO';
  esquema_json: object;
  plantilla_html: string;
  nota_cambio: string | null;
  creado_por_id: number | null;
  created_at: Date;
  updated_at: Date;
}>({
  name: 'formato_versiones',
  columns: {
    id: { type: 'char', length: 36, primary: true },
    formato_id: { type: 'char', length: 36 },
    numero_version: { type: 'varchar', length: 20 },
    fecha_vigencia: { type: 'date' },
    estado: { type: 'enum', enum: ['BORRADOR', 'VIGENTE', 'OBSOLETO'], default: 'BORRADOR' },
    esquema_json: { type: 'json' },
    plantilla_html: { type: 'longtext' },
    nota_cambio: { type: 'text', nullable: true },
    creado_por_id: { type: 'int', unsigned: true, nullable: true },
    created_at: { type: 'datetime', precision: 3 },
    updated_at: { type: 'datetime', precision: 3 },
  },
});

export const RegistroDocumentoEntity = new EntitySchema<{
  id: string;
  formato_version_id: string;
  consecutivo: string;
  entidad_referencia_tipo: string | null;
  entidad_referencia_id: string | null;
  datos_json: object;
  estado: 'EN_PROCESO' | 'FINALIZADO' | 'ANULADO';
  creado_por_id: number | null;
  created_at: Date;
  updated_at: Date;
}>({
  name: 'registros_documentales',
  columns: {
    id: { type: 'char', length: 36, primary: true },
    formato_version_id: { type: 'char', length: 36 },
    consecutivo: { type: 'varchar', length: 40 },
    entidad_referencia_tipo: { type: 'varchar', length: 60, nullable: true },
    entidad_referencia_id: { type: 'varchar', length: 64, nullable: true },
    datos_json: { type: 'json' },
    estado: { type: 'enum', enum: ['EN_PROCESO', 'FINALIZADO', 'ANULADO'], default: 'EN_PROCESO' },
    creado_por_id: { type: 'int', unsigned: true, nullable: true },
    created_at: { type: 'datetime', precision: 3 },
    updated_at: { type: 'datetime', precision: 3 },
  },
});
