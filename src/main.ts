import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { z } from 'zod';
import { AppModule } from './app.module';

async function bootstrap() {
  const config = z.object({
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    WEB_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  }).parse(process.env);
  const origins = config.WEB_ORIGIN.split(',').map(s => s.trim()).filter(Boolean);
  const esLocal = origins.every(o => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o));
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('json', { limit: '15mb' });
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: esLocal ? [...origins, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/] : origins,
  });
  app.enableShutdownHooks();
  await app.listen(config.PORT, config.HOST);
}
void bootstrap();
