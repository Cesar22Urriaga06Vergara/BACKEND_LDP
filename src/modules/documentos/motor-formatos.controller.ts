import { Body, ConflictException, Controller, Get, Header, NotFoundException, Param, Patch, Post, Put, StreamableFile } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import PDFDocument from 'pdfkit';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { integrity, one, parse, rows, text } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { FormatoEntity, FormatoVersionEntity, RegistroDocumentoEntity } from './motor-formatos.entity';
import type { EsquemaFormato } from './motor-formatos.entity';

const crearFormatoSchema = z.strictObject({
  codigo: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9._-]+$/),
  nombre: text(160),
  modulo: text(60),
});

const esquemaSchema = z.object({
  metadatos: z.object({
    codigo: z.string().min(1),
    titulo: z.string().min(1),
    version: z.string().min(1),
    fechaVigencia: z.string().min(1),
  }),
  secciones: z.array(z.object({
    id: z.string().min(1),
    titulo: z.string().min(1),
    tipo: z.enum(['formulario', 'tabla_dinamica', 'bloque_firmas', 'resumen_totales']),
    columnasGrid: z.number().int().min(1).max(12).default(12),
    campos: z.array(z.any()).optional(),
    columnasTabla: z.array(z.any()).optional(),
  })).min(1),
});

const actualizarBorradorSchema = z.strictObject({
  fecha_vigencia: z.iso.date().optional(),
  nota_cambio: z.string().trim().max(1000).optional(),
  esquema_json: esquemaSchema.optional(),
  plantilla_html: z.string().min(1).optional(),
});

const clonarSchema = z.strictObject({
  nota_cambio: z.string().trim().max(1000).optional(),
  fecha_vigencia: z.iso.date().optional(),
});

const crearRegistroSchema = z.strictObject({
  formato_version_id: z.string().uuid(),
  consecutivo: text(40),
  entidad_referencia_tipo: text(60).optional(),
  entidad_referencia_id: text(64).optional(),
  datos_json: z.record(z.string(), z.unknown()),
  estado: z.enum(['EN_PROCESO', 'FINALIZADO', 'ANULADO']).default('EN_PROCESO'),
});

const parseJson = <T>(val: string | T): T => (typeof val === 'string' ? JSON.parse(val) as T : val);

function incrementarVersion(actual: string): string {
  const num = Number.parseInt(actual, 10);
  if (Number.isFinite(num)) return String(num + 1).padStart(Math.max(2, actual.length), '0');
  return actual + '.1';
}

function renderPdfDinamico(esquema: EsquemaFormato, datos: Record<string, unknown>, consecutivo: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 40 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(14).font('Helvetica-Bold').text(`${esquema.metadatos.titulo} (${esquema.metadatos.codigo})`, { align: 'left' });
    doc.fontSize(9).font('Helvetica').text(
      `Versión: ${esquema.metadatos.version}   |   Vigencia: ${esquema.metadatos.fechaVigencia}   |   Consecutivo: ${consecutivo}`,
    );
    doc.moveDown(0.8);

    for (const sec of esquema.secciones) {
      doc.fontSize(11).font('Helvetica-Bold').text(sec.titulo);
      doc.moveDown(0.2);
      doc.fontSize(9).font('Helvetica');
      if (sec.tipo === 'tabla_dinamica') {
        const filas = Array.isArray(datos[sec.id]) ? (datos[sec.id] as Record<string, unknown>[]) : [];
        const cols = sec.columnasTabla ?? [];
        doc.font('Helvetica-Bold').text(cols.map(c => c.label).join('  |  '));
        doc.font('Helvetica');
        for (const fila of filas) {
          doc.text(cols.map(c => String(fila[c.key] ?? '')).join('  |  '));
        }
      } else {
        for (const campo of sec.campos ?? []) {
          const val = datos[campo.key];
          doc.text(`${campo.label}: ${val === undefined || val === null ? '' : String(val)}`);
        }
      }
      doc.moveDown(0.6);
    }
    doc.end();
  });
}

@Controller()
export class MotorFormatosController {
  constructor(private readonly db: DataSource) {}

  @Get('formatos')
  async listarFormatos() {
    const lista = await rows<Record<string, unknown>>(this.db.manager, `
      SELECT f.id, f.codigo, f.nombre, f.modulo, f.activo,
             v.id AS version_vigente_id, v.numero_version AS version_vigente, v.fecha_vigencia,
             (SELECT COUNT(*) FROM formato_versiones b WHERE b.formato_id = f.id AND b.estado = 'BORRADOR') AS borradores
      FROM formatos f
      LEFT JOIN formato_versiones v ON v.formato_id = f.id AND v.estado = 'VIGENTE'
      ORDER BY f.codigo`, []);
    return lista;
  }

  @Post('formatos')
  @Roles('CALIDAD')
  crearFormato(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(crearFormatoSchema, body);
    const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date());
    return integrity(() => this.db.transaction(async db => {
      const formatoId = randomUUID();
      const versionId = randomUUID();
      const esquema: EsquemaFormato = {
        metadatos: { codigo: datos.codigo, titulo: datos.nombre.toUpperCase(), version: '01', fechaVigencia: hoy },
        secciones: [{
          id: 'datos_generales', titulo: 'Datos Generales', tipo: 'formulario', columnasGrid: 12,
          campos: [{ key: 'observaciones', label: 'Observaciones', tipo: 'textarea', requerido: false, soloLectura: false, colSpan: 12, opciones: null, valorPorDefecto: null, formula: null }],
        }],
      };
      await db.insert(FormatoEntity, {
        id: formatoId, codigo: datos.codigo, nombre: datos.nombre, modulo: datos.modulo,
        activo: true, created_at: new Date(), updated_at: new Date(),
      });
      await db.insert(FormatoVersionEntity, {
        id: versionId, formato_id: formatoId, numero_version: '01', fecha_vigencia: hoy, estado: 'BORRADOR',
        esquema_json: esquema, plantilla_html: '<h2>{{metadatos.titulo}}</h2>',
        nota_cambio: 'Creación inicial del formato', creado_por_id: actor.id,
        created_at: new Date(), updated_at: new Date(),
      });
      await audit(db, actor.id, 'CREAR_FORMATO_DINAMICO', 'formato', 0, { formatoId, codigo: datos.codigo, versionId });
      return { id: formatoId, codigo: datos.codigo, version_borrador_id: versionId };
    }));
  }

  @Get('formatos/:codigo/vigente')
  async vigentePorCodigo(@Param('codigo') codigo: string) {
    const [row] = await rows<Record<string, unknown>>(this.db.manager, `
      SELECT v.*, f.codigo, f.nombre, f.modulo
      FROM formato_versiones v JOIN formatos f ON f.id = v.formato_id
      WHERE f.codigo = ? AND v.estado = 'VIGENTE' LIMIT 1`, [codigo]);
    if (!row) throw new NotFoundException(`No existe una versión vigente para el formato ${codigo}.`);
    return { ...row, esquema_json: parseJson(row.esquema_json) };
  }

  @Get('formatos/:id/versiones')
  async listarVersiones(@Param('id') id: string) {
    const lista = await rows<Record<string, unknown>>(this.db.manager, `
      SELECT v.*, u.nombre AS creado_por
      FROM formato_versiones v LEFT JOIN actores u ON u.id = v.creado_por_id
      WHERE v.formato_id = ?
      ORDER BY v.created_at DESC`, [id]);
    return lista.map(r => ({ ...r, esquema_json: parseJson(r.esquema_json) }));
  }

  @Post('formatos/:id/versiones/clonar')
  @Roles('CALIDAD')
  clonarVersion(@Param('id') formatoId: string, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(clonarSchema, body ?? {});
    const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota' }).format(new Date());
    return this.db.transaction(async db => {
      const [ultima] = await rows<{
        id: string; numero_version: string; esquema_json: string | EsquemaFormato; plantilla_html: string;
      }>(db, 'SELECT id, numero_version, esquema_json, plantilla_html FROM formato_versiones WHERE formato_id = ? ORDER BY created_at DESC LIMIT 1 FOR UPDATE', [formatoId]);
      if (!ultima) throw new NotFoundException('El formato no tiene versiones para clonar.');
      const nuevaVersion = incrementarVersion(ultima.numero_version);
      const esquema = parseJson<EsquemaFormato>(ultima.esquema_json);
      const fechaVigencia = datos.fecha_vigencia ?? hoy;
      const esquemaClonado: EsquemaFormato = {
        ...esquema,
        metadatos: { ...esquema.metadatos, version: nuevaVersion, fechaVigencia },
      };
      const nuevoId = randomUUID();
      await db.insert(FormatoVersionEntity, {
        id: nuevoId, formato_id: formatoId, numero_version: nuevaVersion, fecha_vigencia: fechaVigencia,
        estado: 'BORRADOR', esquema_json: esquemaClonado, plantilla_html: ultima.plantilla_html,
        nota_cambio: datos.nota_cambio ?? `Clonado desde versión ${ultima.numero_version}`,
        creado_por_id: actor.id, created_at: new Date(), updated_at: new Date(),
      });
      await audit(db, actor.id, 'CLONAR_VERSION_FORMATO', 'formato', 0, { formatoId, origen: ultima.id, nuevoId, nuevaVersion });
      return { id: nuevoId, numero_version: nuevaVersion, estado: 'BORRADOR' };
    });
  }

  @Put('formatos/versiones/:versionId')
  @Roles('CALIDAD')
  actualizarBorrador(@Param('versionId') versionId: string, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(actualizarBorradorSchema, body);
    return this.db.transaction(async db => {
      const actual = await one<{ id: string; estado: string }>(db,
        'SELECT id, estado FROM formato_versiones WHERE id = ? FOR UPDATE', [versionId]);
      if (actual.estado !== 'BORRADOR') {
        throw new ConflictException('Las versiones VIGENTES u OBSOLETAS son inmutables (READ-ONLY). Clona un borrador para editar.');
      }
      await db.update(FormatoVersionEntity, versionId, {
        ...(datos.fecha_vigencia ? { fecha_vigencia: datos.fecha_vigencia } : {}),
        ...(datos.nota_cambio !== undefined ? { nota_cambio: datos.nota_cambio } : {}),
        ...(datos.esquema_json ? { esquema_json: datos.esquema_json as EsquemaFormato } : {}),
        ...(datos.plantilla_html ? { plantilla_html: datos.plantilla_html } : {}),
        updated_at: new Date(),
      });
      await audit(db, actor.id, 'EDITAR_BORRADOR_FORMATO', 'formato', 0, { versionId });
      return { id: versionId, actualizado: true };
    });
  }

  @Patch('formatos/versiones/:versionId/publicar')
  @Roles('CALIDAD')
  publicarVersion(@Param('versionId') versionId: string, @CurrentActor() actor: Actor) {
    return this.db.transaction(async db => {
      const target = await one<{ id: string; formato_id: string; numero_version: string; estado: string }>(db,
        'SELECT id, formato_id, numero_version, estado FROM formato_versiones WHERE id = ? FOR UPDATE', [versionId]);
      if (target.estado !== 'BORRADOR') {
        throw new ConflictException('Solo se pueden publicar versiones en estado BORRADOR.');
      }
      await db.query("UPDATE formato_versiones SET estado = 'OBSOLETO', updated_at = NOW(3) WHERE formato_id = ? AND estado = 'VIGENTE'", [target.formato_id]);
      await db.query("UPDATE formato_versiones SET estado = 'VIGENTE', updated_at = NOW(3) WHERE id = ?", [versionId]);
      await audit(db, actor.id, 'PUBLICAR_VERSION_FORMATO', 'formato', 0, {
        formatoId: target.formato_id, versionId, numeroVersion: target.numero_version,
      });
      return { id: versionId, estado: 'VIGENTE' };
    });
  }

  @Post('registros-documentales')
  crearRegistro(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(crearRegistroSchema, body);
    return this.db.transaction(async db => {
      const version = await one<{ id: string; esquema_json: string | EsquemaFormato }>(db,
        'SELECT id, esquema_json FROM formato_versiones WHERE id = ?', [datos.formato_version_id]);
      const esquema = parseJson<EsquemaFormato>(version.esquema_json);
      for (const sec of esquema.secciones) {
        if (sec.tipo !== 'tabla_dinamica') {
          for (const c of sec.campos ?? []) {
            if (c.requerido && (datos.datos_json[c.key] === undefined || datos.datos_json[c.key] === null || datos.datos_json[c.key] === '')) {
              throw new ConflictException(`El campo obligatorio "${c.label}" es requerido por la versión del formato.`);
            }
          }
        }
      }
      const id = randomUUID();
      await db.insert(RegistroDocumentoEntity, {
        id, formato_version_id: datos.formato_version_id, consecutivo: datos.consecutivo,
        entidad_referencia_tipo: datos.entidad_referencia_tipo ?? null,
        entidad_referencia_id: datos.entidad_referencia_id ?? null,
        datos_json: datos.datos_json, estado: datos.estado, creado_por_id: actor.id,
        created_at: new Date(), updated_at: new Date(),
      });
      await audit(db, actor.id, 'CREAR_REGISTRO_DOCUMENTAL', 'registro_documental', 0, { id, formatoVersionId: datos.formato_version_id, consecutivo: datos.consecutivo });
      return { id, consecutivo: datos.consecutivo };
    });
  }

  @Get('registros-documentales/:id')
  async consultarRegistro(@Param('id') id: string) {
    const reg = await one<Record<string, unknown>>(this.db.manager,
      'SELECT * FROM registros_documentales WHERE id = ?', [id]);
    const ver = await one<Record<string, unknown>>(this.db.manager,
      'SELECT * FROM formato_versiones WHERE id = ?', [String(reg.formato_version_id)]);
    return {
      ...reg,
      datos_json: parseJson(reg.datos_json),
      formatoVersion: { ...ver, esquema_json: parseJson(ver.esquema_json) },
    };
  }

  @Get('registros-documentales/:id/pdf')
  @Header('Cache-Control', 'private, no-store')
  async descargarPdf(@Param('id') id: string) {
    const reg = await one<{ consecutivo: string; formato_version_id: string; datos_json: string | Record<string, unknown> }>(
      this.db.manager, 'SELECT consecutivo, formato_version_id, datos_json FROM registros_documentales WHERE id = ?', [id]);
    const ver = await one<{ esquema_json: string | EsquemaFormato }>(
      this.db.manager, 'SELECT esquema_json FROM formato_versiones WHERE id = ?', [reg.formato_version_id]);
    const esquema = parseJson<EsquemaFormato>(ver.esquema_json);
    const bytes = await renderPdfDinamico(esquema, parseJson(reg.datos_json), reg.consecutivo);
    return new StreamableFile(bytes, {
      type: 'application/pdf',
      disposition: `attachment; filename="${esquema.metadatos.codigo}-${reg.consecutivo}.pdf"`,
    });
  }
}
