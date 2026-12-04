import { EntitySchema } from 'typeorm';

export interface ClienteMaterial {
  id: number;
  cliente_id: number;
  subcliente_id: number | null;
  clave: string;
  descripcion: string;
  referencia: string | null;
  empaque: string | null;
}

export const ClienteMateriales = new EntitySchema<ClienteMaterial>({
  name: 'ClienteMateriales',
  tableName: 'cliente_materiales',
  columns: {
    id: { type: 'int', unsigned: true, primary: true, generated: 'increment' },
    cliente_id: { type: 'int', unsigned: true },
    subcliente_id: { type: 'int', unsigned: true, nullable: true },
    clave: { type: 'char', length: 64 },
    descripcion: { type: 'varchar', length: 240 },
    referencia: { type: 'varchar', length: 160, nullable: true },
    empaque: { type: 'varchar', length: 160, nullable: true },
  },
});
