import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Workbook } from 'exceljs';
import type { DataSource } from 'typeorm';
import { audit } from '../auditoria/audit';
import { Clientes } from './clientes.entity';
import { ClienteMateriales } from './cliente_materiales.entity';
import { ClientesSegmentos } from './clientes_segmentos.entity';
import { Segmentos } from './segmentos.entity';
import { Subclientes } from './subclientes.entity';

const NIT_RE = /^\d{5,15}(?:-\d)?$/;
const VALIDACIONES_NIT = new Set(['Nombre en CRM', 'Empresa matriz en CRM']);

function texto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  const raw = typeof valor === 'object' && 'text' in (valor as Record<string, unknown>)
    ? String((valor as { text?: unknown }).text ?? '')
    : String(valor);
  return raw.normalize('NFC').replace(/\s+/g, ' ').trim();
}

function clave(valor: string): string {
  return createHash('sha256').update(valor.toLowerCase(), 'utf8').digest('hex');
}

function parseCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (ch === sep && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseCsvRows(buffer: Buffer): Record<string, string>[] {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) throw new BadRequestException('El archivo CSV no contiene filas de datos.');
  const sample = lines.find(l => l.includes(';') || l.includes(',')) ?? lines[0];
  const sep = sample.includes(';') && !sample.includes(',') ? ';' : ',';
  let headers: string[] | null = null;
  const records: Record<string, string>[] = [];
  for (const line of lines) {
    const cols = parseCsvLine(line, sep).map(c => texto(c));
    if (cols.every(c => !c)) continue;
    const lower0 = (cols[0] ?? '').toLowerCase();
    const lower2 = (cols[2] ?? '').toLowerCase();
    if (lower0 === 'cliente acta de servicio' || (lower0 === 'cliente' && lower2 === 'segmento')) {
      headers = cols;
      continue;
    }
    if (!headers) continue;
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => { if (h) rec[h] = cols[idx] ?? ''; });
    if ('Cliente' in rec && !('CLIENTE ACTA DE SERVICIO' in rec)) {
      if (!rec['Cliente'] || !rec['Segmento']) continue;
      rec['CLIENTE ACTA DE SERVICIO'] = rec['Cliente'];
      rec['SEGMENTO'] = rec['Segmento'];
    }
    records.push(rec);
  }
  return records;
}

async function parseXlsxRows(buffer: Buffer): Promise<Record<string, string>[]> {
  const wb = new Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = wb.getWorksheet('Maestro') ?? wb.worksheets[0];
  if (!sheet) throw new BadRequestException('El archivo Excel no contiene hojas válidas.');
  const headers: string[] = [];
  const records: Record<string, string>[] = [];
  sheet.eachRow((row, rowNumber) => {
    const values = Array.isArray(row.values) ? row.values.slice(1) : [];
    if (rowNumber === 1) {
      values.forEach(v => headers.push(texto(v)));
      return;
    }
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => { if (h) rec[h] = texto(values[idx]); });
    records.push(rec);
  });
  return records;
}

export interface ResultadoImportacion {
  filas_maestro: number;
  matrices: number;
  subclientes: number;
  segmentos: number;
  materiales: number;
  matrices_sin_nit: number;
  matrices_sin_segmento: number;
  nits_en_revision: number;
}

interface MaterialDraft {
  subClave: string | null;
  descripcion: string;
  referencia: string | null;
  empaque: string | null;
}

export async function importarMaestroArchivo(
  db: DataSource,
  actorId: number,
  nombreArchivo: string,
  contenidoBase64: string,
): Promise<ResultadoImportacion> {
  const buffer = Buffer.from(contenidoBase64, 'base64');
  if (!buffer.length) throw new BadRequestException('El archivo está vacío.');
  const lower = nombreArchivo.toLowerCase();
  const registros = lower.endsWith('.csv')
    ? parseCsvRows(buffer)
    : lower.endsWith('.xlsx')
      ? await parseXlsxRows(buffer)
      : (() => { throw new BadRequestException('Solo se permiten archivos .xlsx o .csv.'); })();

  if (!registros.length) throw new BadRequestException('No se encontraron registros para importar.');
  if (!('CLIENTE ACTA DE SERVICIO' in registros[0])) {
    throw new BadRequestException('Falta la columna obligatoria "CLIENTE ACTA DE SERVICIO".');
  }

  type Acc = {
    nombre: string;
    nits: Set<string>;
    subclientes: Map<string, string>;
    segmentos: Set<string>;
    materiales: Map<string, MaterialDraft>;
  };
  const matrices = new Map<string, Acc>();
  const nitMatrices = new Map<string, Set<string>>();
  let filas = 0;

  for (const r of registros) {
    const nombre = texto(r['CLIENTE ACTA DE SERVICIO']);
    if (!nombre) continue;
    filas++;
    const key = clave(nombre);
    let matriz = matrices.get(key);
    if (!matriz) {
      matriz = { nombre, nits: new Set(), subclientes: new Map(), segmentos: new Set(), materiales: new Map() };
      matrices.set(key, matriz);
    }
    const nit = texto(r['NIT']);
    const validacion = texto(r['Validación NIT']);
    if (NIT_RE.test(nit) && (!validacion || VALIDACIONES_NIT.has(validacion))) {
      matriz.nits.add(nit);
      let set = nitMatrices.get(nit);
      if (!set) { set = new Set(); nitMatrices.set(nit, set); }
      set.add(key);
    }
    const sub = texto(r['Subcliente']);
    let subKey: string | null = null;
    if (sub) {
      subKey = clave(sub);
      if (!matriz.subclientes.has(subKey)) matriz.subclientes.set(subKey, sub);
    }
    const segRaw = texto(r['SEGMENTO']);
    if (segRaw) {
      for (const parte of segRaw.split(' - ').map(s => s.trim()).filter(Boolean)) {
        matriz.segmentos.add(parte.slice(0, 40));
      }
    }
    const descripcion = texto(r['Descripción'] ?? r['Descripcion'] ?? r['DESCRIPCION'] ?? r['DESCRIPCIÓN']);
    if (descripcion) {
      const referencia = texto(r['Referencia'] ?? r['REFERENCIA']) || null;
      const empaque = texto(r['Empaque'] ?? r['EMPAQUE']) || null;
      const matDedupKey = `${subKey ?? ''}|${descripcion.toLowerCase()}|${(referencia ?? '').toLowerCase()}|${(empaque ?? '').toLowerCase()}`;
      if (!matriz.materiales.has(matDedupKey)) {
        matriz.materiales.set(matDedupKey, {
          subClave: subKey,
          descripcion: descripcion.slice(0, 240),
          referencia: referencia ? referencia.slice(0, 160) : null,
          empaque: empaque ? empaque.slice(0, 160) : null,
        });
      }
    }
  }

  if (!matrices.size) throw new BadRequestException('No se encontraron clientes válidos en el archivo.');

  let nitsEnRevision = 0;
  const normalizados = [...matrices.entries()].map(([key, m]) => {
    const candidato = m.nits.size === 1 ? [...m.nits][0] : null;
    const nit = candidato && (nitMatrices.get(candidato)?.size ?? 0) === 1 ? candidato : null;
    if (m.nits.size > 0 && nit === null) nitsEnRevision++;
    return {
      clave: key,
      nombre: m.nombre.slice(0, 200),
      nit,
      segmentos: [...m.segmentos].sort(),
      subclientes: [...m.subclientes.entries()].map(([k, v]) => ({ clave: k, nombre: v.slice(0, 200) })),
      materiales: [...m.materiales.values()],
    };
  });

  const todosSegmentos = [...new Set(normalizados.flatMap(c => c.segmentos))];
  const totalSubclientes = normalizados.reduce((n, c) => n + c.subclientes.length, 0);
  const totalMateriales = normalizados.reduce((n, c) => n + c.materiales.length, 0);

  await db.transaction(async manager => {
    const repoClientes = manager.getRepository(Clientes);
    const repoSubs = manager.getRepository(Subclientes);
    const repoSegs = manager.getRepository(Segmentos);
    const repoEnlaces = manager.getRepository(ClientesSegmentos);
    const repoMats = manager.getRepository(ClienteMateriales);

    if (todosSegmentos.length) {
      await repoSegs.upsert(todosSegmentos.map(codigo => ({ codigo })), ['codigo']);
    }
    const segIds = new Map((await repoSegs.find()).map(s => [s.codigo, s.id]));

    for (const c of normalizados) {
      await repoClientes.upsert({ clave: c.clave, nombre: c.nombre, nit: c.nit }, ['clave']);
      const { id } = await repoClientes.findOneByOrFail({ clave: c.clave });
      const subIdPorClave = new Map<string, number>();
      if (c.subclientes.length) {
        await repoSubs.upsert(c.subclientes.map(s => ({ cliente_id: id, ...s })), ['cliente_id', 'clave']);
        const subsGuardados = await repoSubs.findBy({ cliente_id: id });
        for (const s of subsGuardados) subIdPorClave.set(s.clave, s.id);
      }
      if (c.segmentos.length) {
        await repoEnlaces.upsert(
          c.segmentos.map(codigo => ({ cliente_id: id, segmento_id: segIds.get(codigo) })),
          ['cliente_id', 'segmento_id'],
        );
      }
      if (c.materiales.length) {
        const filasMat = c.materiales.map(m => {
          const subcliente_id = m.subClave ? (subIdPorClave.get(m.subClave) ?? null) : null;
          return {
            cliente_id: id,
            subcliente_id,
            clave: clave(`${subcliente_id ?? 0}|${m.descripcion}|${m.referencia ?? ''}|${m.empaque ?? ''}`),
            descripcion: m.descripcion,
            referencia: m.referencia,
            empaque: m.empaque,
          };
        });
        await repoMats.upsert(filasMat, ['cliente_id', 'clave']);
      }
    }

    await audit(manager, actorId, 'IMPORTAR_MAESTRO', 'catalogo', 0, {
      archivo: nombreArchivo.slice(0, 120),
      filas_maestro: filas,
      matrices: normalizados.length,
      subclientes: totalSubclientes,
      segmentos: todosSegmentos.length,
      materiales: totalMateriales,
    });
  });

  return {
    filas_maestro: filas,
    matrices: normalizados.length,
    subclientes: totalSubclientes,
    segmentos: todosSegmentos.length,
    materiales: totalMateriales,
    matrices_sin_nit: normalizados.filter(c => !c.nit).length,
    matrices_sin_segmento: normalizados.filter(c => !c.segmentos.length).length,
    nits_en_revision: nitsEnRevision,
  };
}
