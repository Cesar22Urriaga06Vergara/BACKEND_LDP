import { Body, ConflictException, Controller, Get, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { count, id, notes, one, pagination, parse, quantity, requireVersion, rows, text } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { Actas } from '../logistica/actas.entity';
import { exigirEstado, lineaActa, lockActa, milli } from '../logistica/expediente';
import { Compromisos } from './compromisos.entity';
import { Movimientos } from './movimientos.entity';
import { Rutas } from './rutas.entity';

const ruta = z.strictObject({
  nombre: text(160),
  tipo: z.enum(['RECOGIDA', 'ENTREGA']).default('RECOGIDA'),
  fecha: z.iso.date(),
  hora_estimada: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/).optional(),
});
const compromiso = z.strictObject({
  ruta_id: id.optional(), salida_prevista: z.iso.date(), entrega_prevista: z.iso.date(), version: count,
}).refine(p => p.salida_prevista <= p.entrega_prevista, 'La salida debe ser anterior o igual a la entrega.');

const tipos = ['INGRESO_DESPACHO', 'SALIDA_DESPACHO', 'ENTREGA'] as const;
const movimiento = z.strictObject({
  version: id, tipo: z.enum(tipos), cantidad: quantity.refine(n => Number(n) > 0), cajas: count,
  contraparte: text(160).optional(), observaciones: notes,
}).refine(m => m.tipo !== 'ENTREGA' || Boolean(m.contraparte), 'Identifica a quien recibe la entrega.');

@Controller()
export class DespachoController {
  constructor(private readonly db: DataSource) {}

  @Get('rutas')
  listar(@Query() query: Record<string, unknown>) {
    const { limit, offset } = pagination(query, 100);
    return rows(this.db.manager, 'SELECT id, nombre, tipo, fecha, hora_estimada FROM rutas ORDER BY fecha DESC, id DESC LIMIT ? OFFSET ?', [limit, offset]);
  }

  @Post('rutas')
  @Roles('RUTAS')
  async crearRuta(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(ruta, body);
    return this.db.transaction(async db => {
      const insert = await db.insert(Rutas, {
        ...datos, hora_estimada: datos.hora_estimada ?? null, programada_por: actor.id,
      });
      const id = Number(insert.identifiers[0].id);
      await audit(db, actor.id, 'CREAR_RUTA', 'ruta', id, datos);
      return { id };
    });
  }

  @Put('actas/:acta/compromiso')
  @Roles('RUTAS')
  programar(@Param('acta', ParseIntPipe) actaId: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const { version, ...datos } = parse(compromiso, body);
    return this.db.transaction(async db => {
      const acta = await lockActa(db, actaId);
      exigirEstado(acta, 'RECIBIDA', 'EN_PLANTA', 'EN_DESPACHO');
      const [anterior] = await rows<{ version: number }>(db, 'SELECT * FROM compromisos WHERE acta_id = ?', [actaId]);
      requireVersion(anterior?.version ?? 0, version);
      if (datos.ruta_id) {
        const ruta = await one<{ fecha: string }>(db, "SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha FROM rutas WHERE id = ?", [datos.ruta_id]);
        if (ruta.fecha !== datos.salida_prevista) throw new ConflictException('La ruta debe tener la fecha prevista de salida.');
      }
      await db.upsert(Compromisos, { ...datos, ruta_id: datos.ruta_id ?? null, acta_id: actaId, version: version + 1 }, ['acta_id']);
      await audit(db, actor.id, 'PROGRAMAR_ENTREGA', 'acta', actaId, { antes: anterior ?? null, ...datos, version: version + 1 });
      return { version: version + 1 };
    });
  }

  @Post('actas/:acta/lineas/:linea/movimientos')
  @Roles('FISICO', 'RUTAS')
  mover(@Param('acta', ParseIntPipe) actaId: number, @Param('linea', ParseIntPipe) lineaId: number,
    @Body() body: unknown, @CurrentActor() actor: Actor) {
    const { version, ...datos } = parse(movimiento, body);
    if (actor.rol === 'RUTAS' && datos.tipo !== 'ENTREGA') {
      throw new ConflictException('Logística solo registra la entrega final al cliente; ingreso y salida de planta corresponden a Despacho.');
    }
    return this.db.transaction(async db => {
      const acta = await lockActa(db, actaId);
      requireVersion(acta.version, version);
      exigirEstado(acta, 'EN_PLANTA', 'EN_DESPACHO');
      const linea = await lineaActa(db, actaId, lineaId);
      const sumas = await rows<{ tipo: typeof tipos[number]; cantidad: string; cajas: string }>(
        db, 'SELECT tipo, SUM(cantidad) AS cantidad, SUM(cajas) AS cajas FROM movimientos WHERE linea_id = ? GROUP BY tipo', [linea.id],
      );
      const totales = new Map(sumas.map(t => [t.tipo, t]));
      const i = tipos.indexOf(datos.tipo);
      const anterior = i > 0 ? totales.get(tipos[i - 1]) : undefined;
      const actual = totales.get(datos.tipo);
      let capacidadCantidad = anterior?.cantidad ?? '0';
      let capacidadCajas = anterior?.cajas ?? '0';
      if (i === 0) {
        const registro = await one<{ alistada: string; cajas_recibidas: number }>(db, `
          SELECT COALESCE(v.alistada, 0) AS alistada, l.cajas_recibidas
          FROM acta_lineas l LEFT JOIN avance_lineas v ON v.linea_id = l.id WHERE l.id = ?`, [linea.id]);
        capacidadCantidad = registro.alistada;
        capacidadCajas = String(registro.cajas_recibidas);
      }
      if (milli(actual?.cantidad ?? 0) + milli(datos.cantidad) > milli(capacidadCantidad)
        || Number(actual?.cajas ?? 0) + datos.cajas > Number(capacidadCajas)) {
        throw new ConflictException('El movimiento supera el saldo de la etapa anterior.');
      }
      await db.insert(Movimientos, { ...datos, linea_id: linea.id, actor_id: actor.id, ocurrido_en: new Date() });
      const { pendientes } = await one<{ pendientes: string }>(db, `
        SELECT COUNT(*) AS pendientes FROM acta_lineas l WHERE l.acta_id = ? AND l.recibida >
          (SELECT COALESCE(SUM(m.cantidad), 0) FROM movimientos m WHERE m.linea_id = l.id AND m.tipo = 'ENTREGA')`, [actaId]);
      const estado = Number(pendientes) ? 'EN_DESPACHO' : 'ENTREGADA';
      await db.update(Actas, actaId, { version: version + 1, estado });
      await audit(db, actor.id, datos.tipo, 'acta', actaId, { ...datos, lineaId, estado, version: version + 1 });
      return { version: version + 1, estado };
    });
  }
}
