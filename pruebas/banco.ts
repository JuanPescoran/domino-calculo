import { leerCronograma, comprobarPago, type Eleccion, type Hallazgo } from '../src/index.ts';

/** Un banco de mentira que hace sus propias cuentas, aparte del código que se prueba. */
export const ERRORES = ['ninguno', 'sin-aplicar', 'adelanto', 'capital', 'eleccion', 'tasa', 'dias-repetidos', 'cuota'] as const;
export type Falla = (typeof ERRORES)[number];
type Fila = { desde: string; fecha: string; capital: number; interes: number; seguro: number; saldo: number };

const DIA = 86_400_000;
const redondo = (x: number) => Number(x.toFixed(2));
const entre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DIA);
const mas = (fecha: string, dias: number) => new Date(Date.parse(fecha) + dias * DIA).toISOString().slice(0, 10);
const totalDe = (filas: Fila[]) => filas.reduce((t, f) => t + f.capital + f.interes + f.seguro, 0);

export function azar(semilla: number) {
  let estado = semilla >>> 0;
  const siguiente = () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = Math.imul(estado ^ (estado >>> 15), estado | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { entre: (a: number, b: number) => a + siguiente() * (b - a), entero: (a: number, b: number) => Math.floor(a + siguiente() * (b - a + 1)), uno: <T>(xs: readonly T[]) => xs[Math.floor(siguiente() * xs.length)]! };
}

function cronograma(debe: number, desde: string, fechas: string[], tea: number, porDias: boolean, seguro: number, fija?: number, pagados = 0): Fila[] {
  const correr = (cuota: number) => {
    const filas: Fila[] = [];
    let [saldo, previa] = [debe, desde];
    for (const [k, fecha] of fechas.entries()) {
      const dias = entre(previa, fecha);
      const tiempo = !porDias && (k || (!pagados && dias > 27 && dias < 32)) ? 1 / 12 : dias / 360;
      const [interes, cobro] = [redondo(saldo * ((1 + tea) ** tiempo - 1)), redondo(saldo * seguro)];
      const capital = k === fechas.length - 1 ? saldo : Math.min(saldo, redondo(cuota - interes - cobro));
      saldo = redondo(saldo - capital);
      filas.push({ desde: previa, fecha, capital, interes, seguro: cobro, saldo });
      previa = fecha;
      if (!saldo) break;
    }
    return filas;
  };
  if (fija) return correr(fija);
  let [bajo, alto] = [0, debe * 2];
  for (let paso = 0; paso < 32; paso++) {
    const medio = (bajo + alto) / 2;
    const filas = correr(medio);
    const ultima = filas.at(-1)!;
    if (filas.length === fechas.length && ultima.capital + ultima.interes + ultima.seguro > medio) bajo = medio;
    else alto = medio;
  }
  return correr(redondo(alto));
}

const monto = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Cómo publican sus cronogramas los bancos de estas pruebas. En `corrida`, lo que vence en fin de semana pasa al lunes. */
export const FORMAS = ['comun', 'dos-fechas', 'sin-saldo', 'sin-total', 'corrida'] as const;
export type Forma = (typeof FORMAS)[number];
const FALTAN: Partial<Record<Forma, readonly string[]>> = { 'sin-saldo': ['antes', 'despues'], 'sin-total': ['total'] };
const alLunes = (fecha: string) => mas(fecha, [1, 0, 0, 0, 0, 0, 2][new Date(fecha).getUTCDay()]!);
const conBarras = (fecha: string) => fecha.split('-').reverse().join('/');

function escribir(filas: Fila[], primera: number, orden: readonly string[], forma: Forma) {
  const columnas = orden.filter((c) => !FALTAN[forma]?.includes(c));
  return filas
    .map((f, k) => {
      const celdas: Record<string, number> = { capital: f.capital, interes: f.interes, seguro: f.seguro, total: f.capital + f.interes + f.seguro, despues: f.saldo, antes: f.saldo + f.capital };
      const fechas = forma === 'dos-fechas' ? [f.desde, f.fecha] : [f.fecha];
      return [primera + k, ...fechas.map(conBarras), ...columnas.map((c) => monto(celdas[c]!))].join('\t');
    })
    .join('\n');
}

export interface Caso {
  antes: string;
  despues: string;
  pago: { fecha: string; monto: number; eleccion: Eleccion };
  deMas: number;
}

/** Cómo ordenan las columnas los bancos de estas pruebas. */
const ORDENES = [
  ['capital', 'interes', 'seguro', 'total', 'despues'],
  ['antes', 'capital', 'interes', 'seguro', 'total'],
  ['total', 'interes', 'capital', 'seguro', 'despues'],
  ['capital', 'total', 'seguro', 'interes', 'despues'],
] as const;

/** Inventa un préstamo, un pago y lo que hizo el banco. Con `otroOrden`, el cronograma nuevo trae las columnas cambiadas de lugar. `forma` dice cómo lo publica. */
export function inventar(semilla: number, falla: Falla, otroOrden = false, forma: Forma = 'comun'): Caso {
  const r = azar(semilla);
  const [porDias, seguro, tea, n] = [r.uno([true, true, false]), r.uno([0, 0.0008, 0.003]), r.entre(0.1, 0.9), r.entero(12, 48)];
  const [debe, inicio] = [r.entero(30, 600) * 100, mas('2024-01-05', r.entero(0, 300))];
  const fechas = Array.from({ length: n }, (_, k) => {
    const d = new Date(`${inicio.slice(0, 7)}-${String(Math.min(28, Number(inicio.slice(8)))).padStart(2, '0')}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + k + 1);
    const fecha = d.toISOString().slice(0, 10);
    return forma === 'corrida' ? alLunes(fecha) : fecha;
  });
  const original = cronograma(debe, inicio, fechas, tea, porDias, seguro);
  const cuota = redondo(original[0]!.capital + original[0]!.interes + original[0]!.seguro);
  const k = r.entero(2, Math.floor(n / 2));
  const [ultima, eleccion] = [original[k - 1]!, r.uno(['plazo', 'cuota'] as const)];
  const dias = r.entero(falla === 'dias-repetidos' ? 1 : 0, 22);
  const fecha = mas(ultima.fecha, dias);
  const adelanto = redondo(Math.min(cuota * r.entre(2.2, 7), ultima.saldo * 0.75));
  const interes = redondo(ultima.saldo * ((1 + tea) ** (dias / 360) - 1));
  const cobro = redondo(ultima.saldo * seguro * r.uno([0, dias / 30, 1]));
  const capital = redondo(adelanto - interes - cobro);
  const salta = falla === 'dias-repetidos' ? 0 : r.uno([0, 0, 1]);
  const [quedan, elegida] = [fechas.slice(k + salta), falla === 'eleccion' ? (eleccion === 'plazo' ? 'cuota' : 'plazo') : eleccion];
  const armar = (saldo: number, tasa: number, modo: Eleccion) => cronograma(redondo(saldo), fecha, quedan, tasa, porDias, seguro, modo === 'plazo' ? cuota : undefined, dias);
  const bueno = armar(ultima.saldo - capital, tea, eleccion);
  let nuevas = armar(ultima.saldo - capital * (falla === 'capital' ? r.entre(0.4, 0.95) : 1), tea + (falla === 'tasa' ? r.entre(0.01, 0.1) : 0), elegida);
  let desde = k + salta;
  if (falla === 'sin-aplicar') [nuevas, desde] = [original.slice(k), k];
  if (falla === 'adelanto') [nuevas, desde] = [original.slice(k + Math.floor(adelanto / cuota)), k + Math.floor(adelanto / cuota)];
  if (falla === 'dias-repetidos') nuevas[0]!.interes = redondo(nuevas[0]!.interes + (nuevas[0]!.saldo + nuevas[0]!.capital) * ((1 + tea) ** (dias / 360) - 1));
  if (falla === 'cuota') nuevas[r.entero(1, Math.max(1, Math.floor(nuevas.length / 2)))]!.interes *= r.entre(1.03, 1.2);
  const orden = r.uno(ORDENES);
  const elNuevo = otroOrden ? azar(semilla + 11).uno(ORDENES.filter((o) => o !== orden)) : orden;
  return { antes: escribir(original, 1, orden, forma), despues: escribir(nuevas, desde + 1, elNuevo, forma), pago: { fecha, monto: adelanto, eleccion }, deMas: totalDe(nuevas) - totalDe(bueno) };
}

export function juzgar({ antes, despues, pago }: Caso): { hallados: Hallazgo['que'][]; deMas: number; dudas: number } {
  const anterior = leerCronograma(antes);
  const v = comprobarPago(anterior, pago, leerCronograma(despues, anterior));
  return { hallados: v.hallazgos.map((h) => h.que), deMas: v.deMas, dudas: v.dudas.length };
}
