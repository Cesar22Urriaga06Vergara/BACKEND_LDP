import { Module } from '@nestjs/common';
import { OrdenesController } from './ordenes.controller';

@Module({ controllers: [OrdenesController] })
export class OrdenesModule {}
