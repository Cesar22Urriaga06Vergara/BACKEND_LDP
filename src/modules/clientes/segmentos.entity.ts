import { EntitySchema } from 'typeorm';

export const Segmentos = new EntitySchema<{
  id: number;
  codigo: string;
}>({
  name: 'segmentos',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    codigo: {"type":"varchar","length":40},
  },
  indices: [
    {"name":"uq_segmentos_1","columns":["codigo"],"unique":true},
  ],
});
