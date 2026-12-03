import { EntitySchema } from 'typeorm';

export const Actores = new EntitySchema<{
  id: number;
  nombre: string;
  rol: 'FISICO' | 'RUTAS' | 'PLANTA' | 'CALIDAD';
  token_hash: string;
  activo: boolean;
}>({
  name: 'actores',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    nombre: {"type":"varchar","length":160},
    rol: {"type":"enum","enum":["FISICO","RUTAS","PLANTA","CALIDAD"]},
    token_hash: {"type":"varchar","length":64},
    activo: {"type":"boolean","default":1},
  },
  indices: [
    {"name":"uq_actores_1","columns":["token_hash"],"unique":true},
  ],
});
