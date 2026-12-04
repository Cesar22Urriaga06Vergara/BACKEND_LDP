import { Body, ConflictException, Controller, Get, Header, NotFoundException, Param, ParseIntPipe, Post, Query, StreamableFile } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { z } from 'zod';
import { integrity, one, parse, rows } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { exigirRequiereOrden, lockActa } from '../logistica/expediente';
import { Documentos } from './documentos.entity';
import { exportarPdf, exportarXlsx } from './exportar';
import { formatos } from './formato';
import type { Formato, Tabla } from './formato';
import { proyeccion } from './proyeccion';
import { codigoFormato, vigente } from './versiones.controller';
import type { VersionFormato } from './versiones.controller';

const numero = z.string().regex(/^[1-9][0-9]{0,11}$/);
const emitir = z.strictObject({ formato_id: z.number().int().positive(), numero: numero.optional() });
type Archivo = { base64: string; sha256: string };
interface Snapshot {
  formato: VersionFormato; tablas: Tabla[];
  archivos: Record<'carta' | 'media-carta' | 'xlsx', Archivo>;
}
const guardar = (buffer: Buffer): Archivo => ({
  base64: buffer.toString('base64'), sha256: createHash('sha256').update(buffer).digest('hex'),
});

async function registrado(db: EntityManager, id: number, codigo: Formato) {
  const [documento] = await rows<{ id: number; snapshot: string | Snapshot }>(db,
    'SELECT id, snapshot FROM documentos WHERE acta_id = ? AND tipo = ? ORDER BY revision DESC LIMIT 1 FOR UPDATE', [id, codigo]);
  if (!documento) return null;
  const snapshot = typeof documento.snapshot === 'string' ? JSON.parse(documento.snapshot) as Snapshot : documento.snapshot;
  if (!snapshot.archivos || !snapshot.formato) throw new ConflictException('El histórico requiere conciliación documental.');
  return { id: documento.id, snapshot };
}

async function serie(db: EntityManager, codigo: Formato) {
  return one<{ ultimo: string | number | null }>(db, 'SELECT ultimo FROM series_documentales WHERE codigo = ? FOR UPDATE', [codigo]);
}

@Controller('actas/:id/documentos')
export class DocumentosController {
  constructor(private readonly db: DataSource) {}

  @Get(':codigo/estado')
  estado(@Param('id', ParseIntPipe) id: number, @Param('codigo') param: string) {
    const codigo = parse(codigoFormato, param);
    return this.db.transaction('READ COMMITTED', async db => {
      const correlativo = await serie(db, codigo);
      const acta = await lockActa(db, id);
      if (codigo === 'R-ES-02') exigirRequiereOrden(acta);
      const anterior = await registrado(db, id, codigo);
      if (anterior) return { emitido: true, formato: anterior.snapshot.formato, siguiente: null, numero: null };
      const { ultimo } = correlativo;
      const formato = await vigente(db, codigo);
      const orden = codigo === 'R-ES-02'
        ? await one<{ numero: string | null }>(db, 'SELECT numero FROM ordenes WHERE acta_id = ?', [id]) : null;
      return { emitido: false, formato, numero: orden?.numero ?? null,
        siguiente: codigo === 'R-ES-02' && orden?.numero === null && ultimo !== null ? String(Number(ultimo) + 1) : null };
    });
  }

  @Post(':codigo/emitir')
  @Roles('FISICO', 'RUTAS')
  emitir(@Param('id', ParseIntPipe) id: number, @Param('codigo') param: string,
    @Body() body: unknown, @CurrentActor() actor: Actor) {
    const codigo = parse(codigoFormato, param);
    if (!actor.admin && actor.rol !== 'SUPERADMIN') {
      if (codigo === 'R-LG-04' && actor.rol !== 'FISICO') throw new ConflictException('Solo Despacho emite el Acta de Servicio.');
      if (codigo === 'R-ES-02' && actor.rol !== 'RUTAS') throw new ConflictException('Solo Logística emite la Orden de Esterilización.');
    }
    const datos = parse(emitir, body);
    if (codigo === 'R-LG-04' && datos.numero) throw new ConflictException('El acta conserva su consecutivo de recepción.');
    return integrity(() => this.db.transaction('READ COMMITTED', async db => {
      const correlativo = await serie(db, codigo);
      const acta = await lockActa(db, id);
      if (codigo === 'R-ES-02') exigirRequiereOrden(acta);
      const anterior = await registrado(db, id, codigo);
      if (anterior) return { id: anterior.id, emitido: true };
      const { ultimo } = correlativo;
      const formato = await vigente(db, codigo);
      if (formato.id !== datos.formato_id) throw new ConflictException('Calidad cambió la versión vigente. Actualiza la vista previa.');
      if (codigo === 'R-ES-02') {
        const orden = await one<{ id: number; numero: string | null }>(db, 'SELECT id, numero FROM ordenes WHERE acta_id = ? FOR UPDATE', [id]);
        if (orden.numero === null) {
          const valor = datos.numero;
          if (!valor) throw new ConflictException('Indica el consecutivo físico de la orden (talonario).');
          await db.query('UPDATE ordenes SET numero = ? WHERE id = ?', [valor, orden.id]);
          if (ultimo === null || Number(valor) > Number(ultimo)) {
            await db.query('UPDATE series_documentales SET ultimo = ? WHERE codigo = ?', [valor, codigo]);
          }
          await audit(db, actor.id, 'ASIGNAR_CONSECUTIVO_ORDEN', 'acta', id, { anterior: ultimo, numero: valor, ordenId: orden.id });
        } else if (datos.numero && datos.numero !== orden.numero) {
          throw new ConflictException('La orden ya tiene un consecutivo físico asignado.');
        }
      }
      const tablas = await proyeccion(db, id, codigo);
      const info = { version: formato.version, vigencia: formato.fecha_vigencia, borrador: false };
      const [carta, media, excel] = await Promise.all([
        exportarPdf(codigo, tablas, 'carta', info), exportarPdf(codigo, tablas, 'media-carta', info),
        exportarXlsx(codigo, tablas, info),
      ]);
      const snapshot: Snapshot = { formato, tablas, archivos: { carta: guardar(carta), 'media-carta': guardar(media), xlsx: guardar(excel) } };
      const resultado = await db.insert(Documentos, { acta_id: id, tipo: codigo, revision: 1, snapshot, emitido_en: new Date(), actor_id: actor.id });
      const documentoId = Number(resultado.identifiers[0].id);
      await audit(db, actor.id, 'EMITIR_DOCUMENTO', 'acta', id, { codigo, documentoId, formatoId: formato.id, version: formato.version });
      return { id: documentoId, emitido: true };
    }));
  }

  @Get(':codigo')
  @Header('Cache-Control', 'private, no-store')
  async descargar(@Param('id', ParseIntPipe) id: number, @Param('codigo') param: string,
    @Query('formato') fmt: unknown, @Query('papel') size: unknown,
    @Query('vista') vista: unknown, @Query('numero') numeroVista: unknown) {
    const codigo = parse(codigoFormato, param);
    const tipo = parse(z.enum(['pdf', 'xlsx']).default('pdf'), fmt);
    const papel = parse(z.enum(['carta', 'media-carta']).default('carta'), size);
    const propuesta = parse(numero.optional(), numeroVista);
    const vistaPrevia = parse(z.enum(['0', '1']).default('1'), vista) === '1';
    const datos = await this.db.transaction('READ COMMITTED', async db => {
      await serie(db, codigo);
      const acta = await lockActa(db, id);
      if (codigo === 'R-ES-02') exigirRequiereOrden(acta);
      const anterior = await registrado(db, id, codigo);
      if (anterior) return { bytes: Buffer.from(anterior.snapshot.archivos[tipo === 'pdf' ? papel : 'xlsx'].base64, 'base64') };
      if (!vistaPrevia) throw new NotFoundException('El documento todavía no se ha emitido.');
      const activa = await vigente(db, codigo).catch((error: unknown) => {
        if (error instanceof ConflictException) return null;
        throw error;
      });
      const tablas = await proyeccion(db, id, codigo);
      if (codigo === 'R-ES-02' && propuesta && tablas[0].filas[0][1] === '') {
        tablas[0].filas[0][1] = propuesta;
        tablas[0].filas[1][1] += ' / ' + propuesta;
      }
      const info = { version: activa?.version ?? formatos[codigo].revision,
        vigencia: activa?.fecha_vigencia ?? formatos[codigo].vigente, borrador: true };
      return { bytes: tipo === 'pdf' ? await exportarPdf(codigo, tablas, papel, info) : await exportarXlsx(codigo, tablas, info) };
    });
    const mime = tipo === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    return new StreamableFile(datos.bytes, { type: mime, disposition: `attachment; filename="${codigo}-${id}.${tipo}"` });
  }
}
