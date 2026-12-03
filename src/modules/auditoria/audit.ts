import { randomUUID } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { Auditoria } from './auditoria.entity';

export async function audit(manager: EntityManager, actorId: number, accion: string, agregado: string, id: number, datos: object) {
  await manager.insert(Auditoria, {
    actor_id: actorId, accion, agregado, agregado_id: id,
    ocurrido_en: new Date(), correlacion: randomUUID(), datos,
  });
}
