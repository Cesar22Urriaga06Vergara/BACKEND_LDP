import { EntitySchema } from 'typeorm';

export const Contratos = new EntitySchema<{
  id: number;
  cliente_id: number;
  codigo: string;
  descripcion: string;
}>({
  name: 'contratos',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    cliente_id: {"type":"int","unsigned":true},
    codigo: {"type":"varchar","length":80},
    descripcion: {"type":"varchar","length":200},
  },
  indices: [
    {"name":"uq_contratos_1","columns":["cliente_id","codigo"],"unique":true},
    {"name":"uq_contratos_2","columns":["cliente_id","id"],"unique":true},
  ],
  foreignKeys: [
    {"name":"fk_contratos_1","target":"clientes","columnNames":["cliente_id"],"referencedColumnNames":["id"]},
  ],
});
