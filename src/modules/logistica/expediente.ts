import { ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { one } from '../../http';

export const LINEAS_NEGOCIO = [
  'ESTERILIZACION INDUSTRIAL',
  'ESTERILIZACION INSTITUCIONAL',
  'LAVANDERIA INDUSTRIAL',
  'MANTENIMIENTO',
  'VENTA DE INSUMOS',
] as const;

export type LineaNegocio = (typeof LINEAS_NEGOCIO)[number];
export type EstadoActa = 'RECIBIDA' | 'EN_PLANTA' | 'EN_DESPACHO' | 'ENTREGADA';
export interface Acta { id: number; version: number; estado: EstadoActa; segmento_codigo: string | null }
export interface Linea { id: number; recibida: string }

export const requiereOrden = (segmento?: string | null) =>
  !segmento || segmento === 'ESTERILIZACION INSTITUCIONAL';

export function lockActa(db: EntityManager, id: number) {
  return one<Acta>(db, 'SELECT id, version, estado, segmento_codigo FROM actas WHERE id = ? FOR UPDATE', [id]);
}

export function exigirRequiereOrden(acta: Acta) {
  if (!requiereOrden(acta.segmento_codigo)) {
    throw new ConflictException('Solo los expedientes de Esterilización Institucional llevan Orden de Esterilización (R-ES-02).');
  }
}

export function exigirEstado(acta: Acta, ...permitidos: EstadoActa[]) {
  if (!permitidos.includes(acta.estado)) throw new ConflictException('La acción no aplica en el estado actual.');
}

export const milli = (n: string | number) => Math.round(Number(n) * 1000);

export function lineaActa(db: EntityManager, acta: number, linea: number) {
  return one<Linea>(db, 'SELECT id, recibida FROM acta_lineas WHERE id = ? AND acta_id = ?', [linea, acta]);
}
