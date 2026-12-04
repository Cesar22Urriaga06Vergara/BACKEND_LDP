import { Body, Controller, Param, ParseIntPipe, Post } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { id, integrity, notes, parse, requireVersion, text } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { exigirEstado, exigirRequiereOrden, lockActa } from '../logistica/expediente';
import { Actas } from '../logistica/actas.entity';
import { Ordenes } from './ordenes.entity';

const orden = z.strictObject({
  numero: text(40).optional(),
  metodo: z.enum(['GAS', 'VAPOR']),
  observaciones: notes,
  version: id,
});

@Controller('actas/:acta/orden')
export class OrdenesController {
  constructor(private readonly db: DataSource) {}

  @Post()
  @Roles('RUTAS')
  crear(@Param('acta', ParseIntPipe) actaId: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const { version, ...datos } = parse(orden, body);
    return integrity(() => this.db.transaction(async db => {
      const acta = await lockActa(db, actaId);
      exigirRequiereOrden(acta);
      requireVersion(acta.version, version);
      exigirEstado(acta, 'RECIBIDA');
      const insert = await db.insert(Ordenes, {
        ...datos, numero: datos.numero ?? null, acta_id: actaId, creado_por: actor.id, creado_en: new Date(),
      });
      await db.update(Actas, actaId, { version: version + 1 });
      await audit(db, actor.id, 'CREAR_ORDEN', 'acta', actaId, {
        ordenId: Number(insert.identifiers[0].id), numero: datos.numero ?? null, version: version + 1,
      });
      return { id: Number(insert.identifiers[0].id), numero: datos.numero ?? null, versionActa: version + 1 };
    }));
  }
}
