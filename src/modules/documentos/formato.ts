export const formatos = {
  'R-LG-04': { titulo: 'Acta de Servicio', revision: '03', vigente: '18/11/2024' },
  'R-ES-02': { titulo: 'Orden de Servicio de Esterilización', revision: '03', vigente: '15/10/2024' },
} as const;

export type Formato = keyof typeof formatos;
export interface Cabecera {
  acta: string; cliente: string; nit: string | null; subcliente: string | null; contrato: string | null;
  orden: string | null; metodo: string | null; tipo_servicio: string; empaque: number; transporte: number;
  recibido_en: Date; receptor: string; entregado_cliente_por: string | null;
  observaciones: string | null; observaciones_orden: string | null;
}
export interface LineaDocumento {
  producto: string; lote: string; unidad: string; declarada: string | null; recibida: string;
  cajas_recibidas: number; entregada: string; cajas_entregadas: string; volumen: string | null;
}
export interface Entrega { ocurrido_en: Date; actor: string; contraparte: string; observaciones: string | null }
export interface Tabla { columnas: string[]; filas: (string | number)[][]; encabezado?: string }

const fecha = (dato?: Date) => dato ? new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bogota',
}).format(dato) : '';
const suma = (ns: string[]) => ns.reduce((a, b) => a + Math.round(Number(b) * 1000), 0) / 1000;

export function proyectar(codigo: Formato, h: Cabecera, datos: LineaDocumento[], entregas: Entrega[]): Tabla[] {
  const esActa = codigo === 'R-LG-04';
  const ultima = entregas.at(-1);
  const tabla: Tabla = esActa ? {
    encabezado: 'DETALLE DEL PRODUCTO · CANTIDAD', columnas: ['Descripción del producto', 'Lote', 'Recibida', 'Cajas\nrecibidas', 'Entregada', 'Cajas\nentregadas', 'V°B°', 'Valor unitario', 'Valor total'],
    filas: datos.map(l => [l.producto + ' (' + l.unidad + ')', l.lote, Number(l.recibida), l.cajas_recibidas, Number(l.entregada), Number(l.cajas_entregadas), '', '', '']),
  } : {
    encabezado: 'DETALLE DEL MATERIAL · VERIFICACIÓN', columnas: ['Descripción del material / lote', 'Cantidad', 'Verificada recepción', 'Verificada entrega', 'Valor unitario', 'Valor total'],
    filas: datos.map(l => [l.producto + ' / ' + l.lote + ' (' + l.unidad + ')', l.declarada === null ? '' : Number(l.declarada), Number(l.recibida), Number(l.entregada), '', '']),
  };
  if (esActa) {
    tabla.filas.push(['Total cajas', '', '', datos.reduce((n, l) => n + l.cajas_recibidas, 0), '', datos.reduce((n, l) => n + Number(l.cajas_entregadas), 0), '', '', '']);
  } else {
    for (const unidad of new Set(datos.map(l => l.unidad))) {
      const grupo = datos.filter(l => l.unidad === unidad);
      tabla.filas.push(['Total ' + unidad, grupo.every(l => l.declarada !== null) ? suma(grupo.map(l => l.declarada ?? '0')) : '', suma(grupo.map(l => l.recibida)), suma(grupo.map(l => l.entregada)), '', '']);
    }
  }
  return [
    { columnas: ['Identificación y servicio', 'Registro'], filas: [
      ['Consecutivo', (esActa ? h.acta : h.orden) ?? ''], ['Acta / orden', [h.acta, h.orden].filter(Boolean).join(' / ')],
      ['Cliente / NIT', [h.cliente, h.nit].filter(Boolean).join(' / ')],
      ['Subcliente / contrato', [h.subcliente, h.contrato].filter(Boolean).join(' / ')],
      [esActa ? 'Tipo de servicio' : 'Esterilización con', esActa ? h.tipo_servicio : (h.metodo ?? '')],
      ['Esterilización / empaque / transporte', ['Aplica', h.empaque ? 'Aplica' : 'No aplica', h.transporte ? 'Aplica' : 'No aplica'].join(' / ')],
      ...(!esActa ? [['Dirección / teléfono / correo (cliente nuevo)', ''], ['Volumen', [...new Set(datos.flatMap(l => l.volumen ? [l.volumen] : []))].join(', ')]] : []),
      ['Recepción (fecha y hora)', fecha(h.recibido_en)], ['Recibido por Sterinova', h.receptor],
    ] },
    tabla,
    { columnas: ['Recepción y entrega', 'Registro'], filas: [
      ['Observaciones de recepción', h.observaciones ?? ''],
      ...(!esActa ? [['Observaciones de la orden', h.observaciones_orden ?? '']] : []),
      ['Observaciones de entrega / cliente', entregas.flatMap(e => e.observaciones ? [e.observaciones] : []).join('\n')],
      ['Datos de transporte (recibido / entregado por)', ''],
      ['Última entrega (fecha y hora)', fecha(ultima?.ocurrido_en)],
      ['Certificado de esterilización / factura', ''],
      ['Subtotal', ''], ['Valor transporte', ''], ['IVA', ''], ['Total', ''],
      
    ] },
    { encabezado: 'CONSTANCIA DE RECEPCIÓN Y ENTREGA', columnas: ['Entregado por cliente', 'Recibido por Sterinova', 'Entregado por Sterinova', 'Recibido por cliente'],
      filas: [[h.entregado_cliente_por ?? '', h.receptor, ultima?.actor ?? '', ultima?.contraparte ?? '']] },
  ];
}
