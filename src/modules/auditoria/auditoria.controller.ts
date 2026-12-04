import { Controller, Get, Query } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { pagination, rows } from '../../http';
import { Roles } from '../acceso/session';

@Controller('auditoria')
export class AuditoriaController {
  constructor(private readonly db: DataSource) {}

  @Get()
  @Roles('SUPERADMIN', 'GERENTE')
  listar(@Query() query: Record<string, unknown>) {
    const { limit, offset } = pagination(query, 100);
    const accion = typeof query.accion === 'string' ? query.accion.trim() : '';
    const params: (string | number)[] = [];
    const where = accion ? 'WHERE a.accion = ?' : '';
    if (accion) params.push(accion);
    params.push(limit, offset);

    return rows(this.db.manager, `
      SELECT a.id, a.accion, a.agregado, a.agregado_id, a.ocurrido_en, a.correlacion, a.datos,
             ac.nombre AS actor, ac.rol AS actor_rol
      FROM auditoria a
      JOIN actores ac ON ac.id = a.actor_id
      ${where}
      ORDER BY a.id DESC
      LIMIT ? OFFSET ?`, params);
  }
}
