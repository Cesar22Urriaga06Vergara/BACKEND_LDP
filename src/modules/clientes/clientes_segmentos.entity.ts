import { EntitySchema } from 'typeorm';

export const ClientesSegmentos = new EntitySchema<{
  id: number;
  cliente_id: number;
  segmento_id: number;
}>({
  name: 'clientes_segmentos',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    cliente_id: {"type":"int","unsigned":true},
    segmento_id: {"type":"int","unsigned":true},
  },
  indices: [
    {"name":"uq_clientes_segmentos_1","columns":["cliente_id","segmento_id"],"unique":true},
  ],
  foreignKeys: [
    {"name":"fk_clientes_segmentos_1","target":"clientes","columnNames":["cliente_id"],"referencedColumnNames":["id"]},
    {"name":"fk_clientes_segmentos_2","target":"segmentos","columnNames":["segmento_id"],"referencedColumnNames":["id"]},
  ],
});
