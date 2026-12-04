import { Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { integrity, one, parse, rows } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { Clientes } from './clientes.entity';
import { ClienteMateriales } from './cliente_materiales.entity';
import { Subclientes } from './subclientes.entity';
import { importarMaestroArchivo } from './importar-maestro';

const importarSchema = z.strictObject({
  nombre: z.string().min(1).max(200),
  contenido_base64: z.string().min(1),
});

const crearClienteSchema = z.strictObject({
  nombre: z.string().trim().min(2).max(200),
  nit: z.string().trim().max(24).optional(),
  subcliente: z.string().trim().max(200).optional(),
});

const actualizarClienteSchema = z.strictObject({
  nombre: z.string().trim().min(2).max(200),
  nit: z.string().trim().max(24).nullable().optional(),
});

const materialSchema = z.strictObject({
  descripcion: z.string().trim().min(1).max(240),
  referencia: z.string().trim().max(160).nullable().optional(),
  empaque: z.string().trim().max(160).nullable().optional(),
  subcliente_id: z.number().int().positive().nullable().optional(),
});

const subclienteSchema = z.strictObject({
  nombre: z.string().trim().min(2).max(200),
});

const claveHash = (v: string) => createHash('sha256').update(v.trim().toLowerCase(), 'utf8').digest('hex');
const claveMaterial = (desc: string, ref: string | null, emp: string | null, subId: number | null) =>
  claveHash(`${subId ?? 0}|${desc}|${ref ?? ''}|${emp ?? ''}`);

@Controller('clientes')
export class ClientesController {
  constructor(private readonly db: DataSource) {}

  @Post()
  @Roles('FISICO', 'RUTAS', 'COMERCIAL', 'SUPERADMIN')
  crear(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(crearClienteSchema, body);
    const nombre = datos.nombre.replace(/\s+/g, ' ');
    const nit = datos.nit ? datos.nit.replace(/\s+/g, '') : null;
    const sub = datos.subcliente ? datos.subcliente.replace(/\s+/g, ' ') : '';
    const clave = claveHash(nombre);
    return integrity(() => this.db.transaction(async manager => {
      const repo = manager.getRepository(Clientes);
      let cliente = await repo.findOneBy({ clave });
      if (!cliente) {
        const res = await repo.insert({ clave, nombre, nit });
        const id = Number(res.identifiers[0].id);
        cliente = { id, clave, nombre, nit };
        await audit(manager, actor.id, 'CREAR_CLIENTE', 'cliente', id, { nombre, nit });
      }
      let subcliente: { id: number; nombre: string } | null = null;
      if (sub) {
        const repoSub = manager.getRepository(Subclientes);
        const subClave = claveHash(sub);
        await repoSub.upsert({ cliente_id: cliente.id, clave: subClave, nombre: sub }, ['cliente_id', 'clave']);
        const s = await repoSub.findOneByOrFail({ cliente_id: cliente.id, clave: subClave });
        subcliente = { id: s.id, nombre: s.nombre };
      }
      return { id: cliente.id, nombre: cliente.nombre, nit: cliente.nit, subcliente };
    }));
  }

  @Put(':id')
  @Roles('COMERCIAL', 'SUPERADMIN')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(actualizarClienteSchema, body);
    const nombre = datos.nombre.replace(/\s+/g, ' ');
    const nit = datos.nit ? datos.nit.replace(/\s+/g, '') : null;
    const clave = claveHash(nombre);
    return integrity(() => this.db.transaction(async manager => {
      const repo = manager.getRepository(Clientes);
      const actual = await repo.findOneBy({ id });
      if (!actual) throw new NotFoundException('Cliente no encontrado.');
      await repo.update({ id }, { clave, nombre, nit });
      await audit(manager, actor.id, 'ACTUALIZAR_CLIENTE', 'cliente', id, {
        antes: { nombre: actual.nombre, nit: actual.nit },
        despues: { nombre, nit },
      });
      return { id, nombre, nit };
    }));
  }

  @Delete(':id')
  @Roles('COMERCIAL', 'SUPERADMIN')
  eliminar(@Param('id', ParseIntPipe) id: number, @CurrentActor() actor: Actor) {
    return integrity(() => this.db.transaction(async manager => {
      const repo = manager.getRepository(Clientes);
      const actual = await repo.findOneBy({ id });
      if (!actual) throw new NotFoundException('Cliente no encontrado.');
      const [uso] = await rows<{ total: number }>(manager, 'SELECT COUNT(*) AS total FROM actas WHERE cliente_id = ?', [id]);
      if (Number(uso?.total ?? 0) > 0) {
        throw new ConflictException('No se puede eliminar un cliente que ya tiene actas registradas.');
      }
      await manager.query('DELETE FROM cliente_materiales WHERE cliente_id = ?', [id]);
      await manager.query('DELETE FROM clientes_segmentos WHERE cliente_id = ?', [id]);
      await manager.query('DELETE FROM subclientes WHERE cliente_id = ?', [id]);
      await manager.query('DELETE FROM contratos WHERE cliente_id = ?', [id]);
      await repo.delete({ id });
      await audit(manager, actor.id, 'ELIMINAR_CLIENTE', 'cliente', id, { nombre: actual.nombre, nit: actual.nit });
      return { eliminado: true, id };
    }));
  }

  @Post(':id/subclientes')
  @Roles('COMERCIAL', 'SUPERADMIN')
  crearSubcliente(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(subclienteSchema, body);
    const nombre = datos.nombre.replace(/\s+/g, ' ');
    const clave = claveHash(nombre);
    return integrity(() => this.db.transaction(async manager => {
      await one(manager, 'SELECT id FROM clientes WHERE id = ?', [id]);
      const repoSub = manager.getRepository(Subclientes);
      await repoSub.upsert({ cliente_id: id, clave, nombre }, ['cliente_id', 'clave']);
      const sub = await repoSub.findOneByOrFail({ cliente_id: id, clave });
      await audit(manager, actor.id, 'CREAR_SUBCLIENTE', 'subcliente', sub.id, { cliente_id: id, nombre });
      return { id: sub.id, nombre: sub.nombre };
    }));
  }

  @Delete(':id/subclientes/:subId')
  @Roles('COMERCIAL', 'SUPERADMIN')
  eliminarSubcliente(
    @Param('id', ParseIntPipe) id: number,
    @Param('subId', ParseIntPipe) subId: number,
    @CurrentActor() actor: Actor,
  ) {
    return integrity(() => this.db.transaction(async manager => {
      const repoSub = manager.getRepository(Subclientes);
      const actual = await repoSub.findOneBy({ id: subId, cliente_id: id });
      if (!actual) throw new NotFoundException('Subcliente no encontrado.');
      const [uso] = await rows<{ total: number }>(manager, 'SELECT COUNT(*) AS total FROM actas WHERE subcliente_id = ?', [subId]);
      if (Number(uso?.total ?? 0) > 0) {
        throw new ConflictException('No se puede eliminar un subcliente que ya tiene actas registradas.');
      }
      await repoSub.delete({ id: subId, cliente_id: id });
      await audit(manager, actor.id, 'ELIMINAR_SUBCLIENTE', 'subcliente', subId, { cliente_id: id, nombre: actual.nombre });
      return { eliminado: true, id: subId };
    }));
  }

  @Post(':id/materiales')
  @Roles('COMERCIAL', 'FISICO', 'RUTAS', 'SUPERADMIN')
  crearMaterial(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(materialSchema, body);
    const descripcion = datos.descripcion.replace(/\s+/g, ' ');
    const referencia = datos.referencia ? datos.referencia.replace(/\s+/g, ' ') : null;
    const empaque = datos.empaque ? datos.empaque.replace(/\s+/g, ' ') : null;
    const subcliente_id = datos.subcliente_id ?? null;
    const clave = claveMaterial(descripcion, referencia, empaque, subcliente_id);
    return integrity(() => this.db.transaction(async manager => {
      await one(manager, 'SELECT id FROM clientes WHERE id = ?', [id]);
      if (subcliente_id) {
        await one(manager, 'SELECT id FROM subclientes WHERE id = ? AND cliente_id = ?', [subcliente_id, id]);
      }
      const repo = manager.getRepository(ClienteMateriales);
      await repo.upsert({ cliente_id: id, subcliente_id, clave, descripcion, referencia, empaque }, ['cliente_id', 'clave']);
      const mat = await repo.findOneByOrFail({ cliente_id: id, clave });
      await audit(manager, actor.id, 'CREAR_MATERIAL_CLIENTE', 'cliente_material', mat.id, {
        cliente_id: id, subcliente_id, descripcion, referencia, empaque,
      });
      return mat;
    }));
  }

  @Put(':id/materiales/:matId')
  @Roles('COMERCIAL', 'SUPERADMIN')
  actualizarMaterial(
    @Param('id', ParseIntPipe) id: number,
    @Param('matId', ParseIntPipe) matId: number,
    @Body() body: unknown,
    @CurrentActor() actor: Actor,
  ) {
    const datos = parse(materialSchema, body);
    const descripcion = datos.descripcion.replace(/\s+/g, ' ');
    const referencia = datos.referencia ? datos.referencia.replace(/\s+/g, ' ') : null;
    const empaque = datos.empaque ? datos.empaque.replace(/\s+/g, ' ') : null;
    const subcliente_id = datos.subcliente_id ?? null;
    const clave = claveMaterial(descripcion, referencia, empaque, subcliente_id);
    return integrity(() => this.db.transaction(async manager => {
      const repo = manager.getRepository(ClienteMateriales);
      const actual = await repo.findOneBy({ id: matId, cliente_id: id });
      if (!actual) throw new NotFoundException('Material no encontrado.');
      if (subcliente_id) {
        await one(manager, 'SELECT id FROM subclientes WHERE id = ? AND cliente_id = ?', [subcliente_id, id]);
      }
      await repo.update({ id: matId, cliente_id: id }, { subcliente_id, clave, descripcion, referencia, empaque });
      await audit(manager, actor.id, 'ACTUALIZAR_MATERIAL_CLIENTE', 'cliente_material', matId, {
        cliente_id: id, descripcion, referencia, empaque, subcliente_id,
      });
      return { id: matId, cliente_id: id, subcliente_id, descripcion, referencia, empaque };
    }));
  }

  @Delete(':id/materiales/:matId')
  @Roles('COMERCIAL', 'SUPERADMIN')
  eliminarMaterial(
    @Param('id', ParseIntPipe) id: number,
    @Param('matId', ParseIntPipe) matId: number,
    @CurrentActor() actor: Actor,
  ) {
    return integrity(() => this.db.transaction(async manager => {
      const repo = manager.getRepository(ClienteMateriales);
      const actual = await repo.findOneBy({ id: matId, cliente_id: id });
      if (!actual) throw new NotFoundException('Material no encontrado.');
      await repo.delete({ id: matId, cliente_id: id });
      await audit(manager, actor.id, 'ELIMINAR_MATERIAL_CLIENTE', 'cliente_material', matId, {
        cliente_id: id, descripcion: actual.descripcion, referencia: actual.referencia,
      });
      return { eliminado: true, id: matId };
    }));
  }

  @Get('resumen')
  async resumen() {
    const [c] = await rows<{ total: number }>(this.db.manager, 'SELECT COUNT(*) AS total FROM clientes');
    const [s] = await rows<{ total: number }>(this.db.manager, 'SELECT COUNT(*) AS total FROM subclientes');
    const [g] = await rows<{ total: number }>(this.db.manager, 'SELECT COUNT(*) AS total FROM segmentos');
    const [m] = await rows<{ total: number }>(this.db.manager, 'SELECT COUNT(*) AS total FROM cliente_materiales');
    return {
      clientes: Number(c?.total ?? 0),
      subclientes: Number(s?.total ?? 0),
      segmentos: Number(g?.total ?? 0),
      materiales: Number(m?.total ?? 0),
    };
  }

  @Post('importar-maestro')
  @Roles('SUPERADMIN', 'COMERCIAL')
  importar(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const { nombre, contenido_base64 } = parse(importarSchema, body);
    return importarMaestroArchivo(this.db, actor.id, nombre, contenido_base64);
  }

  @Get()
  listar(@Query('q') query?: string) {
    const term = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    if (!term) {
      return rows(this.db.manager, 'SELECT id, nombre, nit FROM clientes ORDER BY nombre, id LIMIT 50');
    }
    const like = `%${term.toLowerCase()}%`;
    return rows(
      this.db.manager,
      'SELECT id, nombre, nit FROM clientes WHERE LOWER(nombre) LIKE ? OR LOWER(COALESCE(nit, \'\')) LIKE ? ORDER BY nombre, id LIMIT 50',
      [like, like],
    );
  }

  @Get(':id')
  async consultar(@Param('id', ParseIntPipe) id: number) {
    const cliente = await one<object>(this.db.manager, 'SELECT id, nombre, nit FROM clientes WHERE id = ?', [id]);
    const [subclientes, contratos, segmentos, materiales] = await Promise.all([
      rows(this.db.manager, 'SELECT id, nombre FROM subclientes WHERE cliente_id = ? ORDER BY nombre', [id]),
      rows(this.db.manager, 'SELECT id, codigo, descripcion FROM contratos WHERE cliente_id = ? ORDER BY codigo', [id]),
      rows(this.db.manager, 'SELECT s.codigo FROM clientes_segmentos cs JOIN segmentos s ON s.id = cs.segmento_id WHERE cs.cliente_id = ? ORDER BY s.codigo', [id]),
      rows(this.db.manager, 'SELECT id, subcliente_id, descripcion, referencia, empaque FROM cliente_materiales WHERE cliente_id = ? ORDER BY descripcion, referencia', [id]),
    ]);
    return { ...cliente, subclientes, contratos, segmentos, materiales };
  }
}
