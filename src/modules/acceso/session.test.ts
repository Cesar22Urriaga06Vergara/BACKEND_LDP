import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { Actor, Role, SessionGuard, tokenHash } from './session';

const VALID_TOKEN = 'A'.repeat(43);

function mockContext(headers: { authorization?: string } = {}): { ctx: ExecutionContext; req: { headers: { authorization?: string }; actor?: Actor } } {
  const req: { headers: { authorization?: string }; actor?: Actor } = { headers };
  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { ctx, req };
}

function mockGuard(options: { isPublic?: boolean; roles?: Role[]; actor?: Actor | null }) {
  const reflector = {
    getAllAndOverride: (key: string) => (key === 'public' ? options.isPublic : options.roles),
  } as unknown as Reflector;
  const db = {
    getRepository: () => ({ findOne: async () => options.actor ?? null }),
  } as unknown as DataSource;
  return new SessionGuard(db, reflector);
}

describe('SessionGuard', () => {
  it('permite rutas marcadas con @Public sin token', async () => {
    const guard = mockGuard({ isPublic: true });
    const { ctx } = mockContext();
    assert.equal(await guard.canActivate(ctx), true);
  });

  it('rechaza con 401 si falta token o no tiene formato válido', async () => {
    const guard = mockGuard({});
    await assert.rejects(() => guard.canActivate(mockContext().ctx), UnauthorizedException);
    await assert.rejects(() => guard.canActivate(mockContext({ authorization: 'Bearer corto' }).ctx), UnauthorizedException);
  });

  it('asigna actor y permite acceso cuando el rol coincide', async () => {
    const actor: Actor = { id: 1, nombre: 'Operador', rol: 'FISICO' };
    const guard = mockGuard({ roles: ['FISICO'], actor });
    const { ctx, req } = mockContext({ authorization: `Bearer ${VALID_TOKEN}` });
    assert.equal(await guard.canActivate(ctx), true);
    assert.deepEqual(req.actor, actor);
  });

  it('rechaza con 403 cuando el rol no está permitido', async () => {
    const actor: Actor = { id: 2, nombre: 'Planta', rol: 'PLANTA' };
    const guard = mockGuard({ roles: ['FISICO'], actor });
    const { ctx } = mockContext({ authorization: `Bearer ${VALID_TOKEN}` });
    await assert.rejects(() => guard.canActivate(ctx), ForbiddenException);
  });

  it('tokenHash genera SHA-256 hex determinístico de 64 caracteres', () => {
    const hash = tokenHash(VALID_TOKEN);
    assert.equal(hash.length, 64);
    assert.equal(hash, tokenHash(VALID_TOKEN));
  });
});
