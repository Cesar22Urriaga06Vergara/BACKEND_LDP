import { EntitySchema } from 'typeorm';

export const Movimientos = new EntitySchema<{
  id: number;
  linea_id: number;
  tipo: 'INGRESO_DESPACHO' | 'SALIDA_DESPACHO' | 'ENTREGA';
  cantidad: string;
  cajas: number;
  ocurrido_en: Date;
  actor_id: number;
  contraparte: string | null;
  observaciones: string | null;
}>({
  name: 'movimientos',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    linea_id: {"type":"int","unsigned":true},
    tipo: {"type":"enum","enum":["INGRESO_DESPACHO","SALIDA_DESPACHO","ENTREGA"]},
    cantidad: {"type":"decimal","precision":13,"scale":3,"unsigned":true},
    cajas: {"type":"int","unsigned":true,"default":0},
    ocurrido_en: {"type":"datetime","precision":3},
    actor_id: {"type":"int","unsigned":true},
    contraparte: {"type":"varchar","length":160,"nullable":true},
    observaciones: {"type":"text","nullable":true},
  },
  foreignKeys: [
    {"name":"fk_movimientos_1","target":"acta_lineas","columnNames":["linea_id"],"referencedColumnNames":["id"]},
    {"name":"fk_movimientos_2","target":"actores","columnNames":["actor_id"],"referencedColumnNames":["id"]},
  ],
  checks: [
    {"name":"ck_movimientos_1","expression":"cantidad>0"},
  ],
});
