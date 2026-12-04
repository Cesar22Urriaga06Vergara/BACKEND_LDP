import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { databaseOptions } from './database/options';
import { parse } from './http';
import { AccesoModule } from './modules/acceso/acceso.module';
import { loginUsuario, Public, SessionGuard, CurrentActor } from './modules/acceso/session';
import type { Actor } from './modules/acceso/session';
import { ClientesModule } from './modules/clientes/clientes.module';
import { LogisticaModule } from './modules/logistica/logistica.module';
import { OrdenesModule } from './modules/ordenes/ordenes.module';
import { DespachoModule } from './modules/despacho/despacho.module';
import { ProduccionModule } from './modules/produccion/produccion.module';
import { DocumentosModule } from './modules/documentos/documentos.module';
import { AuditoriaModule } from './modules/auditoria/auditoria.module';

@Public()
@Controller('salud')
class SaludController {
  constructor(private readonly db: DataSource) {}
  @Get()
  async consultar() {
    await this.db.query('SELECT 1');
    return { estado: 'ok' };
  }
}

const loginSchema = z.strictObject({ correo: z.email(), password: z.string().min(1) });

@Controller('sesion')
class SesionController {
  constructor(private readonly db: DataSource) {}
  @Get()
  consultar(@CurrentActor() actor: Actor) { return actor; }

  @Public()
  @Post('login')
  login(@Body() body: unknown) {
    const { correo, password } = parse(loginSchema, body);
    return loginUsuario(this.db, correo, password);
  }
}


@Module({
  imports: [
    TypeOrmModule.forRootAsync({ useFactory: () => ({ ...databaseOptions(true), retryAttempts: 1 }) }),
    AccesoModule, ClientesModule, LogisticaModule, OrdenesModule, DespachoModule, ProduccionModule, DocumentosModule, AuditoriaModule,
  ],
  controllers: [SaludController, SesionController],
  providers: [{ provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
