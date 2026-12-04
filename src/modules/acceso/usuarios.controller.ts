import { randomBytes } from 'node:crypto';
import { Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { z } from 'zod';
import { integrity, parse, rows, text } from '../../http';
import { audit } from '../auditoria/audit';
import { Actores } from './actores.entity';
import { CurrentActor, hashPassword, Roles, roles, tokenHash } from './session';
import type { Actor } from './session';

const crearUsuario = z.strictObject({
  nombre: text(160),
  correo: z.email().max(160),
  password: z.string().min(6).max(128),
  rol: z.enum(roles),
});

const actualizarUsuario = z.strictObject({
  nombre: text(160).optional(),
  correo: z.email().max(160).optional(),
  activo: z.boolean().optional(),
  rol: z.enum(roles).optional(),
  password: z.string().min(6).max(128).optional(),
});

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly db: DataSource) {}

  @Get()
  @Roles('SUPERADMIN')
  listar() {
    return rows(this.db.manager, 'SELECT id, nombre, correo, rol, activo FROM actores ORDER BY id DESC');
  }

  @Post()
  @Roles('SUPERADMIN')
  crear(@Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(crearUsuario, body);
    const correo = datos.correo.trim().toLowerCase();
    return integrity(() => this.db.transaction(async db => {
      const insert = await db.insert(Actores, {
        nombre: datos.nombre,
        correo,
        rol: datos.rol,
        password_hash: hashPassword(datos.password),
        token_hash: tokenHash(randomBytes(32).toString('base64url')),
        activo: true,
      });
      const id = Number(insert.identifiers[0].id);
      await audit(db, actor.id, 'CREAR_USUARIO', 'actor', id, { rol: datos.rol });
      return { id, nombre: datos.nombre, correo, rol: datos.rol, activo: true };
    }));
  }

  @Put(':id')
  @Roles('SUPERADMIN')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const datos = parse(actualizarUsuario, body);
    return integrity(() => this.db.transaction(async db => {
      const [actual] = await rows<{ id: number }>(db, 'SELECT id FROM actores WHERE id = ? FOR UPDATE', [id]);
      if (!actual) throw new NotFoundException('Usuario no encontrado.');
      const cambios: Partial<{ nombre: string; correo: string; activo: boolean; rol: typeof roles[number]; password_hash: string }> = {};
      if (datos.nombre !== undefined) cambios.nombre = datos.nombre;
      if (datos.correo !== undefined) cambios.correo = datos.correo.trim().toLowerCase();
      if (datos.activo !== undefined) cambios.activo = datos.activo;
      if (datos.rol !== undefined) cambios.rol = datos.rol;
      if (datos.password !== undefined) cambios.password_hash = hashPassword(datos.password);
      if (Object.keys(cambios).length) await db.update(Actores, id, cambios);
      await audit(db, actor.id, 'ACTUALIZAR_USUARIO', 'actor', id, {
        nombreCambiado: datos.nombre !== undefined,
        correoCambiado: datos.correo !== undefined,
        activo: datos.activo,
        rol: datos.rol,
        passwordCambiada: Boolean(datos.password),
      });
      return { id, actualizado: true };
    }));
  }

  @Delete(':id')
  @Roles('SUPERADMIN')
  async eliminar(@Param('id', ParseIntPipe) id: number, @CurrentActor() actor: Actor) {
    if (id === actor.id) throw new ConflictException('No puedes eliminar tu propio usuario en sesión.');
    try {
      return await this.db.transaction(async db => {
        const [actual] = await rows<{ id: number; rol: string }>(db, 'SELECT id, rol FROM actores WHERE id = ? FOR UPDATE', [id]);
        if (!actual) throw new NotFoundException('Usuario no encontrado.');
        await db.delete(Actores, id);
        await audit(db, actor.id, 'ELIMINAR_USUARIO', 'actor', id, { rolAnterior: actual.rol });
        return { id, eliminado: true };
      });
    } catch (error) {
      const code = error instanceof QueryFailedError ? (error.driverError as { code?: string })?.code : undefined;
      if (code === 'ER_ROW_IS_REFERENCED_2' || code === 'ER_ROW_IS_REFERENCED') {
        throw new ConflictException('Este usuario ya tiene registros históricos en el sistema; desactívalo en lugar de eliminarlo.');
      }
      throw error;
    }
  }
}
