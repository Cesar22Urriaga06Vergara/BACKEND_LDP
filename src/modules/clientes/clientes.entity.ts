import { EntitySchema } from 'typeorm';

export const Clientes = new EntitySchema<{
  id: number;
  clave: string;
  nombre: string;
  nit: string | null;
}>({
  name: 'clientes',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    clave: {"type":"varchar","length":64},
    nombre: {"type":"varchar","length":200},
    nit: {"type":"varchar","length":32,"nullable":true},
  },
  indices: [
    {"name":"uq_clientes_1","columns":["clave"],"unique":true},
  ],
});
