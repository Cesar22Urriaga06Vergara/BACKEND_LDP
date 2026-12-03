import { FormatosVersiones, SeriesDocumentales } from '../modules/documentos/formatos-versiones.entity';
import { Actores } from '../modules/acceso/actores.entity';
import { Clientes } from '../modules/clientes/clientes.entity';
import { Subclientes } from '../modules/clientes/subclientes.entity';
import { Contratos } from '../modules/clientes/contratos.entity';
import { Segmentos } from '../modules/clientes/segmentos.entity';
import { ClientesSegmentos } from '../modules/clientes/clientes_segmentos.entity';
import { Actas } from '../modules/logistica/actas.entity';
import { ActaLineas } from '../modules/logistica/acta_lineas.entity';
import { Ordenes } from '../modules/ordenes/ordenes.entity';
import { Rutas } from '../modules/despacho/rutas.entity';
import { Compromisos } from '../modules/despacho/compromisos.entity';
import { AvanceLineas } from '../modules/produccion/avance_lineas.entity';
import { Movimientos } from '../modules/despacho/movimientos.entity';
import { Documentos } from '../modules/documentos/documentos.entity';
import { Auditoria } from '../modules/auditoria/auditoria.entity';

export const entities = [FormatosVersiones, SeriesDocumentales, Actores, Clientes, Subclientes, Contratos, Segmentos, ClientesSegmentos, Actas, ActaLineas, Ordenes, Rutas, Compromisos, AvanceLineas, Movimientos, Documentos, Auditoria];
