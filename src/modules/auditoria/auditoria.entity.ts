import { EntitySchema } from 'typeorm';

export const Auditoria = new EntitySchema<{
  id: number;
  actor_id: number;
  accion: string;
  agregado: string;
  agregado_id: number;
  ocurrido_en: Date;
  correlacion: string;
  datos: object;
}>({
  name: 'auditoria',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    actor_id: {"type":"int","unsigned":true},
    accion: {"type":"varchar","length":80},
    agregado: {"type":"varchar","length":60},
    agregado_id: {"type":"int","unsigned":true},
    ocurrido_en: {"type":"datetime","precision":3},
    correlacion: {"type":"varchar","length":36},
    datos: {"type":"json"},
  },
  indices: [
    {"name":"ix_auditoria_1","columns":["agregado","agregado_id"],"unique":false},
    {"name":"uq_auditoria_2","columns":["correlacion"],"unique":true},
  ],
  foreignKeys: [
    {"name":"fk_auditoria_1","target":"actores","columnNames":["actor_id"],"referencedColumnNames":["id"]},
  ],
});
