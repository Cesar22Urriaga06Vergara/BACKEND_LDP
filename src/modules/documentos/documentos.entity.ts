import { EntitySchema } from 'typeorm';

export const Documentos = new EntitySchema<{
  id: number;
  acta_id: number;
  tipo: 'R-LG-04' | 'R-ES-02';
  revision: number;
  snapshot: object;
  emitido_en: Date;
  actor_id: number;
}>({
  name: 'documentos',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    acta_id: {"type":"int","unsigned":true},
    tipo: {"type":"enum","enum":["R-LG-04","R-ES-02"]},
    revision: {"type":"int","unsigned":true},
    snapshot: {"type":"json"},
    emitido_en: {"type":"datetime","precision":3},
    actor_id: {"type":"int","unsigned":true},
  },
  indices: [
    {"name":"uq_documentos_1","columns":["acta_id","tipo","revision"],"unique":true},
  ],
  foreignKeys: [
    {"name":"fk_documentos_1","target":"actas","columnNames":["acta_id"],"referencedColumnNames":["id"]},
    {"name":"fk_documentos_2","target":"actores","columnNames":["actor_id"],"referencedColumnNames":["id"]},
  ],
});
