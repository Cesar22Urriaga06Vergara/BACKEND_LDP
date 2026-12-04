import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { Actores } from './actores.entity';

export const roles = ['SUPERADMIN', 'GERENTE', 'FISICO', 'RUTAS', 'PLANTA', 'COMERCIAL', 'CALIDAD'] as const;
export type Role = typeof roles[number];
export interface Actor { id: number; nombre: string; rol: Role; admin?: boolean }
interface Request { headers: { authorization?: string }; actor: Actor }

export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<Request>().actor,
);
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const key = Buffer.from(keyHex, 'hex');
  return derived.length === key.length && timingSafeEqual(derived, key);
}

const sesionesActivas = new Map<string, Actor>();

function equalSecret(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export async function loginUsuario(db: DataSource, correo: string, password: string): Promise<{ token: string; actor: Actor }> {
  const email = correo.trim().toLowerCase();
  const repo = db.getRepository(Actores);

  // 1. Validar Superadministrador configurado en .env
  const expectedEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const expectedPass = process.env.ADMIN_PASSWORD;
  if (expectedEmail && expectedPass && equalSecret(email, expectedEmail) && equalSecret(password, expectedPass)) {
    let actor = await repo.findOne({ select: ['id', 'nombre', 'rol'], where: { nombre: 'Superadministrador', activo: true } }) as Actor | null;
    if (!actor) {
      const insert = await repo.insert({
        nombre: 'Superadministrador',
        rol: 'SUPERADMIN',
        token_hash: tokenHash(randomBytes(32).toString('base64url')),
        activo: true,
      });
      actor = { id: Number(insert.identifiers[0].id), nombre: 'Superadministrador', rol: 'SUPERADMIN' };
    }
    const token = randomBytes(32).toString('base64url');
    const sessionActor: Actor = { ...actor, rol: 'SUPERADMIN', admin: true };
    sesionesActivas.set(tokenHash(token), sessionActor);
    return { token, actor: sessionActor };
  }

  // 2. Validar usuario registrado en tabla actores
  const user = await repo.findOne({
    select: ['id', 'nombre', 'rol', 'password_hash', 'activo'],
    where: { correo: email, activo: true },
  });
  if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
    throw new UnauthorizedException('Correo o contraseña incorrectos.');
  }
  const token = randomBytes(32).toString('base64url');
  const sessionActor: Actor = { id: user.id, nombre: user.nombre, rol: user.rol, admin: user.rol === 'SUPERADMIN' };
  sesionesActivas.set(tokenHash(token), sessionActor);
  return { token, actor: sessionActor };
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly db: DataSource, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>('public', [context.getHandler(), context.getClass()])) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException();
    const hash = tokenHash(token);
    const sessionActor = sesionesActivas.get(hash);
    let actor: Actor | null = sessionActor ?? null;
    if (!actor) {
      actor = await this.db.getRepository(Actores).findOne({
        select: ['id', 'nombre', 'rol'], where: { token_hash: hash, activo: true },
      }) as Actor | null;
    }
    if (!actor) throw new UnauthorizedException();
    const allowed = this.reflector.getAllAndOverride<Role[]>('roles', [context.getHandler(), context.getClass()]);
    if (allowed && actor.rol !== 'SUPERADMIN' && !allowed.includes(actor.rol)) throw new ForbiddenException();
    req.actor = actor;
    return true;
  }
}
