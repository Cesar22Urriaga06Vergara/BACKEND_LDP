import { EntitySchema } from 'typeorm';

export const Ordenes = new EntitySchema<{
  id: number;
  acta_id: number;
  numero: string | null;
  metodo: 'GAS' | 'VAPOR';
  creado_por: number;
  creado_en: Date;
  observaciones: string | null;
}>({
  name: 'ordenes',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    acta_id: {"type":"int","unsigned":true},
    numero: {"type":"varchar","length":40,"nullable":true},
    metodo: {"type":"enum","enum":["GAS","VAPOR"]},
    creado_por: {"type":"int","unsigned":true},
    creado_en: {"type":"datetime","precision":3},
    observaciones: {"type":"text","nullable":true},
  },
  indices: [
    {"name":"uq_ordenes_1","columns":["numero"],"unique":true},
    {"name":"uq_ordenes_2","columns":["acta_id"],"unique":true},
  ],
  foreignKeys: [
    {"name":"fk_ordenes_1","target":"actas","columnNames":["acta_id"],"referencedColumnNames":["id"]},
    {"name":"fk_ordenes_2","target":"actores","columnNames":["creado_por"],"referencedColumnNames":["id"]},
  ],
});
