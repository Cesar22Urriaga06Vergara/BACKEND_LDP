import { EntitySchema } from 'typeorm';

export const Subclientes = new EntitySchema<{
  id: number;
  cliente_id: number;
  clave: string;
  nombre: string;
}>({
  name: 'subclientes',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    cliente_id: {"type":"int","unsigned":true},
    clave: {"type":"varchar","length":64},
    nombre: {"type":"varchar","length":200},
  },
  indices: [
    {"name":"uq_subclientes_1","columns":["cliente_id","clave"],"unique":true},
    {"name":"uq_subclientes_2","columns":["cliente_id","id"],"unique":true},
  ],
  foreignKeys: [
    {"name":"fk_subclientes_1","target":"clientes","columnNames":["cliente_id"],"referencedColumnNames":["id"]},
  ],
});
