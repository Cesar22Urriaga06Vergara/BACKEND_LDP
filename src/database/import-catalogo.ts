import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import db from './data-source';
import { Clientes } from '../modules/clientes/clientes.entity';
import { Subclientes } from '../modules/clientes/subclientes.entity';
import { Segmentos } from '../modules/clientes/segmentos.entity';
import { ClientesSegmentos } from '../modules/clientes/clientes_segmentos.entity';

const identity = z.object({ clave: z.string().regex(/^[a-f0-9]{64}$/), nombre: z.string().min(1).max(200) });
const catalogo = z.object({
  version: z.literal(1),
  clientes: z.array(identity.extend({
    nit: z.string().regex(/^\d{5,15}(?:-\d)?$/).nullable(),
    segmentos: z.array(z.string().min(1).max(40)), subclientes: z.array(identity),
  })).nonempty(),
});

async function main() {
  const archivo = process.argv[2];
  if (!archivo) throw new Error('Indica la ruta al catálogo operativo JSON');
  const { clientes } = catalogo.parse(JSON.parse(await readFile(archivo, 'utf8')));
  await db.initialize();
  try {
    await db.transaction(async manager => {
      const matrices = manager.getRepository(Clientes);
      const subs = manager.getRepository(Subclientes);
      const segmentos = manager.getRepository(Segmentos);
      const enlaces = manager.getRepository(ClientesSegmentos);
      const codigos = [...new Set(clientes.flatMap(cliente => cliente.segmentos))];
      if (codigos.length) await segmentos.upsert(codigos.map(codigo => ({ codigo })), ['codigo']);
      const ids = new Map((await segmentos.find()).map(s => [s.codigo, s.id]));
      for (const { clave, nombre, nit, segmentos: codigos, subclientes } of clientes) {
        await matrices.upsert({ clave, nombre, nit }, ['clave']);
        const { id } = await matrices.findOneByOrFail({ clave });
        if (subclientes.length) {
          await subs.upsert(subclientes.map(s => ({ cliente_id: id, ...s })), ['cliente_id', 'clave']);
        }
        if (codigos.length) {
          await enlaces.upsert(codigos.map(codigo => ({ cliente_id: id, segmento_id: ids.get(codigo) })), ['cliente_id', 'segmento_id']);
        }
      }
    });
    process.stdout.write(`Catálogo procesado: ${clientes.length} matrices\n`);
  } finally {
    await db.destroy();
  }
}
void main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.message : 'Falló la importación') + '\n');
  process.exitCode = 1;
});
