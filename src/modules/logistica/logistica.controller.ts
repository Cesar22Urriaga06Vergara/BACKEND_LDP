import { Body, Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { count, id, integrity, notes, one, parse, quantity, rows, text } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { Actas } from './actas.entity';
import { ActaLineas } from './acta_lineas.entity';

const recepcion = z.strictObject({
  numero: text(40), cliente_id: id, subcliente_id: id.optional(), contrato_id: id.optional(),
  recibido_en: z.iso.datetime({ offset: true }), entregado_cliente_por: text(160).optional(),
  observaciones: notes, tipo_servicio: text(80), empaque: z.boolean(), transporte: z.boolean(),
  lineas: z.array(z.strictObject({
    producto: text(240), referencia: text(160).optional(), empaque: text(160).optional(),
    lote: text(100), unidad: text(24), declarada: quantity.optional(),
    recibida: quantity.refine(n => Number(n) > 0), cajas_recibidas: count,
    volumen: text(40).optional(), observaciones: notes,
  })).min(1).max(250),
});

@Controller('actas')
export class LogisticaController {
  constructor(private readonly db: DataSource) {}

  @Get()
  listar() {
    return rows(this.db.manager, `
      SELECT a.id, a.numero, c.nombre AS cliente, a.estado, a.version, o.numero AS orden,
             p.salida_prevista, p.entrega_prevista, r.nombre AS ruta,
             CASE
               WHEN p.entrega_prevista IS NULL THEN 'SIN_COMPROMISO'
               WHEN a.estado = 'ENTREGADA' THEN
                 CASE WHEN DATE(CONVERT_TZ((
                   SELECT MAX(m.ocurrido_en) FROM movimientos m
                   JOIN acta_lineas l ON l.id = m.linea_id
                   WHERE l.acta_id = a.id AND m.tipo = 'ENTREGA'
                 ), '+00:00', '-05:00')) <= p.entrega_prevista THEN 'A_TIEMPO' ELSE 'TARDE' END
               WHEN p.entrega_prevista < DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '-05:00')) THEN 'VENCIDA'
               ELSE 'PENDIENTE'
             END AS cumplimiento
      FROM actas a JOIN clientes c ON c.id = a.cliente_id LEFT JOIN ordenes o ON o.acta_id = a.id
      LEFT JOIN compromisos p ON p.acta_id = a.id LEFT JOIN rutas r ON r.id = p.ruta_id ORDER BY a.id DESC LIMIT 100`);
  }

  @Get(':id')
  async consultar(@Param('id', ParseIntPipe) id: number) {
    return this.db.transaction(async db => {
      const acta = await one<object>(db, `
        SELECT a.*, c.nombre AS cliente, c.nit, s.nombre AS subcliente, k.codigo AS contrato,
               u.nombre AS receptor, o.numero AS orden, o.id AS orden_id, o.metodo, o.observaciones AS observaciones_orden,
               p.salida_prevista, p.entrega_prevista, p.version AS version_compromiso, p.ruta_id
        FROM actas a JOIN clientes c ON c.id = a.cliente_id JOIN actores u ON u.id = a.recibido_por
        LEFT JOIN subclientes s ON s.id = a.subcliente_id LEFT JOIN contratos k ON k.id = a.contrato_id
        LEFT JOIN ordenes o ON o.acta_id = a.id LEFT JOIN compromisos p ON p.acta_id = a.id
        WHERE a.id = ?`, [id]);
      const lineas = await rows(db, `
        SELECT l.*, COALESCE(v.esterilizada, 0) AS esterilizada, COALESCE(v.alistada, 0) AS alistada,
               COALESCE(v.version, 0) AS version_avance
        FROM acta_lineas l LEFT JOIN avance_lineas v ON v.linea_id = l.id WHERE l.acta_id = ? ORDER BY l.id`, [id]);
      const movimientos = await rows(db, `
        SELECT m.*, u.nombre AS actor FROM movimientos m JOIN acta_lineas l ON l.id = m.linea_id
        JOIN actores u ON u.id = m.actor_id WHERE l.acta_id = ? ORDER BY m.id`, [id]);
      return { ...acta, lineas, movimientos };
    });
  }

  @Post()
  @Roles('FISICO')
  crear(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const { lineas, ...entrada } = parse(recepcion, body);
    return integrity(() => this.db.transaction(async db => {
      const result = await db.insert(Actas, {
        ...entrada, recibido_en: new Date(entrada.recibido_en), recibido_por: actor.id, estado: 'RECIBIDA',
      });
      const actaId = Number(result.identifiers[0].id);
      await db.insert(ActaLineas, lineas.map(linea => ({ ...linea, acta_id: actaId })));
      await audit(db, actor.id, 'REGISTRAR_RECEPCION', 'acta', actaId, { numero: entrada.numero, lineas: lineas.length });
      return { id: actaId, version: 1, estado: 'RECIBIDA' };
    }));
  }
}
