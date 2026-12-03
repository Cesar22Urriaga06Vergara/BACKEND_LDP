import { config } from 'dotenv';
import type { DataSourceOptions } from 'typeorm';
import { z } from 'zod';
import { Inicio1700000000000 } from './1700000000000-inicio';
import { Emision1700000001000 } from './1700000001000-emision';
import { entities } from './entities';

config({ quiet: true });

const databaseEnv = z.object({
  DB_TYPE: z.enum(['mariadb', 'mysql']).default('mariadb'),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().regex(/^[a-zA-Z0-9_]+$/),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_MIGRATE_ON_START: z.enum(['true', 'false']).default('true'),
});

export function databaseOptions(autoMigrate = false): DataSourceOptions {
  const env = databaseEnv.parse(process.env);
  return {
    type: env.DB_TYPE, host: env.DB_HOST, port: env.DB_PORT, database: env.DB_NAME,
    username: env.DB_USER, password: env.DB_PASSWORD, charset: 'utf8mb4', timezone: 'Z',
    entities, migrations: [Inicio1700000000000, Emision1700000001000], migrationsTableName: 'ldp_migraciones',
    synchronize: false, migrationsTransactionMode: 'none',
    migrationsRun: autoMigrate && env.DB_MIGRATE_ON_START === 'true',
  };
}
