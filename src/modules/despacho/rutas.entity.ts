import { EntitySchema } from 'typeorm';

export const Rutas = new EntitySchema<{
  id: number;
  nombre: string;
  fecha: string;
  programada_por: number;
}>({
  name: 'rutas',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    nombre: {"type":"varchar","length":160},
    fecha: {"type":"date"},
    programada_por: {"type":"int","unsigned":true},
  },
  foreignKeys: [
    {"name":"fk_rutas_1","target":"actores","columnNames":["programada_por"],"referencedColumnNames":["id"]},
  ],
});
