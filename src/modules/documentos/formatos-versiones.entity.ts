import { EntitySchema } from 'typeorm';

export const FormatosVersiones = new EntitySchema<{
  id: number; codigo_formato: string; version: string; fecha_vigencia: string;
  activo: boolean; observaciones_cambio: string; actor_id: number;
}>({
  name: 'formatos_versiones',
  columns: {
    id: { type: 'int', unsigned: true, primary: true, generated: 'increment' },
    codigo_formato: { type: 'varchar', length: 7 },
    version: { type: 'varchar', length: 20 },
    fecha_vigencia: { type: 'date' },
    activo: { type: 'boolean', default: true },
    observaciones_cambio: { type: 'varchar', length: 1000 },
    actor_id: { type: 'int', unsigned: true },
  },
  indices: [{ name: 'uq_formato_version', columns: ['codigo_formato', 'version'], unique: true }],
  foreignKeys: [{ target: 'actores', columnNames: ['actor_id'], referencedColumnNames: ['id'] }],
});

export const SeriesDocumentales = new EntitySchema<{ codigo: string; ultimo: string | null }>({
  name: 'series_documentales',
  columns: {
    codigo: { type: 'varchar', length: 7, primary: true },
    ultimo: { type: 'bigint', unsigned: true, nullable: true },
  },
});
