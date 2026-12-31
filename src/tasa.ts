import { ErrorDeEntrada } from './errores.ts';
import { centimos, mediana, type Cronograma, type Desvio, type Tasa } from './tipos.ts';

const DIAS_DEL_ANIO = 360;

/** Interés de un saldo durante esos días. */
export function interesDe(tasa: Tasa, saldo: number, dias: number): number {
  return saldo * Math.expm1(Math.log1p(tasa.porPeriodo) * (tasa.conteo === 'dias' ? dias : dias / 30));
}

/** Lo que se corre una fecha para no caer en domingo o feriado. */
const CORRIDA = 4;
/** Solo una cuota que sigue a otra puede correrse: antes de la primera, el tramo es de verdad más corto o más largo. */
const esMesEntero = (dias: number | null, sigue: boolean) => dias === null || (dias > 27 - (sigue ? CORRIDA : 0) && dias < 32 + (sigue ? CORRIDA : 0));
const periodos = (conteo: Tasa['conteo'], dias: number | null, sigue: boolean) => (conteo === 'dias' ? dias! : esMesEntero(dias, sigue) ? 1 : dias! / 30);

/** Interés de una cuota del cronograma. `sigue` es falso en la primera. */
export const interesDeCuota = (tasa: Tasa, saldo: number, dias: number | null, sigue: boolean) =>
  saldo * Math.expm1(Math.log1p(tasa.porPeriodo) * periodos(tasa.conteo, dias, sigue));

const MES = 30.4;
/** Los días de un tramo contando cada mes como 30. */
export const mesesEnteros = (dias: number) => 30 * Math.round(dias / MES);

/** Días que se deben desde un pago hasta la cuota siguiente. Si el banco cobra por mes, descuenta los `pagados` de un mes de 30 y vale lo que más le convenga al banco. */
export const diasTrasPago = (tasa: Tasa, dias: number, pagados: number) =>
  tasa.conteo === 'dias' ? dias : Math.max(dias, mesesEnteros(dias + pagados) - pagados);

const teaDe = (conteo: Tasa['conteo'], porPeriodo: number) =>
  Math.expm1(Math.log1p(porPeriodo) * (conteo === 'dias' ? DIAS_DEL_ANIO : 12));

/** Halla la tasa que explica los intereses del cronograma. Si la tasa del cronograma anterior calza en la mitad de las cuotas, es la misma. */
export function hallarTasa(cronograma: Cronograma, anterior?: Tasa): Tasa {
  let debia = cronograma.debia;
  const filas = cronograma.cuotas.map((c, k) => {
    const fila = { interes: c.interes, debia, dias: c.dias, sigue: k > 0 };
    debia = c.saldo;
    return fila;
  }).filter((f) => f.debia > 0 && f.interes > 0);
  if (anterior) {
    const usables = filas.filter((f) => anterior.conteo === 'meses' || f.dias);
    if (usables.length && usables.filter((f) => calza(anterior, f)).length >= usables.length / 2) return anterior;
  }
  const conteos: readonly Tasa['conteo'][] = anterior ? [anterior.conteo] : ['dias', 'meses'];
  const opciones = conteos.flatMap((conteo) => {
    const usables = filas.filter((f) => conteo === 'meses' || f.dias);
    if (usables.length < 2) return [];
    const tasas = usables.map((f) => Math.expm1(Math.log1p(f.interes / f.debia) / periodos(conteo, f.dias, f.sigue)));
    const grandes = usables.map((f, k) => ({ peso: f.debia, tasa: tasas[k]! })).sort((a, b) => b.peso - a.peso);
    const porPeriodo = afinar(conteo, mediana(grandes.slice(0, Math.max(2, Math.ceil(grandes.length / 2))).map((g) => g.tasa)), usables);
    const tasa = { conteo, porPeriodo, tea: teaDe(conteo, porPeriodo) };
    const error = mediana(usables.map((f) => Math.abs(interesDeCuota(tasa, f.debia, f.dias, f.sigue) - f.interes)));
    return [{ tasa, fallan: usables.filter((f) => !calza(tasa, f)).length / usables.length, error }];
  });
  const mejor = opciones.sort((a, b) => a.fallan - b.fallan || a.error - b.error)[0];
  if (!mejor) throw new ErrorDeEntrada('cronograma', 'Necesito al menos dos cuotas con interés para hallar la tasa.');
  return mejor.tasa;
}

interface Cobro {
  interes: number;
  debia: number;
  dias: number | null;
  sigue: boolean;
}
const calza = (tasa: Tasa, f: Cobro) => Math.abs(interesDeCuota(tasa, f.debia, f.dias, f.sigue) - f.interes) <= 0.05;

/** Ajusta la tasa para que la suma de los intereses que ya calzan sea exacta. */
function afinar(conteo: Tasa['conteo'], inicial: number, filas: Cobro[]): number {
  const con = (porPeriodo: number): Tasa => ({ conteo, porPeriodo, tea: 0 });
  const calzan = filas.filter((f) => Math.abs(interesDeCuota(con(inicial), f.debia, f.dias, f.sigue) - f.interes) < Math.max(0.05, 0.01 * f.interes));
  if (calzan.length < 2) return inicial;
  const sobra = (r: number) => calzan.reduce((t, f) => t + interesDeCuota(con(r), f.debia, f.dias, f.sigue) - f.interes, 0);
  let [bajo, alto] = [inicial * 0.9, inicial * 1.1];
  for (let paso = 0; paso < 60; paso++) {
    const medio = (bajo + alto) / 2;
    if (sobra(medio) > 0) alto = medio;
    else bajo = medio;
  }
  return (bajo + alto) / 2;
}

const PARTE_DE_UN_DIA = 0.15;
const SIN_PRECISION = 0.4;

/** Cuotas cuya fecha parece mal copiada: cobran el interés de otro número entero de días y la siguiente lo compensa. Si el banco cobra por mes, cobran un mes justo y las fechas dicen otra cosa. */
export function fechasDudosas(cronograma: Cronograma, tasa: Tasa): number[] {
  const porMes = tasa.conteo === 'meses';
  let debia = cronograma.debia;
  const sobran = cronograma.cuotas.map(({ interes, dias, saldo }, k) => {
    const antes = debia;
    debia = saldo;
    if (!dias || antes <= 0 || interes <= 0) return null;
    const margen = PARTE_DE_UN_DIA + 0.01 / interesDe(tasa, antes, 1);
    if (margen > SIN_PRECISION || (porMes && esMesEntero(dias, k > 0))) return null;
    const cobrados = (Math.log1p(interes / antes) / Math.log1p(tasa.porPeriodo)) * (porMes ? 30 : 1);
    const de = cobrados - dias;
    const raro = Math.abs(de) > 0.8 && Math.abs(porMes && k > 0 ? cobrados - 30 : de - Math.round(de)) < margen;
    return { de, margen, raro };
  });
  return cronograma.cuotas.flatMap((c, k) => {
    const [esta, sigue] = [sobran[k], sobran[k + 1]];
    if (porMes && k === 0) {
      const otro = cronograma.cuotas[1]?.dias;
      return esta?.raro && otro && !esMesEntero(otro, false) && esMesEntero(otro - esta.de, false) ? [c.n] : [];
    }
    if (porMes) return esta?.raro && (k === 1 || !sobran[k - 1]?.raro) ? [c.n] : [];
    if (!esta) return k === 0 && sigue?.raro && !sobran[2]?.raro ? [c.n] : [];
    return esta.raro && (!sigue || Math.abs(esta.de + sigue.de) < esta.margen + sigue.margen) ? [c.n] : [];
  });
}

/** Cuánto capital falta al final de un cronograma sin saldo: todas las cuotas cobran interés como si se debiera lo mismo de más. */
export function capitalQueFalta(cronograma: Cronograma, tasa: Tasa): number {
  if (cronograma.formato?.conSaldo !== false) return 0;
  let debia = cronograma.debia;
  const faltan = cronograma.cuotas.flatMap((c, k) => {
    const antes = debia;
    debia = c.saldo;
    if (tasa.conteo === 'dias' && !c.dias) return [];
    const porSol = interesDeCuota(tasa, 1, c.dias, k > 0);
    return [{ falta: c.interes / porSol - antes, margen: 0.01 / porSol + 0.0001 * antes }];
  });
  const falta = mediana(faltan.map((f) => f.falta));
  const coinciden = faltan.filter((f) => Math.abs(f.falta - falta) <= f.margen).length > faltan.length / 2;
  return coinciden && falta > Math.max(1, mediana(faltan.map((f) => f.margen))) ? centimos(falta) : 0;
}

/** Cuotas cuyo interés no sale de la cuenta. `pagados` son los días del mes que ya se cobraron al adelantar, justo antes de la primera. */
export function revisarCuotas(cronograma: Cronograma, tasa: Tasa, pagados = 0): Desvio[] {
  let debia = cronograma.debia;
  return cronograma.cuotas.flatMap((c, k) => {
    const saldo = debia;
    debia = c.saldo;
    if (tasa.conteo === 'dias' && !c.dias) return [];
    const partida = k === 0 && pagados > 0 && c.dias;
    const esperado = centimos(partida ? interesDe(tasa, saldo, diasTrasPago(tasa, partida, pagados)) : interesDeCuota(tasa, saldo, c.dias, k > 0));
    const difiere = Math.abs(esperado - c.interes) > Math.max(0.05, 0.002 * esperado);
    return difiere ? [{ cuota: c.n, escrito: c.interes, esperado }] : [];
  });
}
