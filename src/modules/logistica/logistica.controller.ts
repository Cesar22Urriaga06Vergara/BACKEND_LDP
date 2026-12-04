import { Body, ConflictException, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { count, id, integrity, notes, one, pagination, parse, quantity, requireVersion, rows, text } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { Actas } from './actas.entity';
import { ActaLineas } from './acta_lineas.entity';
import { exigirEstado, LINEAS_NEGOCIO, lockActa, requiereOrden } from './expediente';
import { Ordenes } from '../ordenes/ordenes.entity';

const recepcion = z.strictObject({
  numero: text(40).optional(), cliente_id: id, subcliente_id: id.optional(),
  segmento_codigo: z.enum(LINEAS_NEGOCIO).optional(),
  recibido_en: z.iso.datetime({ offset: true }), entregado_cliente_por: text(160).optional(),
  observaciones: notes, tipo_servicio: text(80), empaque: z.boolean(), transporte: z.boolean(),
  orden: z.strictObject({
    numero: text(40),
    metodo: z.enum(['GAS', 'VAPOR']),
    observaciones: notes,
  }).optional(),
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
  listar(@Query() query: Record<string, unknown>) {
    const { limit, offset } = pagination(query, 50);
    return rows(this.db.manager, `
      SELECT a.id, a.numero, c.nombre AS cliente, a.estado, a.version, a.segmento_codigo, o.numero AS orden,
             p.salida_prevista, p.entrega_prevista, a.salida_prevista_planta, r.nombre AS ruta,
             ing.salida_real_planta,
             DATEDIFF(a.salida_prevista_planta, p.salida_prevista) AS diff_planta_vs_logistica,
             DATEDIFF(DATE(CONVERT_TZ(ing.salida_real_planta, '+00:00', '-05:00')), a.salida_prevista_planta) AS diff_real_vs_planta,
             DATEDIFF(DATE(CONVERT_TZ(ing.salida_real_planta, '+00:00', '-05:00')), p.salida_prevista) AS diff_real_vs_logistica,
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
      LEFT JOIN compromisos p ON p.acta_id = a.id LEFT JOIN rutas r ON r.id = p.ruta_id
      LEFT JOIN (
        SELECT l.acta_id, MAX(m.ocurrido_en) AS salida_real_planta
        FROM movimientos m JOIN acta_lineas l ON l.id = m.linea_id
        WHERE m.tipo = 'INGRESO_DESPACHO'
        GROUP BY l.acta_id
      ) ing ON ing.acta_id = a.id
      ORDER BY a.id DESC LIMIT ? OFFSET ?`, [limit, offset]);
  }

  @Get('siguiente')
  async siguiente() {
    const [serie] = await rows<{ ultimo: string | number | null }>(this.db.manager,
      "SELECT ultimo FROM series_documentales WHERE codigo = 'R-LG-04'", []);
    const [maxRow] = await rows<{ max_num: string | number | null }>(this.db.manager,
      "SELECT MAX(CAST(numero AS UNSIGNED)) AS max_num FROM actas WHERE numero REGEXP '^[0-9]+$'", []);
    const base = Math.max(Number(serie?.ultimo ?? 0), Number(maxRow?.max_num ?? 0));
    return { siguiente: String(base + 1) };
  }

  @Get(':id')
  async consultar(@Param('id', ParseIntPipe) id: number) {
    return this.db.transaction(async db => {
      const acta = await one<object>(db, `
        SELECT a.*, c.nombre AS cliente, c.nit, s.nombre AS subcliente, k.codigo AS contrato,
               u.nombre AS receptor, o.numero AS orden, o.id AS orden_id, o.metodo, o.observaciones AS observaciones_orden,
               p.salida_prevista, p.entrega_prevista, p.version AS version_compromiso, p.ruta_id,
               ing.salida_real_planta,
               DATEDIFF(a.salida_prevista_planta, p.salida_prevista) AS diff_planta_vs_logistica,
               DATEDIFF(DATE(CONVERT_TZ(ing.salida_real_planta, '+00:00', '-05:00')), a.salida_prevista_planta) AS diff_real_vs_planta,
               DATEDIFF(DATE(CONVERT_TZ(ing.salida_real_planta, '+00:00', '-05:00')), p.salida_prevista) AS diff_real_vs_logistica
        FROM actas a JOIN clientes c ON c.id = a.cliente_id JOIN actores u ON u.id = a.recibido_por
        LEFT JOIN subclientes s ON s.id = a.subcliente_id LEFT JOIN contratos k ON k.id = a.contrato_id
        LEFT JOIN ordenes o ON o.acta_id = a.id LEFT JOIN compromisos p ON p.acta_id = a.id
        LEFT JOIN (
          SELECT l.acta_id, MAX(m.ocurrido_en) AS salida_real_planta
          FROM movimientos m JOIN acta_lineas l ON l.id = m.linea_id
          WHERE m.tipo = 'INGRESO_DESPACHO'
          GROUP BY l.acta_id
        ) ing ON ing.acta_id = a.id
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
  @Roles('FISICO', 'RUTAS')
  crear(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const { lineas, orden, ...entrada } = parse(recepcion, body);
    return integrity(() => this.db.transaction(async db => {
      let segmentoCodigo: string | null = entrada.segmento_codigo ?? null;
      if (!segmentoCodigo) {
        const segs = await rows<{ codigo: string }>(db,
          'SELECT s.codigo FROM clientes_segmentos cs JOIN segmentos s ON s.id = cs.segmento_id WHERE cs.cliente_id = ?',
          [entrada.cliente_id]);
        const validos = segs.map(s => s.codigo).filter(c => (LINEAS_NEGOCIO as readonly string[]).includes(c));
        if (validos.length === 1) segmentoCodigo = validos[0];
      }
      if (actor.rol === 'RUTAS' && !requiereOrden(segmentoCodigo)) {
        throw new ConflictException('Logística solo registra recepciones previas para Esterilización Institucional.');
      }
      if (orden && !requiereOrden(segmentoCodigo)) {
        throw new ConflictException('Solo Esterilización Institucional lleva Orden de Esterilización (R-ES-02).');
      }
      let numeroActa = entrada.numero?.trim() || '';
      if (!numeroActa) {
        const [serie] = await rows<{ ultimo: string | number | null }>(db,
          "SELECT ultimo FROM series_documentales WHERE codigo = 'R-LG-04' FOR UPDATE", []);
        const [maxRow] = await rows<{ max_num: string | number | null }>(db,
          "SELECT MAX(CAST(numero AS UNSIGNED)) AS max_num FROM actas WHERE numero REGEXP '^[0-9]+$'", []);
        const base = Math.max(Number(serie?.ultimo ?? 0), Number(maxRow?.max_num ?? 0));
        numeroActa = String(base + 1);
        await db.query("UPDATE series_documentales SET ultimo = ? WHERE codigo = 'R-LG-04'", [numeroActa]);
      }
      const estadoInicial = 'RECIBIDA' as const;
      const recibidoEn = new Date();
      const result = await db.insert(Actas, {
        ...entrada, numero: numeroActa, segmento_codigo: segmentoCodigo, recibido_en: recibidoEn,
        recibido_por: actor.id, estado: estadoInicial,
      });
      const actaId = Number(result.identifiers[0].id);
      await db.insert(ActaLineas, lineas.map(linea => ({ ...linea, acta_id: actaId })));
      if (orden) {
        await db.insert(Ordenes, {
          acta_id: actaId, numero: orden.numero, metodo: orden.metodo,
          observaciones: orden.observaciones ?? null, creado_por: actor.id, creado_en: new Date(),
        });
      }
      await audit(db, actor.id, 'REGISTRAR_RECEPCION', 'acta', actaId, {
        numero: numeroActa, segmento_codigo: segmentoCodigo, estado: estadoInicial,
        orden: orden?.numero ?? null, lineas: lineas.length,
      });
      return { id: actaId, numero: numeroActa, version: 1, estado: estadoInicial, segmento_codigo: segmentoCodigo };
    }));
  }

  @Post(':id/recibir')
  @Roles('FISICO')
  confirmarLlegada(@Param('id', ParseIntPipe) actaId: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const { version } = parse(z.strictObject({ version: id }), body);
    return integrity(() => this.db.transaction(async db => {
      const acta = await lockActa(db, actaId);
      requireVersion(acta.version, version);
      exigirEstado(acta, 'RECIBIDA');
      const recibidoEn = new Date();
      await db.update(Actas, actaId, { recibido_en: recibidoEn, recibido_por: actor.id, version: version + 1 });
      await audit(db, actor.id, 'CONFIRMAR_LLEGADA_FISICA', 'acta', actaId, {
        recibido_en: recibidoEn.toISOString(), version: version + 1,
      });
      return { id: actaId, estado: 'RECIBIDA', recibido_en: recibidoEn.toISOString(), version: version + 1 };
    }));
  }

  @Post(':id/planta')
  @Roles('FISICO', 'RUTAS')
  enviarAPlanta(@Param('id', ParseIntPipe) actaId: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const { version } = parse(z.strictObject({ version: id }), body);
    return integrity(() => this.db.transaction(async db => {
      const acta = await lockActa(db, actaId);
      requireVersion(acta.version, version);
      exigirEstado(acta, 'RECIBIDA');
      if (requiereOrden(acta.segmento_codigo)) {
        const [ord] = await rows<{ id: number }>(db, 'SELECT id FROM ordenes WHERE acta_id = ?', [actaId]);
        if (!ord) {
          throw new ConflictException('Los expedientes de Esterilización Institucional requieren Orden de Esterilización (R-ES-02) creada por Logística antes de ingresar a Planta.');
        }
      }
      await db.update(Actas, actaId, { estado: 'EN_PLANTA', version: version + 1 });
      await audit(db, actor.id, 'ENVIAR_A_PLANTA', 'acta', actaId, { version: version + 1, segmento_codigo: acta.segmento_codigo });
      return { id: actaId, estado: 'EN_PLANTA', version: version + 1 };
    }));
  }
}
