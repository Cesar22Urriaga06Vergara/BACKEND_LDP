import { EntitySchema } from 'typeorm';

export const Actas = new EntitySchema<{
  id: number;
  numero: string;
  cliente_id: number;
  subcliente_id: number | null;
  contrato_id: number | null;
  segmento_codigo: string | null;
  recibido_en: Date;
  recibido_por: number;
  entregado_cliente_por: string | null;
  observaciones: string | null;
  tipo_servicio: string;
  empaque: boolean;
  transporte: boolean;
  estado: 'RECIBIDA' | 'EN_PLANTA' | 'EN_DESPACHO' | 'ENTREGADA';
  salida_prevista_planta: string | null;
  version: number;
}>({
  name: 'actas',
  columns: {
    id: {"type":"int","unsigned":true,"primary":true,"generated":"increment"},
    numero: {"type":"varchar","length":40},
    cliente_id: {"type":"int","unsigned":true},
    subcliente_id: {"type":"int","unsigned":true,"nullable":true},
    contrato_id: {"type":"int","unsigned":true,"nullable":true},
    segmento_codigo: {"type":"varchar","length":40,"nullable":true},
    recibido_en: {"type":"datetime","precision":3},
    recibido_por: {"type":"int","unsigned":true},
    entregado_cliente_por: {"type":"varchar","length":160,"nullable":true},
    observaciones: {"type":"text","nullable":true},
    tipo_servicio: {"type":"varchar","length":80},
    empaque: {"type":"boolean","default":0},
    transporte: {"type":"boolean","default":0},
    estado: {"type":"enum","enum":["RECIBIDA","EN_PLANTA","EN_DESPACHO","ENTREGADA"]},
    salida_prevista_planta: {"type":"date","nullable":true},
    version: {"type":"int","unsigned":true,"default":1},
  },
  indices: [
    {"name":"uq_actas_1","columns":["numero"],"unique":true},
  ],
  foreignKeys: [
    {"name":"fk_actas_1","target":"clientes","columnNames":["cliente_id"],"referencedColumnNames":["id"]},
    {"name":"fk_actas_2","target":"subclientes","columnNames":["cliente_id","subcliente_id"],"referencedColumnNames":["cliente_id","id"]},
    {"name":"fk_actas_3","target":"contratos","columnNames":["cliente_id","contrato_id"],"referencedColumnNames":["cliente_id","id"]},
    {"name":"fk_actas_4","target":"actores","columnNames":["recibido_por"],"referencedColumnNames":["id"]},
  ],
});
