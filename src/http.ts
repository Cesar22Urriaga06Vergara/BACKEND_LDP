import { BadRequestException, ConflictException, NotFoundException, PreconditionFailedException } from '@nestjs/common';
import { EntityManager, QueryFailedError } from 'typeorm';
import { z } from 'zod';

export const id = z.number().int().min(1).max(4294967295);
export const count = z.number().int().min(0).max(4294967295);
export const quantity = z.string().regex(/^\d{1,10}(\.\d{1,3})?$/);
export const notes = z.string().trim().max(4000).optional();
export const text = (max: number) => z.string().trim().min(1).max(max);

export function pagination(query: Record<string, unknown>, defaultLimit = 50) {
  return parse(z.object({
    limit: z.coerce.number().int().min(1).max(200).default(defaultLimit),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
  }), query);
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException(result.error.issues.map(i => ({ campo: i.path.join('.'), detalle: i.message })));
  return result.data;
}

export async function rows<T>(db: EntityManager, sql: string, params: (string | number | null)[] = []): Promise<T[]> {
  return db.query(sql, params) as Promise<T[]>;
}

export async function one<T>(db: EntityManager, sql: string, params: (string | number | null)[]): Promise<T> {
  const [row] = await rows<T>(db, sql, params);
  if (!row) throw new NotFoundException();
  return row;
}

export function requireVersion(current: number, expected: number) {
  if (current !== expected) throw new PreconditionFailedException('La versión cambió. Actualiza los datos y reintenta.');
}

export async function integrity<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof QueryFailedError) {
      const code: unknown = Reflect.get(error.driverError, 'code');
      if (code === 'ER_DUP_ENTRY' || code === 'ER_NO_REFERENCED_ROW_2') {
        throw new ConflictException('Consecutivo repetido o referencia incompatible.');
      }
    }
    throw error;
  }
}
