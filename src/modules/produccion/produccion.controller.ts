import { Body, ConflictException, Controller, Get, Param, ParseIntPipe, Put } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { count, one, parse, quantity, requireVersion, rows } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { exigirEstado, lineaActa, lockActa, milli } from '../logistica/expediente';
import { AvanceLineas } from './avance_lineas.entity';

const avance = z.strictObject({ version: count, esterilizada: quantity, alistada: quantity });
interface Avance { version: number; esterilizada: string; alistada: string }

function fechasBogota() {
  const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date());
  const manana = new Date(Date.parse(hoy) + 86_400_000).toISOString().slice(0, 10);
  return [hoy, manana] as const;
}

@Controller()
export class ProduccionController {
  constructor(private readonly db: DataSource) {}

  @Get('produccion/alertas')
  async alertas() {
    const [hoy, manana] = fechasBogota();
    return rows(this.db.manager, `
      SELECT a.id AS acta_id, a.numero AS acta, c.nombre AS cliente, o.numero AS orden,
             l.id AS linea_id, l.producto, l.lote, l.recibida, l.unidad, COALESCE(v.alistada, 0) AS alistada,
             p.entrega_prevista,
             CASE WHEN p.entrega_prevista < ? THEN 'VENCIDA'
                  WHEN p.entrega_prevista = ? THEN 'HOY' ELSE 'MANANA' END AS plazo,
             CASE WHEN v.alistada = l.recibida THEN 'COMPLETO'
                  WHEN v.alistada > 0 THEN 'PARCIAL' ELSE 'PENDIENTE' END AS completitud
      FROM compromisos p JOIN actas a ON a.id = p.acta_id JOIN clientes c ON c.id = a.cliente_id
      JOIN ordenes o ON o.acta_id = a.id JOIN acta_lineas l ON l.acta_id = a.id
      LEFT JOIN avance_lineas v ON v.linea_id = l.id
      LEFT JOIN (SELECT linea_id, SUM(cantidad) AS total FROM movimientos WHERE tipo = 'ENTREGA' GROUP BY linea_id)
           m ON m.linea_id = l.id
      WHERE p.entrega_prevista <= ? AND l.recibida > COALESCE(m.total, 0)
      ORDER BY p.entrega_prevista, a.id, l.id`, [hoy, hoy, manana]);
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
