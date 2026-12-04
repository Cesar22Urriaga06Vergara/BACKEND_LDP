import { EntitySchema } from 'typeorm';

export const Rutas = new EntitySchema<{
  id: number;
  nombre: string;
  tipo: 'RECOGIDA' | 'ENTREGA';
  fecha: string;
  hora_estimada: string | null;
  programada_por: number;
}>({
  name: 'rutas',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    nombre: {"type":"varchar","length":160},
    tipo: {"type":"enum","enum":["RECOGIDA","ENTREGA"],"default":"RECOGIDA"},
    fecha: {"type":"date"},
    hora_estimada: {"type":"varchar","length":5,"nullable":true},
    programada_por: {"type":"int","unsigned":true},
  },
  foreignKeys: [
    {"name":"fk_rutas_1","target":"actores","columnNames":["programada_por"],"referencedColumnNames":["id"]},
  ],
});
