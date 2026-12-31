import { ErrorDeEntrada } from './errores.ts';
import { centimos, mediana, type Cronograma, type Desvio, type Tasa } from './tipos.ts';

const DIAS_DEL_ANIO = 360;

/** Interés de un saldo durante esos días. */
export function interesDe(tasa: Tasa, saldo: number, dias: number): number {
  return saldo * Math.expm1(Math.log1p(tasa.porPeriodo) * (tasa.conteo === 'dias' ? dias : dias / 30));
}

const esMesEntero = (dias: number | null) => dias === null || (dias > 27 && dias < 32);
const periodos = (conteo: Tasa['conteo'], dias: number | null) => (conteo === 'dias' ? dias! : esMesEntero(dias) ? 1 : dias! / 30);

/** Interés de una cuota completa del cronograma. */
export const interesDeCuota = (tasa: Tasa, saldo: number, dias: number | null) =>
  saldo * Math.expm1(Math.log1p(tasa.porPeriodo) * periodos(tasa.conteo, dias));

const teaDe = (conteo: Tasa['conteo'], porPeriodo: number) =>
  Math.expm1(Math.log1p(porPeriodo) * (conteo === 'dias' ? DIAS_DEL_ANIO : 12));

/** Halla la tasa que explica los intereses del cronograma. Si la tasa del cronograma anterior calza en la mitad de las cuotas, es la misma. */
export function hallarTasa(cronograma: Cronograma, anterior?: Tasa): Tasa {
  let debia = cronograma.debia;
  const filas = cronograma.cuotas.map((c) => {
    const fila = { interes: c.interes, debia, dias: c.dias };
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
    const tasas = usables.map((f) => Math.expm1(Math.log1p(f.interes / f.debia) / periodos(conteo, f.dias)));
    const grandes = usables.map((f, k) => ({ peso: f.debia, tasa: tasas[k]! })).sort((a, b) => b.peso - a.peso);
    const porPeriodo = afinar(conteo, mediana(grandes.slice(0, Math.max(2, Math.ceil(grandes.length / 2))).map((g) => g.tasa)), usables);
    const tasa = { conteo, porPeriodo, tea: teaDe(conteo, porPeriodo) };
    const error = mediana(usables.map((f) => Math.abs(interesDeCuota(tasa, f.debia, f.dias) - f.interes)));
    return [{ tasa, fallan: usables.filter((f) => !calza(tasa, f)).length / usables.length, error }];
  });
  const mejor = opciones.sort((a, b) => a.fallan - b.fallan || a.error - b.error)[0];
  if (!mejor) throw new ErrorDeEntrada('cronograma', 'Necesito al menos dos cuotas con interés para hallar la tasa.');
  return mejor.tasa;
}

const calza = (tasa: Tasa, f: { interes: number; debia: number; dias: number | null }) => Math.abs(interesDeCuota(tasa, f.debia, f.dias) - f.interes) <= 0.05;

/** Ajusta la tasa para que la suma de los intereses que ya calzan sea exacta. */
function afinar(conteo: Tasa['conteo'], inicial: number, filas: { interes: number; debia: number; dias: number | null }[]): number {
  const con = (porPeriodo: number): Tasa => ({ conteo, porPeriodo, tea: 0 });
  const calzan = filas.filter((f) => Math.abs(interesDeCuota(con(inicial), f.debia, f.dias) - f.interes) < Math.max(0.05, 0.01 * f.interes));
  if (calzan.length < 2) return inicial;
  const sobra = (r: number) => calzan.reduce((t, f) => t + interesDeCuota(con(r), f.debia, f.dias) - f.interes, 0);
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
  const sobran = cronograma.cuotas.map(({ interes, dias, saldo }) => {
    const antes = debia;
    debia = saldo;
    if (!dias || antes <= 0 || interes <= 0) return null;
    const margen = PARTE_DE_UN_DIA + 0.01 / interesDe(tasa, antes, 1);
    if (margen > SIN_PRECISION || (porMes && esMesEntero(dias))) return null;
    const cobrados = (Math.log1p(interes / antes) / Math.log1p(tasa.porPeriodo)) * (porMes ? 30 : 1);
    const de = cobrados - dias;
    const raro = Math.abs(de) > 0.8 && Math.abs(porMes ? cobrados - 30 : de - Math.round(de)) < margen;
    return { de, margen, raro };
  });
  return cronograma.cuotas.flatMap((c, k) => {
    const [esta, sigue] = [sobran[k], sobran[k + 1]];
    if (porMes) return k > 0 && esta?.raro && (k === 1 || !sobran[k - 1]?.raro) ? [c.n] : [];
    if (!esta) return k === 0 && sigue?.raro && !sobran[2]?.raro ? [c.n] : [];
    return esta.raro && (!sigue || Math.abs(esta.de + sigue.de) < esta.margen + sigue.margen) ? [c.n] : [];
  });
}

/** Cuotas cuyo interés no sale de la cuenta. */
export function revisarCuotas(cronograma: Cronograma, tasa: Tasa): Desvio[] {
  let debia = cronograma.debia;
  return cronograma.cuotas.flatMap((c) => {
    const saldo = debia;
    debia = c.saldo;
    if (tasa.conteo === 'dias' && !c.dias) return [];
    const esperado = centimos(interesDeCuota(tasa, saldo, c.dias));
    const difiere = Math.abs(esperado - c.interes) > Math.max(0.05, 0.002 * esperado);
    return difiere ? [{ cuota: c.n, escrito: c.interes, esperado }] : [];
  });
}
