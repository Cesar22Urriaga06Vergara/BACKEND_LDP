import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Formato, Tabla } from './formato';

export type Papel = 'carta' | 'media-carta';
export interface InfoDocumento { version: string; vigencia: string; borrador: boolean }

const activos = resolve(__dirname, '../../../assets');
const numeric = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 });

export function escapeHtml(value: string | number): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function dataUri(filename: string): Promise<string> {
  try {
    const buf = await readFile(resolve(activos, filename));
    const ext = filename.split('.').pop()?.toLowerCase() ?? 'png';
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

function fmtCell(value: string | number | undefined): string {
  if (value === undefined || value === '') return '';
  return typeof value === 'number' ? numeric.format(value) : escapeHtml(value);
}

function kvMap(tabla?: Tabla): Map<string, string> {
  const map = new Map<string, string>();
  if (!tabla) return map;
  for (const fila of tabla.filas) {
    if (fila.length >= 2) map.set(String(fila[0]), String(fila[1] ?? ''));
  }
  return map;
}

function splitDateTime(raw: string): { fecha: string; hora: string } {
  const clean = raw.trim();
  if (!clean) return { fecha: '', hora: '' };
  const idx = clean.indexOf(',');
  if (idx >= 0) return { fecha: clean.slice(0, idx).trim(), hora: clean.slice(idx + 1).trim() };
  const parts = clean.split(/\s+/);
  return { fecha: parts[0] ?? '', hora: parts.slice(1).join(' ') };
}

function renderActaServicioHtml(
  tablas: Tabla[],
  papel: Papel,
  info: InfoDocumento,
  assets: { logo: string; icontec: string; sello: string },
): string {
  const idMap = kvMap(tablas[0]);
  const itemsTabla = tablas[1];
  const entregaMap = kvMap(tablas[2]);
  const firmasFila = tablas[3]?.filas[0] ?? ['', '', '', ''];

  const consecutivo = idMap.get('Consecutivo') ?? '';
  const cliente = idMap.get('Cliente / NIT') ?? idMap.get('Cliente') ?? '';
  const tipoServicio = idMap.get('Tipo de servicio') ?? '';
  const serviciosRaw = (idMap.get('Esterilización / empaque / transporte') ?? '').split('/').map(s => s.trim().toUpperCase());
  const aplicaEst = serviciosRaw[0] || 'APLICA';
  const aplicaEmp = serviciosRaw[1] || 'NO APLICA';
  const aplicaTrans = serviciosRaw[2] || 'NO APLICA';
  const recepcion = splitDateTime(idMap.get('Recepción (fecha y hora)') ?? '');
  const recibidoPorSterinova = idMap.get('Recibido por Sterinova') ?? '';

  const entrega = splitDateTime(entregaMap.get('Última entrega (fecha y hora)') ?? '');
  const obsRecepcion = entregaMap.get('Observaciones de recepción') ?? '';
  const obsCliente = entregaMap.get('Observaciones de entrega / cliente') ?? '';

  const entregadoPorCliente = String(firmasFila[0] ?? '');
  const recibidoSterinovaFirma = String(firmasFila[1] ?? recibidoPorSterinova);
  const entregadoPorSterinova = String(firmasFila[2] ?? '');
  const recibidoPorCliente = String(firmasFila[3] ?? '');

  const rawRows = itemsTabla?.filas ?? [];
  const totalRow = rawRows.find(r => String(r[0]).startsWith('Total'));
  const productRows = rawRows.filter(r => !String(r[0]).startsWith('Total'));
  const totalCajasRec = totalRow ? fmtCell(totalRow[3]) : '0';
  const totalCajasEnt = totalRow ? fmtCell(totalRow[5]) : '0';

  const minRows = papel === 'carta' ? 14 : 6;
  const paddedRows: (string | number)[][] = [...productRows];
  while (paddedRows.length < minRows) paddedRows.push(['', '', '', '', '', '', '', '', '']);

  const rowsHtml = paddedRows.map(r => `      <tr>
        <td>${fmtCell(r[0])}</td>
        <td>${fmtCell(r[1])}</td>
        <td>${fmtCell(r[2])}</td>
        <td>${fmtCell(r[3])}</td>
        <td>${fmtCell(r[4])}</td>
        <td>${fmtCell(r[5])}</td>
        <td>${fmtCell(r[6])}</td>
        <td class="money">${fmtCell(r[7])}</td>
        <td class="money">${fmtCell(r[8])}</td>
      </tr>`).join('\n');

  const esMedia = papel === 'media-carta';
  const pageSize = esMedia ? '8.5in 5.5in' : 'Letter portrait';
  const pageMargin = esMedia ? '6mm' : '10mm';

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>R-LG-04 - Acta de Servicio ${escapeHtml(consecutivo)}</title>
<style>
@page { size: ${pageSize}; margin: ${pageMargin}; }
* { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
body { margin: 0; background: #fff; color: #111; font: ${esMedia ? '8px' : '9.5px'} Arial, Helvetica, sans-serif; }
main { width: 100%; background: #fff; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
th, td { border: 1px solid #222; padding: ${esMedia ? '2px 4px' : '4px 5px'}; vertical-align: middle; overflow-wrap: anywhere; }
thead { display: table-header-group; }
tr, .notes, .signatures, .delivery-row { break-inside: avoid; }
th, .label { background: #d9d9d9; font-weight: bold; }

/* Encabezado */
.header-table td { padding: ${esMedia ? '3px 5px' : '4px 6px'}; }
.logo { width: 27%; text-align: center; }
.logo img { display: block; width: 100%; max-height: ${esMedia ? '32px' : '46px'}; object-fit: contain; }
.title-cell h1 { margin: 0; font-size: ${esMedia ? '14px' : '18px'}; letter-spacing: 0.4px; text-align: center; }
.doc { width: 19%; text-align: center; font-size: ${esMedia ? '7.5px' : '9px'}; line-height: 1.3; background: #d9d9d9; padding: 0 !important; }
.doc .meta { padding: ${esMedia ? '2px 4px' : '4px 5px'}; font-weight: bold; }
.doc strong { display: block; border-top: 1px solid #222; padding: ${esMedia ? '3px 4px' : '5px 4px'}; background: #efefef; font-size: ${esMedia ? '12px' : '15px'}; letter-spacing: 0.5px; }

/* Bloque Cliente / Servicio / Recepción */
.reference-head { margin-top: 4px; text-align: center; }
.reference-head th { text-transform: uppercase; font-size: ${esMedia ? '7px' : '8.5px'}; }
.reference-head .aplica { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; }
.reference-head .separator td { background: #7f7f7f; height: ${esMedia ? '5px' : '9px'}; padding: 0; }

/* Tabla de Productos */
.items { margin-top: 0; border-top: 0; }
.items th { text-align: center; font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; padding: ${esMedia ? '2.5px 2px' : '4px 3px'}; }
.items .subth { font-size: ${esMedia ? '6.5px' : '8px'}; text-transform: none; }
.items td { height: ${esMedia ? '15px' : '21px'}; text-align: center; font-size: ${esMedia ? '7.5px' : '9px'}; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }
.items td:first-child { text-align: left; }
.items td.money { text-align: right; }

/* Bloque Transporte + Totales unificado */
.transport-summary { margin-top: 0; border-top: 0; }
.transport-summary th { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; text-align: center; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }
.transport-summary td { font-size: ${esMedia ? '7.5px' : '9px'}; text-align: center; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }
.transport-summary .side-title { font-size: ${esMedia ? '8px' : '9.5px'}; letter-spacing: 0.3px; }
.transport-summary .tot-label { text-align: right; font-size: ${esMedia ? '7px' : '8.5px'}; padding-right: 6px; background: #fff; font-weight: bold; }
.transport-summary .tot-val { height: ${esMedia ? '14px' : '19px'}; text-align: right; }
.transport-summary .tot-final th, .transport-summary .tot-final td { border-top: 1.5px solid #222; }

/* Observaciones */
.notes { border: 1px solid #222; border-top: 0; }
.notes-header { display: inline-block; min-width: 34%; background: #d9d9d9; border-right: 1px solid #222; border-bottom: 1px solid #222; padding: ${esMedia ? '2px 6px' : '3px 8px'}; font-size: ${esMedia ? '7.5px' : '9px'}; font-weight: bold; text-transform: uppercase; }
.notes .writing { padding: ${esMedia ? '3px 6px' : '6px 8px'}; min-height: ${esMedia ? '24px' : '52px'}; font-size: ${esMedia ? '7.5px' : '9.5px'}; white-space: pre-wrap; overflow-wrap: anywhere; }
.notes.delivery .writing { min-height: ${esMedia ? '26px' : '64px'}; }

/* Entrega Producto Estéril */
.delivery-row { margin-top: 0; border-top: 0; }
.delivery-row th { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; text-align: center; padding: ${esMedia ? '3px 3px' : '5px 4px'}; }
.delivery-row td { font-size: ${esMedia ? '7.5px' : '9.5px'}; text-align: center; height: ${esMedia ? '18px' : '24px'}; padding: ${esMedia ? '2px 3px' : '4px'}; }

/* Firmas */
.signatures { margin-top: 0; border-top: 0; text-align: center; }
.signatures th { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }
.signatures .sign { height: ${esMedia ? '24px' : '40px'}; vertical-align: bottom; padding-bottom: 3px; }
.signatures .person-name { font-size: ${esMedia ? '7px' : '8.5px'}; font-weight: normal; }
.signatures .role-foot th { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }

/* Pie institucional con sellos */
.doc-footer { margin-top: ${esMedia ? '4px' : '8px'}; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.seals { display: flex; align-items: center; gap: 10px; }
.seal { max-height: ${esMedia ? '20px' : '30px'}; object-fit: contain; }
.footer-note { font-size: ${esMedia ? '6.5px' : '7.5px'}; color: #444; text-align: right; }

.watermark-preview {
  position: fixed; top: 44%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg);
  border: 5px solid rgba(6, 72, 82, 0.16); color: rgba(6, 72, 82, 0.16);
  padding: 12px 32px; font-size: ${esMedia ? '36px' : '52px'}; font-weight: 900; letter-spacing: 5px;
  pointer-events: none; z-index: 9999; white-space: nowrap;
}
</style>
</head>
<body>
${info.borrador ? '<div class="watermark-preview">VISTA PREVIA</div>' : ''}
<main>
  <table class="header-table" aria-label="Control documental">
    <tr>
      <td class="logo">${assets.logo ? `<img src="${assets.logo}" alt="Sterinova">` : '<strong>STERINOVA</strong>'}</td>
      <td class="title-cell"><h1>ACTA DE SERVICIO</h1></td>
      <td class="doc">
        <div class="meta">R-LG-04<br>VERSION ${escapeHtml(info.version)}<br>${escapeHtml(info.vigencia)}</div>
        <strong>${escapeHtml(consecutivo)}</strong>
      </td>
    </tr>
  </table>

  <table class="reference-head" aria-label="Cliente, servicio y recepción de producto">
    <colgroup>
      <col style="width:24%"><col style="width:14%"><col style="width:9%">
      <col style="width:15%"><col style="width:11%"><col style="width:12%"><col style="width:15%">
    </colgroup>
    <tbody>
      <tr>
        <th scope="row">CLIENTE:</th>
        <td colspan="3"><strong>${escapeHtml(cliente)}</strong></td>
        <th colspan="2" scope="row">TIPO DE SERVICIO</th>
        <td><em>${escapeHtml(tipoServicio)}</em></td>
      </tr>
      <tr class="separator" aria-hidden="true"><td colspan="7"></td></tr>
      <tr>
        <th scope="row">DESCRIPCIÓN DEL SERVICIO:</th>
        <th scope="row">ESTERILIZACIÓN:</th><td class="aplica">${escapeHtml(aplicaEst)}</td>
        <th scope="row">EMPAQUE</th><td class="aplica">${escapeHtml(aplicaEmp)}</td>
        <th scope="row">TRANSPORTE</th><td class="aplica">${escapeHtml(aplicaTrans)}</td>
      </tr>
      <tr>
        <th scope="row">RECEPCIÓN DE PRODUCTO:</th>
        <th scope="row">FECHA</th><td><strong>${escapeHtml(recepcion.fecha)}</strong></td>
        <th scope="row">HORA</th><td><strong>${escapeHtml(recepcion.hora)}</strong></td>
        <th scope="row">RECIBIDO POR</th><td><strong>${escapeHtml(recibidoPorSterinova)}</strong></td>
      </tr>
    </tbody>
  </table>

  <table class="items acta-items" aria-label="Materiales del acta">
    <colgroup>
      <col style="width:26%"><col style="width:12%">
      <col style="width:8%"><col style="width:8%"><col style="width:8%"><col style="width:8%">
      <col style="width:5%"><col style="width:12%"><col style="width:13%">
    </colgroup>
    <thead>
      <tr>
        <th rowspan="2">DESCRIPCIÓN DEL PRODUCTO</th>
        <th rowspan="2">LOTE</th>
        <th colspan="4" scope="colgroup">CANTIDAD</th>
        <th rowspan="2">V°B</th>
        <th rowspan="2">VALOR UNITARIO</th>
        <th rowspan="2">VALOR TOTAL</th>
      </tr>
      <tr>
        <th scope="col" class="subth">Recibido</th>
        <th scope="col" class="subth">Cajas recibidas</th>
        <th scope="col" class="subth">Entregado</th>
        <th scope="col" class="subth">Cajas entregadas</th>
      </tr>
    </thead>
    <tbody>
${rowsHtml}
    </tbody>
  </table>

  <table class="transport-summary" aria-label="Transporte y liquidación manual">
    <colgroup>
      <col style="width:14%"><col style="width:15%"><col style="width:21%">
      <col style="width:15%"><col style="width:10%">
      <col style="width:12%"><col style="width:13%">
    </colgroup>
    <tbody>
      <tr>
        <th rowspan="4" class="side-title">TRANSPORTE</th>
        <th rowspan="2">RECIBIDO POR</th>
        <td rowspan="2">${escapeHtml(recibidoPorSterinova)}</td>
        <th rowspan="2">TOTAL CAJAS RECIBIDAS</th>
        <td rowspan="2"><strong>${totalCajasRec}</strong></td>
        <th class="tot-label">SUBTOTAL</th>
        <td class="tot-val"></td>
      </tr>
      <tr>
        <th class="tot-label">TRANSPORTE</th>
        <td class="tot-val"></td>
      </tr>
      <tr>
        <th rowspan="2">ENTREGADO POR</th>
        <td rowspan="2">${escapeHtml(entregadoPorSterinova)}</td>
        <th rowspan="2">TOTAL CAJAS ENTREGADAS</th>
        <td rowspan="2"><strong>${totalCajasEnt}</strong></td>
        <th class="tot-label">IVA</th>
        <td class="tot-val"></td>
      </tr>
      <tr class="tot-final">
        <th class="tot-label">TOTAL</th>
        <td class="tot-val"></td>
      </tr>
    </tbody>
  </table>

  <section class="notes reception">
    <div class="notes-header">OBSERVACIONES (RECEPCIÓN).</div>
    <div class="writing">${escapeHtml(obsRecepcion)}</div>
  </section>

  <table class="delivery-row" aria-label="Entrega producto estéril">
    <colgroup>
      <col style="width:24%"><col style="width:7%"><col style="width:11%">
      <col style="width:7%"><col style="width:9%">
      <col style="width:12%"><col style="width:11%">
      <col style="width:9%"><col style="width:10%">
    </colgroup>
    <tbody>
      <tr>
        <th>ENTREGA PRODUCTO ESTÉRIL:</th>
        <th>FECHA</th>
        <td>${escapeHtml(entrega.fecha)}</td>
        <th>HORA</th>
        <td>${escapeHtml(entrega.hora)}</td>
        <th>CERTIFICADO No:</th>
        <td></td>
        <th>FACTURA No</th>
        <td></td>
      </tr>
    </tbody>
  </table>

  <section class="notes delivery">
    <div class="notes-header">OBSERVACIONES CLIENTE</div>
    <div class="writing">${escapeHtml(obsCliente)}</div>
  </section>

  <table class="signatures" aria-label="Firmas">
    <colgroup>
      <col style="width:25%"><col style="width:25%"><col style="width:25%"><col style="width:25%">
    </colgroup>
    <thead>
      <tr>
        <th>ENTREGADO POR:</th>
        <th>RECIBIDO POR:</th>
        <th>ENTREGADO POR</th>
        <th>RECIBIDO POR</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="sign"><div class="person-name">${escapeHtml(entregadoPorCliente)}</div></td>
        <td class="sign"><div class="person-name">${escapeHtml(recibidoSterinovaFirma)}</div></td>
        <td class="sign"><div class="person-name">${escapeHtml(entregadoPorSterinova)}</div></td>
        <td class="sign"><div class="person-name">${escapeHtml(recibidoPorCliente)}</div></td>
      </tr>
      <tr class="role-foot">
        <th>CLIENTE</th>
        <th>STERINOVA</th>
        <th>STERINOVA</th>
        <th>CLIENTE</th>
      </tr>
    </tbody>
  </table>

  <footer class="doc-footer">
    <div class="seals">
      ${assets.icontec ? `<img class="seal" src="${assets.icontec}" alt="ICONTEC IQNet">` : ''}
      ${assets.sello ? `<img class="seal" src="${assets.sello}" alt="Aseguramiento de Calidad">` : ''}
    </div>
    <div class="footer-note">Sterinova S.A.S. · Sistema LDP · R-LG-04 v${escapeHtml(info.version)}</div>
  </footer>
</main>
</body>
</html>`;
}

function renderOrdenEsterilizacionHtml(
  tablas: Tabla[],
  papel: Papel,
  info: InfoDocumento,
  assets: { logo: string; icontec: string; sello: string },
): string {
  const idMap = kvMap(tablas[0]);
  const itemsTabla = tablas[1];
  const entregaMap = kvMap(tablas[2]);
  const firmasFila = tablas[3]?.filas[0] ?? ['', '', '', ''];

  const consecutivo = idMap.get('Consecutivo') ?? '';
  const actaOrden = idMap.get('Acta / orden') ?? '';
  const cliente = idMap.get('Cliente / NIT') ?? idMap.get('Cliente') ?? '';
  const subcliente = idMap.get('Subcliente / contrato') ?? '';
  const metodo = (idMap.get('Esterilización con') ?? '').trim().toUpperCase();
  const esGas = metodo === 'GAS' || metodo === 'ETO';
  const esVapor = metodo === 'VAPOR';
  const serviciosRaw = (idMap.get('Esterilización / empaque / transporte') ?? '').split('/').map(s => s.trim().toUpperCase());
  const aplicaEst = serviciosRaw[0] || 'APLICA';
  const aplicaEmp = serviciosRaw[1] || 'NO APLICA';
  const aplicaTrans = serviciosRaw[2] || 'NO APLICA';
  const volumen = idMap.get('Volumen') ?? '';
  const recepcion = splitDateTime(idMap.get('Recepción (fecha y hora)') ?? '');
  const recibidoPorSterinova = idMap.get('Recibido por Sterinova') ?? '';

  const entrega = splitDateTime(entregaMap.get('Última entrega (fecha y hora)') ?? '');
  const obsRecepcion = [entregaMap.get('Observaciones de recepción'), entregaMap.get('Observaciones de la orden')]
    .filter(Boolean)
    .join('\n');
  const obsCliente = entregaMap.get('Observaciones de entrega / cliente') ?? '';

  const entregadoPorCliente = String(firmasFila[0] ?? '');
  const recibidoSterinovaFirma = String(firmasFila[1] ?? recibidoPorSterinova);
  const entregadoPorSterinova = String(firmasFila[2] ?? '');
  const recibidoPorCliente = String(firmasFila[3] ?? '');

  const rawRows = itemsTabla?.filas ?? [];
  const totalRows = rawRows.filter(r => String(r[0]).startsWith('Total'));
  const productRows = rawRows.filter(r => !String(r[0]).startsWith('Total'));

  const minRows = papel === 'carta' ? 14 : 6;
  const paddedRows: (string | number)[][] = [...productRows];
  while (paddedRows.length < minRows) paddedRows.push(['', '', '', '', '', '']);

  const rowsHtml = paddedRows.map(r => `      <tr>
        <td>${fmtCell(r[0])}</td>
        <td>${fmtCell(r[1])}</td>
        <td>${fmtCell(r[2])}</td>
        <td>${fmtCell(r[3])}</td>
        <td class="money">${fmtCell(r[4])}</td>
        <td class="money">${fmtCell(r[5])}</td>
      </tr>`).join('\n');

  const totalsHtml = totalRows.map(r => `      <tr class="tot-row">
        <td><strong>${fmtCell(r[0])}</strong></td>
        <td><strong>${fmtCell(r[1])}</strong></td>
        <td><strong>${fmtCell(r[2])}</strong></td>
        <td><strong>${fmtCell(r[3])}</strong></td>
        <td class="money"></td>
        <td class="money"></td>
      </tr>`).join('\n');

  const esMedia = papel === 'media-carta';
  const pageSize = esMedia ? '8.5in 5.5in' : 'Letter portrait';
  const pageMargin = esMedia ? '6mm' : '10mm';

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>R-ES-02 - Orden de Servicio de Esterilización ${escapeHtml(consecutivo)}</title>
<style>
@page { size: ${pageSize}; margin: ${pageMargin}; }
* { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
body { margin: 0; background: #fff; color: #111; font: ${esMedia ? '8px' : '9.5px'} Arial, Helvetica, sans-serif; }
main { width: 100%; background: #fff; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
th, td { border: 1px solid #222; padding: ${esMedia ? '2px 4px' : '4px 5px'}; vertical-align: middle; overflow-wrap: anywhere; }
thead { display: table-header-group; }
tr, .notes, .signatures, .delivery-row { break-inside: avoid; }
th, .label { background: #d9d9d9; font-weight: bold; }

.header-table td { padding: ${esMedia ? '3px 5px' : '4px 6px'}; }
.logo { width: 26%; text-align: center; }
.logo img { display: block; width: 100%; max-height: ${esMedia ? '32px' : '46px'}; object-fit: contain; }
.title-cell h1 { margin: 0; font-size: ${esMedia ? '12.5px' : '16px'}; letter-spacing: 0.3px; text-align: center; }
.title-cell .sub { margin-top: 2px; font-size: ${esMedia ? '7px' : '8.5px'}; text-align: center; color: #333; }
.doc { width: 19%; text-align: center; font-size: ${esMedia ? '7.5px' : '9px'}; line-height: 1.3; background: #d9d9d9; padding: 0 !important; }
.doc .meta { padding: ${esMedia ? '2px 4px' : '4px 5px'}; font-weight: bold; }
.doc strong { display: block; border-top: 1px solid #222; padding: ${esMedia ? '3px 4px' : '5px 4px'}; background: #efefef; font-size: ${esMedia ? '12px' : '15px'}; letter-spacing: 0.5px; }

.reference-head { margin-top: 4px; text-align: center; }
.reference-head th { text-transform: uppercase; font-size: ${esMedia ? '7px' : '8.5px'}; }
.reference-head .separator td { background: #7f7f7f; height: ${esMedia ? '5px' : '8px'}; padding: 0; }
.chk { display: inline-block; width: ${esMedia ? '10px' : '12px'}; height: ${esMedia ? '10px' : '12px'}; border: 1px solid #222; text-align: center; line-height: ${esMedia ? '9px' : '11px'}; font-weight: bold; margin: 0 3px; background: #fff; }

.items { margin-top: 0; border-top: 0; }
.items th { text-align: center; font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; padding: ${esMedia ? '2.5px 2px' : '4px 3px'}; }
.items td { height: ${esMedia ? '15px' : '21px'}; text-align: center; font-size: ${esMedia ? '7.5px' : '9px'}; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }
.items td:first-child { text-align: left; }
.items td.money { text-align: right; }
.items .tot-row td { background: #efefef; }

.summary-box { margin-top: 0; border-top: 0; }
.summary-box th { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; text-align: center; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }
.summary-box td { font-size: ${esMedia ? '7.5px' : '9px'}; padding: ${esMedia ? '2px 4px' : '3px 5px'}; }
.summary-box .tot-label { text-align: right; font-size: ${esMedia ? '7px' : '8.5px'}; background: #fff; font-weight: bold; }
.summary-box .tot-val { height: ${esMedia ? '14px' : '19px'}; text-align: right; }
.summary-box .tot-final th, .summary-box .tot-final td { border-top: 1.5px solid #222; }

.notes { border: 1px solid #222; border-top: 0; }
.notes-header { display: inline-block; min-width: 34%; background: #d9d9d9; border-right: 1px solid #222; border-bottom: 1px solid #222; padding: ${esMedia ? '2px 6px' : '3px 8px'}; font-size: ${esMedia ? '7.5px' : '9px'}; font-weight: bold; text-transform: uppercase; }
.notes .writing { padding: ${esMedia ? '3px 6px' : '5px 8px'}; min-height: ${esMedia ? '22px' : '44px'}; font-size: ${esMedia ? '7.5px' : '9px'}; white-space: pre-wrap; overflow-wrap: anywhere; }

.delivery-row { margin-top: 0; border-top: 0; }
.delivery-row th { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; text-align: center; padding: ${esMedia ? '3px 3px' : '5px 4px'}; }
.delivery-row td { font-size: ${esMedia ? '7.5px' : '9.5px'}; text-align: center; height: ${esMedia ? '18px' : '24px'}; padding: ${esMedia ? '2px 3px' : '4px'}; }

.signatures { margin-top: 0; border-top: 0; text-align: center; }
.signatures th { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }
.signatures .sign { height: ${esMedia ? '22px' : '38px'}; vertical-align: bottom; padding-bottom: 3px; }
.signatures .person-name { font-size: ${esMedia ? '7px' : '8.5px'}; font-weight: normal; }
.signatures .role-foot th { font-size: ${esMedia ? '7px' : '8.5px'}; text-transform: uppercase; padding: ${esMedia ? '2px 3px' : '3px 4px'}; }

.doc-footer { margin-top: ${esMedia ? '4px' : '8px'}; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.seals { display: flex; align-items: center; gap: 10px; }
.seal { max-height: ${esMedia ? '20px' : '30px'}; object-fit: contain; }
.footer-note { font-size: ${esMedia ? '6.5px' : '7.5px'}; color: #444; text-align: right; }

.watermark-preview {
  position: fixed; top: 44%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg);
  border: 5px solid rgba(6, 72, 82, 0.16); color: rgba(6, 72, 82, 0.16);
  padding: 12px 32px; font-size: ${esMedia ? '36px' : '52px'}; font-weight: 900; letter-spacing: 5px;
  pointer-events: none; z-index: 9999; white-space: nowrap;
}
</style>
</head>
<body>
${info.borrador ? '<div class="watermark-preview">VISTA PREVIA</div>' : ''}
<main>
  <table class="header-table" aria-label="Control documental">
    <tr>
      <td class="logo">${assets.logo ? `<img src="${assets.logo}" alt="Sterinova">` : '<strong>STERINOVA</strong>'}</td>
      <td class="title-cell">
        <h1>ORDEN DE SERVICIO DE ESTERILIZACIÓN</h1>
        <div class="sub">${info.borrador ? 'VISTA PREVIA · BORRADOR OPERATIVO' : 'DOCUMENTO OFICIAL CONTROLADO'}${actaOrden ? ` · REF: ${escapeHtml(actaOrden)}` : ''}</div>
      </td>
      <td class="doc">
        <div class="meta">R-ES-02<br>VERSION ${escapeHtml(info.version)}<br>${escapeHtml(info.vigencia)}</div>
        <strong>${escapeHtml(consecutivo || 'BORRADOR')}</strong>
      </td>
    </tr>
  </table>

  <table class="reference-head" aria-label="Cliente y método de esterilización">
    <colgroup>
      <col style="width:22%"><col style="width:16%"><col style="width:12%">
      <col style="width:14%"><col style="width:11%"><col style="width:12%"><col style="width:13%">
    </colgroup>
    <tbody>
      <tr>
        <th scope="row">CLIENTE / NIT:</th>
        <td colspan="3"><strong>${escapeHtml(cliente)}</strong>${subcliente ? `<br><small>${escapeHtml(subcliente)}</small>` : ''}</td>
        <th scope="row">ESTERILIZACIÓN CON:</th>
        <td colspan="2">GAS <span class="chk">${esGas ? 'X' : '&nbsp;'}</span> &nbsp; VAPOR <span class="chk">${esVapor ? 'X' : '&nbsp;'}</span></td>
      </tr>
      <tr class="separator" aria-hidden="true"><td colspan="7"></td></tr>
      <tr>
        <th scope="row">DESCRIPCIÓN DEL SERVICIO:</th>
        <th scope="row">ESTERILIZACIÓN</th><td>${escapeHtml(aplicaEst)}</td>
        <th scope="row">EMPAQUE</th><td>${escapeHtml(aplicaEmp)}</td>
        <th scope="row">TRANSPORTE</th><td>${escapeHtml(aplicaTrans)}</td>
      </tr>
      <tr>
        <th scope="row">RECEPCIÓN DE MATERIAL:</th>
        <th scope="row">FECHA</th><td><strong>${escapeHtml(recepcion.fecha)}</strong></td>
        <th scope="row">HORA</th><td><strong>${escapeHtml(recepcion.hora)}</strong></td>
        <th scope="row">RECIBIDO POR</th><td><strong>${escapeHtml(recibidoPorSterinova)}</strong></td>
      </tr>
    </tbody>
  </table>

  <table class="items" aria-label="Detalle del material y verificación">
    <colgroup>
      <col style="width:38%"><col style="width:11%"><col style="width:13%">
      <col style="width:13%"><col style="width:12%"><col style="width:13%">
    </colgroup>
    <thead>
      <tr>
        <th>DESCRIPCIÓN DEL MATERIAL / LOTE</th>
        <th>CANTIDAD DECLARADA</th>
        <th>VERIFICADA RECEPCIÓN</th>
        <th>VERIFICADA ENTREGA</th>
        <th>VALOR UNITARIO</th>
        <th>VALOR TOTAL</th>
      </tr>
    </thead>
    <tbody>
${rowsHtml}
${totalsHtml}
    </tbody>
  </table>

  <table class="summary-box" aria-label="Volumen y liquidación manual">
    <colgroup>
      <col style="width:22%"><col style="width:53%"><col style="width:12%"><col style="width:13%">
    </colgroup>
    <tbody>
      <tr>
        <th rowspan="2">VOLUMEN / OBSERVACIONES</th>
        <td rowspan="2" style="vertical-align:top;text-align:left;">${volumen ? `<strong>Volumen:</strong> ${escapeHtml(volumen)}<br>` : ''}${escapeHtml(obsRecepcion)}</td>
        <th class="tot-label">SUBTOTAL</th>
        <td class="tot-val"></td>
      </tr>
      <tr>
        <th class="tot-label">TRANSPORTE</th>
        <td class="tot-val"></td>
      </tr>
      <tr>
        <th rowspan="2">OBSERVACIONES ENTREGA</th>
        <td rowspan="2" style="vertical-align:top;text-align:left;">${escapeHtml(obsCliente)}</td>
        <th class="tot-label">IVA</th>
        <td class="tot-val"></td>
      </tr>
      <tr class="tot-final">
        <th class="tot-label">TOTAL</th>
        <td class="tot-val"></td>
      </tr>
    </tbody>
  </table>

  <table class="delivery-row" aria-label="Entrega producto estéril">
    <colgroup>
      <col style="width:24%"><col style="width:7%"><col style="width:11%">
      <col style="width:7%"><col style="width:9%">
      <col style="width:12%"><col style="width:11%">
      <col style="width:9%"><col style="width:10%">
    </colgroup>
    <tbody>
      <tr>
        <th>ENTREGA PRODUCTO ESTÉRIL:</th>
        <th>FECHA</th>
        <td>${escapeHtml(entrega.fecha)}</td>
        <th>HORA</th>
        <td>${escapeHtml(entrega.hora)}</td>
        <th>CERTIFICADO No:</th>
        <td></td>
        <th>FACTURA No</th>
        <td></td>
      </tr>
    </tbody>
  </table>

  <table class="signatures" aria-label="Constancia de recepción y entrega">
    <colgroup>
      <col style="width:25%"><col style="width:25%"><col style="width:25%"><col style="width:25%">
    </colgroup>
    <thead>
      <tr>
        <th>ENTREGADO POR:</th>
        <th>RECIBIDO POR:</th>
        <th>ENTREGADO POR:</th>
        <th>RECIBIDO POR:</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="sign"><div class="person-name">${escapeHtml(entregadoPorCliente)}</div></td>
        <td class="sign"><div class="person-name">${escapeHtml(recibidoSterinovaFirma)}</div></td>
        <td class="sign"><div class="person-name">${escapeHtml(entregadoPorSterinova)}</div></td>
        <td class="sign"><div class="person-name">${escapeHtml(recibidoPorCliente)}</div></td>
      </tr>
      <tr class="role-foot">
        <th>CLIENTE</th>
        <th>STERINOVA</th>
        <th>STERINOVA</th>
        <th>CLIENTE</th>
      </tr>
    </tbody>
  </table>

  <footer class="doc-footer">
    <div class="seals">
      ${assets.icontec ? `<img class="seal" src="${assets.icontec}" alt="ICONTEC IQNet">` : ''}
      ${assets.sello ? `<img class="seal" src="${assets.sello}" alt="Aseguramiento de Calidad">` : ''}
    </div>
    <div class="footer-note">Sterinova S.A.S. · Sistema LDP · R-ES-02 v${escapeHtml(info.version)}</div>
  </footer>
</main>
</body>
</html>`;
}

export async function renderHtmlDocumento(
  codigo: Formato,
  tablas: Tabla[],
  papel: Papel,
  info: InfoDocumento,
): Promise<string> {
  const [logo, icontec, sello] = await Promise.all([
    dataUri('Logo1.png').then(u => u || dataUri('logo-sterinova.png')),
    dataUri('certificaciones-icontec-iqnet.jpeg'),
    dataUri('sello-aseguramiento-calidad.png'),
  ]);

  if (codigo === 'R-LG-04') {
    return renderActaServicioHtml(tablas, papel, info, { logo, icontec, sello });
  }
  return renderOrdenEsterilizacionHtml(tablas, papel, info, { logo, icontec, sello });
}
