import { NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { one, rows } from '../../http';
import { proyectar } from './formato';
import type { Cabecera, Entrega, Formato, LineaDocumento } from './formato';

export async function proyeccion(db: EntityManager, id: number, codigo: Formato) {
  const cabecera = await one<Cabecera>(db, `
    SELECT a.numero AS acta, c.nombre AS cliente, c.nit, s.nombre AS subcliente, k.codigo AS contrato,
           o.numero AS orden, o.metodo, a.tipo_servicio, a.empaque, a.transporte, a.recibido_en,
           u.nombre AS receptor, a.entregado_cliente_por, a.observaciones, o.observaciones AS observaciones_orden
    FROM actas a JOIN clientes c ON c.id = a.cliente_id JOIN actores u ON u.id = a.recibido_por
    LEFT JOIN subclientes s ON s.id = a.subcliente_id LEFT JOIN contratos k ON k.id = a.contrato_id
    LEFT JOIN ordenes o ON o.acta_id = a.id WHERE a.id = ?`, [id]);
  if (codigo === 'R-ES-02' && !cabecera.metodo) throw new NotFoundException('El acta aún no tiene orden.');
  const lineas = await rows<LineaDocumento>(db, `
    SELECT l.producto, l.lote, l.unidad, l.declarada, l.recibida, l.cajas_recibidas, l.volumen,
      COALESCE(m.cantidad, 0) AS entregada, COALESCE(m.cajas, 0) AS cajas_entregadas
    FROM acta_lineas l
    LEFT JOIN (SELECT linea_id, SUM(cantidad) AS cantidad, SUM(cajas) AS cajas FROM movimientos
               WHERE tipo = 'ENTREGA' GROUP BY linea_id) m ON m.linea_id = l.id
    WHERE l.acta_id = ? ORDER BY l.id`, [id]);
  const entregas = await rows<Entrega>(db, `
    SELECT m.ocurrido_en, u.nombre AS actor, m.contraparte, m.observaciones
    FROM movimientos m JOIN acta_lineas l ON l.id = m.linea_id JOIN actores u ON u.id = m.actor_id
    WHERE l.acta_id = ? AND m.tipo = 'ENTREGA' ORDER BY m.id`, [id]);
  return proyectar(codigo, cabecera, lineas, entregas);
}
