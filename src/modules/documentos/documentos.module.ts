import { Module } from '@nestjs/common';
import { DocumentosController } from './documentos.controller';

import { VersionesController } from './versiones.controller';
import { MotorFormatosController } from './motor-formatos.controller';

@Module({ controllers: [DocumentosController, VersionesController, MotorFormatosController] })
export class DocumentosModule {}
