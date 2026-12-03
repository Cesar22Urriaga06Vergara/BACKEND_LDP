import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { one, rows } from '../../http';

@Controller('clientes')
export class ClientesController {
  constructor(private readonly db: DataSource) {}

  @Get()
  listar(@Query('q') query?: string) {
    const term = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    return rows(this.db.manager,
      'SELECT id, nombre, nit FROM clientes WHERE INSTR(nombre, ?) > 0 OR ? = \'\' ORDER BY nombre, id LIMIT 50', [term, term]);
  }

  @Get(':id')
  async consultar(@Param('id', ParseIntPipe) id: number) {
    const cliente = await one<object>(this.db.manager, 'SELECT id, nombre, nit FROM clientes WHERE id = ?', [id]);
    const [subclientes, contratos, segmentos] = await Promise.all([
      rows(this.db.manager, 'SELECT id, nombre FROM subclientes WHERE cliente_id = ? ORDER BY nombre', [id]),
      rows(this.db.manager, 'SELECT id, codigo, descripcion FROM contratos WHERE cliente_id = ? ORDER BY codigo', [id]),
      rows(this.db.manager, 'SELECT s.codigo FROM clientes_segmentos cs JOIN segmentos s ON s.id = cs.segmento_id WHERE cs.cliente_id = ? ORDER BY s.codigo', [id]),
    ]);
    return { ...cliente, subclientes, contratos, segmentos };
  }
}
