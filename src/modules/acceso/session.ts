import { createHash } from 'node:crypto';
import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { Actores } from './actores.entity';

export const roles = ['FISICO', 'RUTAS', 'PLANTA', 'CALIDAD'] as const;
export type Role = typeof roles[number];
export interface Actor { id: number; nombre: string; rol: Role }
interface Request { headers: { authorization?: string }; actor: Actor }

export const Public = () => SetMetadata('public', true);
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<Request>().actor,
);
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly db: DataSource, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>('public', [context.getHandler(), context.getClass()])) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException();
    const actor = await this.db.getRepository(Actores).findOne({
      select: ['id', 'nombre', 'rol'], where: { token_hash: tokenHash(token), activo: true },
    }) as Actor | null;
    if (!actor) throw new UnauthorizedException();
    const allowed = this.reflector.getAllAndOverride<Role[]>('roles', [context.getHandler(), context.getClass()]);
    if (allowed && !allowed.includes(actor.rol)) throw new ForbiddenException();
    req.actor = actor;
    return true;
  }
}
