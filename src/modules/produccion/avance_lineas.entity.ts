import { EntitySchema } from 'typeorm';

export const AvanceLineas = new EntitySchema<{
  id: number;
  linea_id: number;
  esterilizada: string;
  alistada: string;
  version: number;
}>({
  name: 'avance_lineas',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    linea_id: {"type":"int","unsigned":true},
    esterilizada: {"type":"decimal","precision":13,"scale":3,"unsigned":true,"default":0},
    alistada: {"type":"decimal","precision":13,"scale":3,"unsigned":true,"default":0},
    version: {"type":"int","unsigned":true,"default":1},
  },
  indices: [
    {"name":"uq_avance_lineas_1","columns":["linea_id"],"unique":true},
  ],
  foreignKeys: [
    {"name":"fk_avance_lineas_1","target":"acta_lineas","columnNames":["linea_id"],"referencedColumnNames":["id"]},
  ],
  checks: [
    {"name":"ck_avance_lineas_1","expression":"alistada<=esterilizada"},
  ],
});
