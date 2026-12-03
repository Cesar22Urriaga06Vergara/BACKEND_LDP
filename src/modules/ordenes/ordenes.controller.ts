import { Body, Controller, Param, ParseIntPipe, Post } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { id, integrity, notes, parse, requireVersion } from '../../http';
import { CurrentActor, Roles } from '../acceso/session';
import type { Actor } from '../acceso/session';
import { audit } from '../auditoria/audit';
import { exigirEstado, lockActa } from '../logistica/expediente';
import { Actas } from '../logistica/actas.entity';
import { Ordenes } from './ordenes.entity';

const orden = z.strictObject({ metodo: z.enum(['GAS', 'VAPOR']), observaciones: notes, version: id });

@Controller('actas/:acta/orden')
export class OrdenesController {
  constructor(private readonly db: DataSource) {}

  @Post()
  @Roles('FISICO')
  crear(@Param('acta', ParseIntPipe) actaId: number, @Body() body: unknown, @CurrentActor() actor: Actor) {
    const { version, ...datos } = parse(orden, body);
    return integrity(() => this.db.transaction(async db => {
      const acta = await lockActa(db, actaId);
      requireVersion(acta.version, version);
      exigirEstado(acta, 'RECIBIDA');
      const insert = await db.insert(Ordenes, { ...datos, acta_id: actaId, creado_por: actor.id, creado_en: new Date() });
      await db.update(Actas, actaId, { estado: 'EN_PLANTA', version: version + 1 });
      await audit(db, actor.id, 'TRANSFERIR_A_PLANTA', 'acta', actaId, { ordenId: Number(insert.identifiers[0].id), version: version + 1 });
      return { id: Number(insert.identifiers[0].id), versionActa: version + 1 };
    }));
  }
}
