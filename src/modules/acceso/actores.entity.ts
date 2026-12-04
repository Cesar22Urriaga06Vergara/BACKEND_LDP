import { EntitySchema } from 'typeorm';

export const Actores = new EntitySchema<{
  id: number;
  nombre: string;
  rol: 'SUPERADMIN' | 'GERENTE' | 'FISICO' | 'RUTAS' | 'PLANTA' | 'COMERCIAL' | 'CALIDAD';
  correo?: string | null;
  password_hash?: string | null;
  token_hash: string;
  activo: boolean;
}>({
  name: 'actores',
  columns: {
    id: { type: 'int', unsigned: true, primary: true, generated: 'increment' },
    nombre: { type: 'varchar', length: 160 },
    rol: { type: 'enum', enum: ['SUPERADMIN', 'GERENTE', 'FISICO', 'RUTAS', 'PLANTA', 'COMERCIAL', 'CALIDAD'] },
    correo: { type: 'varchar', length: 160, nullable: true },
    password_hash: { type: 'varchar', length: 255, nullable: true },
    token_hash: { type: 'varchar', length: 64 },
    activo: { type: 'boolean', default: 1 },
  },
  indices: [
    { name: 'uq_actores_1', columns: ['token_hash'], unique: true },
    { name: 'uq_actores_correo', columns: ['correo'], unique: true },
  ],
});
