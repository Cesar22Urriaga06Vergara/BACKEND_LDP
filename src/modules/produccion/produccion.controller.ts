import { Body, ConflictException, Controller, Get, Param, ParseIntPipe, Put, Query } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { count, id, one, pagination, parse, quantity, requireVersion, rows } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { Actas } from '../logistica/actas.entity';
import { exigirEstado, lineaActa, lockActa, milli } from '../logistica/expediente';
import { AvanceLineas } from './avance_lineas.entity';

const avance = z.strictObject({ version: count, esterilizada: quantity, alistada: quantity });
const planPlanta = z.strictObject({ version: id, salida_prevista_planta: z.iso.date() });
const filtroCola = z.object({ metodo: z.enum(['GAS', 'VAPOR']).optional() });
interface Avance { version: number; esterilizada: string; alistada: string }

function fechasBogota() {
  const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date());
  const manana = new Date(Date.parse(hoy) + 86_400_000).toISOString().slice(0, 10);
  return [hoy, manana] as const;
}

@Controller()
export class ProduccionController {
  constructor(private readonly db: DataSource) {}

  @Get('produccion/kpis')
  async kpis() {
    const [hoy] = fechasBogota();
    const metodoExpr = "COALESCE(o.metodo, CASE WHEN LOWER(a.tipo_servicio) LIKE '%vapor%' THEN 'VAPOR' ELSE 'GAS' END)";
    const [estadosRows, metodosRows, cumplimientoRows, topClientes, lineasRows, tiemposRows] = await Promise.all([
      rows<{ estado: string; total: number }>(this.db.manager, `
        SELECT estado, COUNT(*) AS total FROM actas GROUP BY estado`, []),
      rows<{ metodo: string; total: number }>(this.db.manager, `
        SELECT ${metodoExpr} AS metodo, COUNT(*) AS total
        FROM actas a LEFT JOIN ordenes o ON o.acta_id = a.id
        WHERE a.estado IN ('EN_PLANTA', 'EN_DESPACHO')
        GROUP BY ${metodoExpr}`, []),
      rows<{ a_tiempo: number; tarde: number; vencidas_activas: number }>(this.db.manager, `
        SELECT
          SUM(CASE WHEN a.estado = 'ENTREGADA' AND ult.fecha_entrega <= p.entrega_prevista THEN 1 ELSE 0 END) AS a_tiempo,
          SUM(CASE WHEN a.estado = 'ENTREGADA' AND ult.fecha_entrega > p.entrega_prevista THEN 1 ELSE 0 END) AS tarde,
          SUM(CASE WHEN a.estado <> 'ENTREGADA' AND p.entrega_prevista < ? THEN 1 ELSE 0 END) AS vencidas_activas
        FROM compromisos p
        JOIN actas a ON a.id = p.acta_id
        LEFT JOIN (
          SELECT l.acta_id, DATE(MAX(m.ocurrido_en)) AS fecha_entrega
          FROM movimientos m JOIN acta_lineas l ON l.id = m.linea_id
          WHERE m.tipo = 'ENTREGA'
          GROUP BY l.acta_id
        ) ult ON ult.acta_id = a.id`, [hoy]),
      rows<{ cliente: string; activas: number }>(this.db.manager, `
        SELECT c.nombre AS cliente, COUNT(*) AS activas
        FROM actas a JOIN clientes c ON c.id = a.cliente_id
        WHERE a.estado <> 'ENTREGADA'
        GROUP BY c.id, c.nombre
        ORDER BY activas DESC, c.nombre
        LIMIT 6`, []),
      rows<{ segmento: string; activas: number }>(this.db.manager, `
        SELECT COALESCE(a.segmento_codigo, 'SIN_SEGMENTO') AS segmento, COUNT(*) AS activas
        FROM actas a
        WHERE a.estado <> 'ENTREGADA'
        GROUP BY COALESCE(a.segmento_codigo, 'SIN_SEGMENTO')
        ORDER BY activas DESC`, []),
      rows<{ desviacion_proyectada: number; promedio_diff_dias: number | null }>(this.db.manager, `
        SELECT
          SUM(CASE WHEN a.estado <> 'ENTREGADA' AND a.salida_prevista_planta > p.salida_prevista THEN 1 ELSE 0 END) AS desviacion_proyectada,
          ROUND(AVG(DATEDIFF(DATE(CONVERT_TZ(ing.salida_real_planta, '+00:00', '-05:00')), p.salida_prevista)), 1) AS promedio_diff_dias
        FROM actas a
        JOIN compromisos p ON p.acta_id = a.id
        LEFT JOIN (
          SELECT l.acta_id, MAX(m.ocurrido_en) AS salida_real_planta
          FROM movimientos m JOIN acta_lineas l ON l.id = m.linea_id
          WHERE m.tipo = 'INGRESO_DESPACHO'
          GROUP BY l.acta_id
        ) ing ON ing.acta_id = a.id`, []),
    ]);

    const estados: Record<string, number> = { RECIBIDA: 0, EN_PLANTA: 0, EN_DESPACHO: 0, ENTREGADA: 0 };
    let total = 0;
    for (const r of estadosRows) {
      const n = Number(r.total) || 0;
      estados[r.estado] = n;
      total += n;
    }
    const metodos: Record<string, number> = { GAS: 0, VAPOR: 0 };
    for (const r of metodosRows) metodos[r.metodo] = Number(r.total) || 0;

    const c = cumplimientoRows[0];
    const a_tiempo = Number(c?.a_tiempo) || 0;
    const tarde = Number(c?.tarde) || 0;
    const vencidas_activas = Number(c?.vencidas_activas) || 0;
    const evaluadas = a_tiempo + tarde;
    const porcentaje = evaluadas > 0 ? Math.round((a_tiempo / evaluadas) * 100) : null;
    const t = tiemposRows[0];

    return {
      total,
      activas: total - (estados.ENTREGADA ?? 0),
      estados,
      metodos,
      cumplimiento: { a_tiempo, tarde, vencidas_activas, porcentaje },
      tiempos: {
        desviacion_proyectada: Number(t?.desviacion_proyectada) || 0,
        promedio_diff_dias: t?.promedio_diff_dias !== null && t?.promedio_diff_dias !== undefined ? Number(t.promedio_diff_dias) : null,
      },
      lineas_negocio: lineasRows.map(l => ({ segmento: l.segmento, activas: Number(l.activas) || 0 })),
      top_clientes: topClientes.map(tc => ({ cliente: tc.cliente, activas: Number(tc.activas) || 0 })),
    };
  }

  @Get('produccion/alertas')
  async alertas() {
    const [hoy, manana] = fechasBogota();
    return rows(this.db.manager, `
      SELECT a.id AS acta_id, a.numero AS acta, a.estado, a.segmento_codigo,
             c.nombre AS cliente, o.numero AS orden,
             l.id AS linea_id, l.producto, l.lote, l.recibida, l.unidad, COALESCE(v.alistada, 0) AS alistada,
             p.entrega_prevista,
             CASE WHEN p.entrega_prevista < ? THEN DATEDIFF(?, p.entrega_prevista) ELSE 0 END AS dias_vencida,
             CASE WHEN p.entrega_prevista < ? THEN 'VENCIDA'
                  WHEN p.entrega_prevista = ? THEN 'HOY' ELSE 'MANANA' END AS plazo,
             CASE WHEN v.alistada = l.recibida THEN 'COMPLETO'
                  WHEN v.alistada > 0 THEN 'PARCIAL' ELSE 'PENDIENTE' END AS completitud
      FROM compromisos p JOIN actas a ON a.id = p.acta_id JOIN clientes c ON c.id = a.cliente_id
      LEFT JOIN ordenes o ON o.acta_id = a.id JOIN acta_lineas l ON l.acta_id = a.id
      LEFT JOIN avance_lineas v ON v.linea_id = l.id
      LEFT JOIN (SELECT linea_id, SUM(cantidad) AS total FROM movimientos WHERE tipo = 'ENTREGA' GROUP BY linea_id)
           m ON m.linea_id = l.id
      WHERE p.entrega_prevista <= ? AND l.recibida > COALESCE(m.total, 0)
      ORDER BY p.entrega_prevista, a.id, l.id`, [hoy, hoy, hoy, hoy, manana]);
  }

  @Get('produccion/cola')
  async cola(@Query() query: Record<string, unknown>) {
    const [hoy, manana] = fechasBogota();
    const { metodo } = parse(filtroCola, query);
    const { limit, offset } = pagination(query, 100);
    const params: (string | number | null)[] = [hoy, hoy, manana];
    const metodoExpr = "COALESCE(o.metodo, CASE WHEN LOWER(a.tipo_servicio) LIKE '%vapor%' THEN 'VAPOR' ELSE 'GAS' END)";
    const whereMetodo = metodo ? `AND ${metodoExpr} = ?` : '';
    if (metodo) params.push(metodo);
    params.push(limit, offset);
    return rows(this.db.manager, `
      SELECT a.id AS acta_id, a.numero AS acta, a.estado, a.version AS version_acta, a.segmento_codigo,
             c.nombre AS cliente, o.numero AS orden, ${metodoExpr} AS metodo,
             l.id AS linea_id, l.producto, l.lote, l.recibida, l.unidad,
             COALESCE(v.esterilizada, 0) AS esterilizada, COALESCE(v.alistada, 0) AS alistada,
             COALESCE(v.version, 0) AS version_avance,
             p.salida_prevista AS salida_limite_logistica, p.entrega_prevista,
             a.salida_prevista_planta,
             DATEDIFF(a.salida_prevista_planta, p.salida_prevista) AS diff_planta_vs_logistica,
             CASE WHEN p.entrega_prevista IS NULL THEN 'SIN_COMPROMISO'
                  WHEN p.entrega_prevista < ? THEN 'VENCIDA'
                  WHEN p.entrega_prevista = ? THEN 'HOY'
                  WHEN p.entrega_prevista = ? THEN 'MANANA' ELSE 'PROGRAMADA' END AS plazo,
             CASE WHEN v.alistada = l.recibida THEN 'COMPLETO'
                  WHEN v.alistada > 0 THEN 'PARCIAL' ELSE 'PENDIENTE' END AS completitud
      FROM actas a JOIN clientes c ON c.id = a.cliente_id
      LEFT JOIN ordenes o ON o.acta_id = a.id JOIN acta_lineas l ON l.acta_id = a.id
      LEFT JOIN compromisos p ON p.acta_id = a.id
      LEFT JOIN avance_lineas v ON v.linea_id = l.id
      LEFT JOIN (SELECT linea_id, SUM(cantidad) AS total FROM movimientos WHERE tipo = 'ENTREGA' GROUP BY linea_id)
           m ON m.linea_id = l.id
      WHERE a.estado IN ('EN_PLANTA', 'EN_DESPACHO') AND l.recibida > COALESCE(m.total, 0) ${whereMetodo}
      ORDER BY p.entrega_prevista IS NULL, p.entrega_prevista, a.id, l.id LIMIT ? OFFSET ?`, params);
  }

  @Put('actas/:acta/plan-planta')
  @Roles('PLANTA')
  programarSalidaPlanta(@Param('acta', ParseIntPipe) actaId: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const { version, salida_prevista_planta } = parse(planPlanta, body);
    return this.db.transaction(async db => {
      const acta = await lockActa(db, actaId);
      requireVersion(acta.version, version);
      exigirEstado(acta, 'EN_PLANTA', 'EN_DESPACHO');
      await db.update(Actas, actaId, { salida_prevista_planta, version: version + 1 });
      await audit(db, actor.id, 'PROGRAMAR_SALIDA_PLANTA', 'acta', actaId, {
        salida_prevista_planta, version: version + 1,
      });
      return { version: version + 1, salida_prevista_planta };
    });
  }

  @Put('actas/:acta/lineas/:linea/avance')
  @Roles('PLANTA')
  actualizar(@Param('acta', ParseIntPipe) actaId: number, @Param('linea', ParseIntPipe) lineaId: number,
    @Body() body: unknown, @CurrentActor() actor: Actor) {
    const { version, ...datos } = parse(avance, body);
    return this.db.transaction(async db => {
      const acta = await lockActa(db, actaId);
      exigirEstado(acta, 'EN_PLANTA', 'EN_DESPACHO');
      const linea = await lineaActa(db, actaId, lineaId);
      const [actual] = await rows<Avance>(db, 'SELECT version, esterilizada, alistada FROM avance_lineas WHERE linea_id = ?', [linea.id]);
      requireVersion(actual?.version ?? 0, version);
      const { total } = await one<{ total: string }>(db, "SELECT COALESCE(SUM(cantidad), 0) AS total FROM movimientos WHERE linea_id = ? AND tipo = 'INGRESO_DESPACHO'", [linea.id]);
      if (milli(datos.esterilizada) > milli(linea.recibida) || milli(datos.alistada) > milli(datos.esterilizada)
        || milli(datos.alistada) < milli(total)) {
        throw new ConflictException('Revisa los límites de recibido, esterilizado, alistado y transferido a despacho.');
      }
      await db.upsert(AvanceLineas, { linea_id: linea.id, version: version + 1, ...datos }, ['linea_id']);
      await audit(db, actor.id, 'INFORMAR_AVANCE', 'acta', actaId, { lineaId, antes: actual ?? null, ...datos, version: version + 1 });
      return { version: version + 1 };
    });
  }
}
