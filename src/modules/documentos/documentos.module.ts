import { Module } from '@nestjs/common';
import { DocumentosController } from './documentos.controller';

import { VersionesController } from './versiones.controller';

@Module({ controllers: [DocumentosController, VersionesController] })
export class DocumentosModule {}
