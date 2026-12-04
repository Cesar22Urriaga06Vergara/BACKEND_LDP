import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderHtmlDocumento } from './plantillas';
import type { Tabla } from './formato';

const tablasMuestra: Tabla[] = [
  { columnas: ['Identificación', 'Registro'], filas: [['Consecutivo', 'AS-100'], ['Cliente', 'Lab <Prueba> & Co']] },
  { encabezado: 'DETALLE', columnas: ['Producto', 'Cantidad'], filas: [['Jeringas', 12.5], ['Total UND', 12.5]] },
];

describe('plantillas HTML AS/OS', () => {
  it('renderiza R-LG-04 en carta con escape HTML y marca VISTA PREVIA', async () => {
    const html = await renderHtmlDocumento('R-LG-04', tablasMuestra, 'carta', { version: '03', vigencia: '18/11/2024', borrador: true });
    assert.match(html, /ACTA DE SERVICIO/i);
    assert.match(html, /R-LG-04/);
    assert.match(html, /Lab &lt;Prueba&gt; &amp; Co/);
    assert.match(html, /VISTA PREVIA/);
    assert.match(html, /size:\s*Letter portrait/);
    assert.match(html, /DESCRIPCIÓN DEL SERVICIO/);
    assert.match(html, /ENTREGA PRODUCTO ESTÉRIL/);
  });

  it('renderiza R-ES-02 en media carta oficial sin marca de agua', async () => {
    const html = await renderHtmlDocumento('R-ES-02', tablasMuestra, 'media-carta', { version: '03', vigencia: '15/10/2024', borrador: false });
    assert.match(html, /ORDEN DE SERVICIO DE ESTERILIZACI/i);
    assert.match(html, /R-ES-02/);
    assert.match(html, /DOCUMENTO OFICIAL CONTROLADO/);
    assert.doesNotMatch(html, /class="watermark-preview"/);
    assert.match(html, /size:\s*8\.5in 5\.5in/);
    assert.match(html, /ESTERILIZACIÓN CON:/);
    assert.match(html, /VERIFICADA RECEPCIÓN/);
  });
});
