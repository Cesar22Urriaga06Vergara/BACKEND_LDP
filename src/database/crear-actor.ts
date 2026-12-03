import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import db from './data-source';
import { Actores } from '../modules/acceso/actores.entity';
import { roles, tokenHash } from '../modules/acceso/session';

async function main() {
  const [rol, nombre] = z.tuple([z.enum(roles), z.string().trim().min(1).max(160)]).parse(process.argv.slice(2));
  await db.initialize();
  try {
    const token = randomBytes(32).toString('base64url');
    await db.getRepository(Actores).insert({ rol, nombre, token_hash: tokenHash(token) });
    process.stdout.write(token + '\n');
  } finally {
    await db.destroy();
  }
}
void main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.message : 'No se pudo crear el actor') + '\n');
  process.exitCode = 1;
});
