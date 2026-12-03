import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { databaseOptions } from './database/options';
import { Public, SessionGuard, CurrentActor } from './modules/acceso/session';
import type { Actor } from './modules/acceso/session';
import { ClientesModule } from './modules/clientes/clientes.module';
import { LogisticaModule } from './modules/logistica/logistica.module';
import { OrdenesModule } from './modules/ordenes/ordenes.module';
import { DespachoModule } from './modules/despacho/despacho.module';
import { ProduccionModule } from './modules/produccion/produccion.module';
import { DocumentosModule } from './modules/documentos/documentos.module';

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

@Controller('sesion')
class SesionController {
  @Get()
  consultar(@CurrentActor() actor: Actor) { return actor; }
}


@Module({
  imports: [
    TypeOrmModule.forRootAsync({ useFactory: () => ({ ...databaseOptions(true), retryAttempts: 1 }) }),
    ClientesModule, LogisticaModule, OrdenesModule, DespachoModule, ProduccionModule, DocumentosModule,
  ],
  controllers: [SaludController, SesionController],
  providers: [{ provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
