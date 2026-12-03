import { Module } from '@nestjs/common';
import { DespachoController } from './despacho.controller';

@Module({ controllers: [DespachoController] })
export class DespachoModule {}
