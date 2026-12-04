import PDFDocument from 'pdfkit';
import { PDFDocument as PdfVector } from 'pdf-lib';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Workbook } from 'exceljs';
import type { Formato, Tabla } from './formato';
import { formatos } from './formato';
import { renderHtmlDocumento } from './plantillas';

const execFileAsync = promisify(execFile);
const CANDIDATOS_NAVEGADOR = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter((p): p is string => Boolean(p));

async function detectarNavegador(): Promise<string | null> {
  for (const candidato of CANDIDATOS_NAVEGADOR) {
    try { await access(candidato); return candidato; } catch { /* continuar */ }
  }
  return null;
}

async function exportarPdfHeadless(codigo: Formato, tablas: Tabla[], papel: Papel, info: InfoDocumento): Promise<Buffer | null> {
  const browser = await detectarNavegador();
  if (!browser) return null;
  const dir = await mkdtemp(join(tmpdir(), 'ldp-pdf-'));
  try {
    const htmlPath = join(dir, 'doc.html');
    const pdfPath = join(dir, 'doc.pdf');
    const html = await renderHtmlDocumento(codigo, tablas, papel, info);
    await writeFile(htmlPath, html, 'utf8');
    await execFileAsync(browser, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--no-pdf-header-footer',
      `--print-to-pdf=${pdfPath}`, htmlPath,
    ], { timeout: 25000 });
    return await readFile(pdfPath);
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export type Papel = 'carta' | 'media-carta';
const numeric = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 });

interface InfoDocumento { version: string; vigencia: string; borrador: boolean }
const activos = resolve(__dirname, '../../../assets');
const verde = '#064852';

export async function exportarPdf(codigo: Formato, tablas: Tabla[], papel: Papel, info: InfoDocumento): Promise<Buffer> {
  const headless = await exportarPdfHeadless(codigo, tablas, papel, info);
  if (headless) return headless;
  const spec = formatos[codigo];
  const doc = new PDFDocument({ size: papel === 'carta' ? 'LETTER' : [612, 396], margin: 28, autoFirstPage: false });
  const base = await new Promise<Buffer>((done, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (b: Buffer) => chunks.push(b));
    doc.on('end', () => done(Buffer.concat(chunks)));
    doc.on('error', reject);

    const page = () => {
      doc.addPage().lineWidth(.7).strokeColor(verde);
      doc.rect(28, 28, 556, 53).stroke();
      doc.moveTo(168, 28).lineTo(168, 81).moveTo(470, 28).lineTo(470, 81).stroke();
      doc.fillColor(verde).font('Helvetica-Bold').fontSize(13);
      doc.text(spec.titulo.toUpperCase(), 174, 42, { width: 290, align: 'center' });
      doc.fontSize(9).text(codigo, 476, 35, { width: 102, align: 'center' });
      doc.font('Helvetica').fontSize(8).text('Versión ' + info.version, 476, 48, { width: 102, align: 'center' });
      doc.text(info.vigencia, 476, 60, { width: 102, align: 'center' });
      if (info.borrador) doc.font('Helvetica-Bold').text('VISTA PREVIA', 174, 66, { width: 290, align: 'center' });
      doc.x = 28;
      doc.y = 88;
    };
    page();
    for (const { columnas, filas, encabezado } of tablas) {
      const available = doc.page.width - 56;
      const weights = columnas.length === 9
        ? [3.1, 1, 1, 1.15, 1, 1.25, .7, 1, 1]
        : columnas.length === 6 ? [3.2, 1, 1, 1, 1, 1] : columnas.length === 4 ? [1, 1, 1, 1] : [1, 2];
      const total = weights.reduce((a, b) => a + b);
      const widths = weights.map(w => available * w / total);
      const draw = (cells: string[], header = false) => {
        doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
        const height = Math.max(21, ...cells.map((cell, i) => doc.heightOfString(cell, { width: widths[i] - 10 }) + 10));
        const y = doc.y;
        let x = 28;
        cells.forEach((cell, i) => {
          doc.rect(x, y, widths[i], height).fillAndStroke(header ? '#edf7f7' : 'white', verde);
          doc.fillColor('#111111').text(cell, x + 5, y + 5, { width: widths[i] - 10, height: height - 9 });
          x += widths[i];
        });
        doc.x = 28;
        doc.y = y + height;
      };
      if (doc.y + 65 > doc.page.height - 28) page();
      if (encabezado) {
        const y = doc.y;
        doc.rect(28, y, available, 18).fillAndStroke(verde, verde);
        doc.fillColor('white').font('Helvetica-Bold').fontSize(8).text(encabezado, 34, y + 5, { width: available - 12 });
        doc.x = 28;
        doc.y = y + 18;
      }
      draw(columnas, true);
      for (const fila of filas) {
        const split = fila.map((cell, i) => {
          const value = typeof cell === 'number' ? numeric.format(cell) : cell;
          const width = widths[i] - 10;
          doc.font('Helvetica').fontSize(8);
          if (doc.heightOfString(value, { width }) <= 180) return [value];
          const pieces: string[] = [];
          let rest = value;
          while (rest.length > 240) {
            const space = rest.lastIndexOf(' ', 240);
            const cut = space > 0 ? space : 240;
            pieces.push(rest.slice(0, cut));
            rest = rest.slice(cut).trimStart();
          }
          return [...pieces, rest];
        });
        for (let j = 0; j < Math.max(...split.map(c => c.length)); j++) {
          const parte = split.map(c => c[j] ?? '');
          doc.font('Helvetica').fontSize(8);
          const height = Math.max(21, ...parte.map((v, i) => doc.heightOfString(v, { width: widths[i] - 10 }) + 10));
          if (doc.y + height > doc.page.height - 28) { page(); draw(columnas, true); }
          draw(parte);
        }
      }
      doc.moveDown();
    }
    doc.end();
  });
  const archivo = await PdfVector.load(base);
  const marca = await PdfVector.load(await readFile(resolve(activos, 'logo-sterinova.pdf')));
  const [logo] = await archivo.embedPdf(marca, [0]);
  for (const hoja of archivo.getPages()) hoja.drawPage(logo, { x: 38, y: hoja.getHeight() - 68, width: 119, height: 26.5 });
  return Buffer.from(await archivo.save());
}

export async function exportarXlsx(codigo: Formato, tablas: Tabla[], info: InfoDocumento) {
  const libro = new Workbook();
  const hoja = libro.addWorksheet(codigo);
  hoja.addRow([]);
  hoja.addRow([]);
  const logo = libro.addImage({ filename: resolve(activos, 'logo-sterinova.png'), extension: 'png' });
  hoja.addImage(logo, { tl: { col: 0.1, row: 0.15 }, ext: { width: 138, height: 31 } });
  hoja.addRow([formatos[codigo].titulo, codigo, 'Versión ' + info.version, info.vigencia, info.borrador ? 'VISTA PREVIA' : 'Emitido']);
  hoja.pageSetup = { fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  tablas.forEach(tabla => {
    hoja.addRow([]);
    if (tabla.encabezado) hoja.addRow([tabla.encabezado]);
    const cabecera = hoja.addRow(tabla.columnas);
    cabecera.font = { bold: true, color: { argb: 'FF064852' } };
    tabla.filas.forEach(fila => hoja.addRow(fila));
  });
  hoja.columns.forEach((col, i) => { col.width = i === 0 ? 50 : 24; col.alignment = { vertical: 'top', wrapText: true }; });
  return Buffer.from(await libro.xlsx.writeBuffer());
}
