import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { z } from 'zod';
import { integrity, one, parse, rows, text } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';

export const codigoFormato = z.enum(['R-LG-04', 'R-ES-02']);
export interface VersionFormato {
  id: number; codigo_formato: z.infer<typeof codigoFormato>; version: string;
  fecha_vigencia: string; activo: number; observaciones_cambio: string;
}
export const hoyBogota = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date());

export async function vigente(db: EntityManager, codigo: string) {
  const [version] = await rows<VersionFormato>(db, `
    SELECT id, codigo_formato, version, DATE_FORMAT(fecha_vigencia, '%Y-%m-%d') fecha_vigencia, activo, observaciones_cambio
    FROM formatos_versiones WHERE codigo_formato = ? AND activo = 1 AND fecha_vigencia <= ?
    ORDER BY fecha_vigencia DESC, id DESC LIMIT 1 FOR UPDATE`, [codigo, hoyBogota()]);
  if (!version) throw new ConflictException('Calidad debe publicar una versión vigente del formato.');
  return version;
}

@Controller('calidad/formatos')
@Roles('CALIDAD')
export class VersionesController {
  constructor(private readonly db: DataSource) {}

  @Get()
  listar() {
    return rows(this.db.manager, `
      SELECT id, codigo_formato, version, DATE_FORMAT(fecha_vigencia, '%Y-%m-%d') fecha_vigencia, activo, observaciones_cambio
      FROM formatos_versiones ORDER BY codigo_formato, fecha_vigencia DESC, id DESC`);
  }

  @Post()
  publicar(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(z.strictObject({
      codigo_formato: codigoFormato, version: z.string().regex(/^[0-9A-Za-z._-]{1,20}$/),
      fecha_vigencia: z.iso.date(), activo: z.boolean(), observaciones_cambio: text(1000),
    }), body);
    return integrity(() => this.db.transaction(async db => {
      await one(db, 'SELECT codigo FROM series_documentales WHERE codigo = ? FOR UPDATE', [datos.codigo_formato]);
      const result = await db.query(`
        INSERT INTO formatos_versiones (codigo_formato, version, fecha_vigencia, activo, observaciones_cambio, actor_id)
        VALUES (?, ?, ?, ?, ?, ?)`,
        [datos.codigo_formato, datos.version, datos.fecha_vigencia, datos.activo, datos.observaciones_cambio, actor.id]) as { insertId: number };
      await audit(db, actor.id, 'REGISTRAR_VERSION_FORMATO', 'formato', result.insertId, datos);
      return { id: result.insertId };
    }));
  }

  @Post('activar')
  activar(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(z.strictObject({ formato_id: z.number().int().positive(), activo: z.boolean(), motivo: text(1000) }), body);
    return this.db.transaction(async db => {
      const anterior = await one<VersionFormato>(db, 'SELECT codigo_formato FROM formatos_versiones WHERE id = ?', [datos.formato_id]);
      await one(db, 'SELECT codigo FROM series_documentales WHERE codigo = ? FOR UPDATE', [anterior.codigo_formato]);
      const actual = await one<VersionFormato>(db, 'SELECT activo FROM formatos_versiones WHERE id = ? FOR UPDATE', [datos.formato_id]);
      if (Boolean(actual.activo) !== datos.activo) {
        await db.query('UPDATE formatos_versiones SET activo = ? WHERE id = ?', [datos.activo, datos.formato_id]);
        await audit(db, actor.id, 'CAMBIAR_ACTIVACION_FORMATO', 'formato', datos.formato_id, datos);
      }
      return { id: datos.formato_id, activo: datos.activo };
    });
  }
}
