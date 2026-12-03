import { ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { one } from '../../http';

export type EstadoActa = 'RECIBIDA' | 'EN_PLANTA' | 'EN_DESPACHO' | 'ENTREGADA';
export interface Acta { id: number; version: number; estado: EstadoActa }
export interface Linea { id: number; recibida: string }

export function lockActa(db: EntityManager, id: number) {
  return one<Acta>(db, 'SELECT id, version, estado FROM actas WHERE id = ? FOR UPDATE', [id]);
}

export function exigirEstado(acta: Acta, ...permitidos: EstadoActa[]) {
  if (!permitidos.includes(acta.estado)) throw new ConflictException('La acción no aplica en el estado actual.');
}

export const milli = (n: string | number) => Math.round(Number(n) * 1000);

export function lineaActa(db: EntityManager, acta: number, linea: number) {
  return one<Linea>(db, 'SELECT id, recibida FROM acta_lineas WHERE id = ? AND acta_id = ?', [linea, acta]);
}
