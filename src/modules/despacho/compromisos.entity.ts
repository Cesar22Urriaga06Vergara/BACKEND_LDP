import { EntitySchema } from 'typeorm';

export const Compromisos = new EntitySchema<{
  id: number;
  acta_id: number;
  ruta_id: number | null;
  salida_prevista: string;
  entrega_prevista: string;
  version: number;
}>({
  name: 'compromisos',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    acta_id: {"type":"int","unsigned":true},
    ruta_id: {"type":"int","unsigned":true,"nullable":true},
    salida_prevista: {"type":"date"},
    entrega_prevista: {"type":"date"},
    version: {"type":"int","unsigned":true,"default":1},
  },
  indices: [
    {"name":"uq_compromisos_1","columns":["acta_id"],"unique":true},
    {"name":"ix_compromisos_2","columns":["entrega_prevista"],"unique":false},
  ],
  foreignKeys: [
    {"name":"fk_compromisos_1","target":"actas","columnNames":["acta_id"],"referencedColumnNames":["id"]},
    {"name":"fk_compromisos_2","target":"rutas","columnNames":["ruta_id"],"referencedColumnNames":["id"]},
  ],
  checks: [
    {"name":"ck_compromisos_1","expression":"salida_prevista<=entrega_prevista"},
  ],
});
