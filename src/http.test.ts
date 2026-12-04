import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BadRequestException, ConflictException, PreconditionFailedException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { z } from 'zod';
import { integrity, pagination, parse, quantity, requireVersion } from './http';

describe('http helpers', () => {
  it('pagination aplica valores por defecto y rechaza fuera de rango', () => {
    assert.deepEqual(pagination({}), { limit: 50, offset: 0 });
    assert.deepEqual(pagination({ limit: '25', offset: '50' }), { limit: 25, offset: 50 });
    assert.throws(() => pagination({ limit: '201' }), BadRequestException);
    assert.throws(() => pagination({ offset: '-1' }), BadRequestException);
  });
  it('parse valida esquemas válidos y rechaza inválidos con 400', () => {
    const schema = z.strictObject({ cantidad: quantity });
    assert.deepEqual(parse(schema, { cantidad: '12.500' }), { cantidad: '12.500' });
    assert.throws(() => parse(schema, { cantidad: '12.5001' }), BadRequestException);
    assert.throws(() => parse(schema, { cantidad: '10', extra: true }), BadRequestException);
  });

  it('requireVersion permite coincidencia exacta y lanza 412 si difiere', () => {
    assert.doesNotThrow(() => requireVersion(3, 3));
    assert.throws(() => requireVersion(4, 3), PreconditionFailedException);
  });

  it('integrity traduce ER_DUP_ENTRY y ER_NO_REFERENCED_ROW_2 a 409', async () => {
    const dup = Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });
    const fk = Object.assign(new Error('fk'), { code: 'ER_NO_REFERENCED_ROW_2' });
    await assert.rejects(
      () => integrity(async () => { throw new QueryFailedError('INSERT', [], dup); }),
      ConflictException,
    );
    await assert.rejects(
      () => integrity(async () => { throw new QueryFailedError('INSERT', [], fk); }),
      ConflictException,
    );
  });
});
