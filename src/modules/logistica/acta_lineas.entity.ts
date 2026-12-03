import { EntitySchema } from 'typeorm';

export const ActaLineas = new EntitySchema<{
  id: number;
  acta_id: number;
  producto: string;
  referencia: string | null;
  empaque: string | null;
  lote: string;
  unidad: string;
  declarada: string | null;
  recibida: string;
  cajas_recibidas: number;
  volumen: string | null;
  observaciones: string | null;
}>({
  name: 'acta_lineas',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    acta_id: {"type":"int","unsigned":true},
    producto: {"type":"varchar","length":240},
    referencia: {"type":"varchar","length":160,"nullable":true},
    empaque: {"type":"varchar","length":160,"nullable":true},
    lote: {"type":"varchar","length":100},
    unidad: {"type":"varchar","length":24},
    declarada: {"type":"decimal","precision":13,"scale":3,"unsigned":true,"nullable":true},
    recibida: {"type":"decimal","precision":13,"scale":3,"unsigned":true},
    cajas_recibidas: {"type":"int","unsigned":true,"default":0},
    volumen: {"type":"varchar","length":40,"nullable":true},
    observaciones: {"type":"text","nullable":true},
  },
  foreignKeys: [
    {"name":"fk_acta_lineas_1","target":"actas","columnNames":["acta_id"],"referencedColumnNames":["id"]},
  ],
  checks: [
    {"name":"ck_acta_lineas_1","expression":"recibida>0"},
  ],
});
