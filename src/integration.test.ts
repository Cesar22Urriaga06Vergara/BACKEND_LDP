import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { AppModule } from './app.module';
import { tokenHash } from './modules/acceso/session';

config({ quiet: true });

const testDbName = process.env.TEST_DB_NAME?.trim();
const prodDbName = process.env.DB_NAME?.trim();

describe('Integración LDP en base aislada', () => {
  it('recorre el flujo operativo completo con permisos, versiones y emisión documental', async t => {
    if (!testDbName || testDbName === prodDbName) {
      t.skip('Define TEST_DB_NAME (distinto de DB_NAME) apuntando a una base aislada para ejecutar integración.');
      return;
    }

    process.env.DB_NAME = testDbName;
    process.env.DB_MIGRATE_ON_START = 'true';

    const app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');

    try {
      const url = await app.getUrl();
      const db = app.get(DataSource);

      // 1. Verificar /api/salud público
      const salud = await fetch(`${url}/api/salud`);
      assert.equal(salud.status, 200);
      assert.deepEqual(await salud.json(), { estado: 'ok' });

      // 2. Crear actores y cliente de prueba en la base aislada
      const sufijo = Date.now().toString();
      const tokens: Record<'FISICO' | 'RUTAS' | 'PLANTA' | 'CALIDAD', string> = {
        FISICO: randomBytes(32).toString('base64url'),
        RUTAS: randomBytes(32).toString('base64url'),
        PLANTA: randomBytes(32).toString('base64url'),
        CALIDAD: randomBytes(32).toString('base64url'),
      };
      for (const [rol, token] of Object.entries(tokens)) {
        await db.query(
          'INSERT INTO actores (nombre, rol, token_hash, activo) VALUES (?, ?, ?, 1)',
          [`Test ${rol} ${sufijo}`, rol, tokenHash(token)],
        );
      }
      const clienteRes: { insertId: number } = await db.query(
        'INSERT INTO clientes (clave_importacion, nombre) VALUES (?, ?)',
        [tokenHash(`cliente-${sufijo}`), `Cliente Test ${sufijo}`],
      );
      const clienteId = Number(clienteRes.insertId);

      const req = (rol: keyof typeof tokens, path: string, method = 'GET', body?: unknown) =>
        fetch(`${url}/api${path}`, {
          method,
          headers: { Authorization: `Bearer ${tokens[rol]}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });

      // 3. Recepción (FISICO OK, RUTAS 403)
      const payloadActa = {
        numero: `ACT-${sufijo.slice(-8)}`,
        cliente_id: clienteId,
        recibido_en: '2026-12-03T08:00:00-05:00',
        tipo_servicio: 'Esterilización',
        empaque: true,
        transporte: false,
        lineas: [{ producto: 'Dispositivo médico', lote: `L-${sufijo.slice(-5)}`, unidad: 'UND', recibida: '10', cajas_recibidas: 2 }],
      };
      assert.equal((await req('RUTAS', '/actas', 'POST', payloadActa)).status, 403);
      const actaRes = await req('FISICO', '/actas', 'POST', payloadActa);
      assert.equal(actaRes.status, 201);
      const actaCreada = (await actaRes.json()) as { id: number; version: number };

      // Consultar expediente para obtener linea_id
      const expRes = await req('FISICO', `/actas/${actaCreada.id}`);
      const exp = (await expRes.json()) as { version: number; lineas: { id: number }[] };
      const lineaId = exp.lineas[0].id;

      // 4. Orden en borrador (412 con versión obsoleta, 201 con versión actual)
      assert.equal((await req('FISICO', `/actas/${actaCreada.id}/orden`, 'POST', { metodo: 'GAS', version: 999 })).status, 412);
      const ordenRes = await req('FISICO', `/actas/${actaCreada.id}/orden`, 'POST', { metodo: 'GAS', version: exp.version });
      assert.equal(ordenRes.status, 201);

      // 5. Compromiso (FISICO 403, RUTAS 200)
      const compPayload = { salida_prevista: '2026-12-03', entrega_prevista: '2026-12-04', version: 0 };
      assert.equal((await req('FISICO', `/actas/${actaCreada.id}/compromiso`, 'PUT', compPayload)).status, 403);
      assert.equal((await req('RUTAS', `/actas/${actaCreada.id}/compromiso`, 'PUT', compPayload)).status, 200);

      // 6. Avance de planta
      assert.equal(
        (await req('PLANTA', `/actas/${actaCreada.id}/lineas/${lineaId}/avance`, 'PUT', { esterilizada: '10', alistada: '10', version: 0 })).status,
        200,
      );

      // 7. Movimientos físicos hasta ENTREGADA
      const exp2 = (await (await req('FISICO', `/actas/${actaCreada.id}`)).json()) as { version: number };
      let version = exp2.version;
      for (const mov of [
        { tipo: 'INGRESO_DESPACHO', cantidad: '10', cajas: 2 },
        { tipo: 'SALIDA_DESPACHO', cantidad: '10', cajas: 2 },
        { tipo: 'ENTREGA', cantidad: '10', cajas: 2, contraparte: 'Recepción Cliente' },
      ]) {
        const r = await req('FISICO', `/actas/${actaCreada.id}/lineas/${lineaId}/movimientos`, 'POST', { ...mov, version });
        assert.equal(r.status, 201);
        version += 1;
      }
      const expFinal = (await (await req('FISICO', `/actas/${actaCreada.id}`)).json()) as { estado: string };
      assert.equal(expFinal.estado, 'ENTREGADA');

      // 8. Calidad publica formato R-ES-02 y FISICO emite documento congelado
      const fmtRes = await req('CALIDAD', '/calidad/formatos', 'POST', {
        codigo_formato: 'R-ES-02',
        version: `v03.${sufijo.slice(-4)}`,
        fecha_vigencia: '2024-10-15',
        activo: true,
        observaciones_cambio: 'Prueba integración',
      });
      assert.equal(fmtRes.status, 201);
      const estadoDoc = (await (await req('FISICO', `/actas/${actaCreada.id}/documentos/R-ES-02/estado`)).json()) as {
        formato: { id: number }; siguiente: string | null;
      };
      const numOrden = estadoDoc.siguiente ?? '10001';
      const emitRes = await req('FISICO', `/actas/${actaCreada.id}/documentos/R-ES-02/emitir`, 'POST', {
        formato_id: estadoDoc.formato.id,
        numero: numOrden,
      });
      assert.equal(emitRes.status, 201);

      // 9. Descargar PDF emitido y verificar cabecera %PDF-
      const pdfRes = await req('FISICO', `/actas/${actaCreada.id}/documentos/R-ES-02?formato=pdf&papel=carta&vista=0`);
      assert.equal(pdfRes.status, 200);
      const pdfBytes = new Uint8Array(await pdfRes.arrayBuffer());
      assert.equal(Buffer.from(pdfBytes.slice(0, 5)).toString('ascii'), '%PDF-');
    } finally {
      await app.close();
    }
  });
});
