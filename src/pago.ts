import { ErrorDeEntrada } from './errores.ts';
import { diasEntre, esFecha } from './fechas.ts';
import { diasTrasPago, interesDe, interesDeCuota } from './tasa.ts';
import { centimos, mediana, suma, totalDe, type Cronograma, type Cuota, type Tasa } from './tipos.ts';

const ITF = 0.00005;

export type Eleccion = 'plazo' | 'cuota';

export interface Pago {
  fecha: string;
  monto: number;
  /** Lo que se pidió reducir. Si nadie lo preguntó, null. */
  eleccion: Eleccion | null;
}

/** Cómo se reparte un pago anticipado el día que se hace. */
export interface Reparto {
  debia: number;
  dias: number;
  interes: number;
  capital: number;
  /** Lo que baja la deuda si además se cobran todos los seguros y comisiones del mes. */
  capitalMinimo: number;
  /** Hasta dos cuotas, el banco puede tomarlo como adelanto y no bajar intereses. */
  esAdelanto: boolean;
  pendientes: Cuota[];
}

type Cargos = (saldo: number, dias: number) => number;

/** Reconoce si cada seguro o comisión es fijo, o depende del saldo o de los días. */
export function modelarCargos(cronograma: Cronograma): Cargos {
  let debia = cronograma.debia;
  const filas = cronograma.cuotas.map((c) => {
    const fila = { otros: c.otros, debia, dias: c.dias ?? 30 };
    debia = c.saldo;
    return fila;
  }).filter((f) => f.debia > 0);
  const bases: Cargos[] = [() => 1, (saldo) => saldo, (saldo, dias) => saldo * dias];
  const cargos = (filas[0]?.otros ?? []).map((_, j) => {
    const ajustes = bases.map((base) => {
      const factor = mediana(filas.map((f) => f.otros[j]! / base(f.debia, f.dias)));
      return { base, factor, error: suma(filas.map((f) => Math.abs(f.otros[j]! - factor * base(f.debia, f.dias)))) };
    });
    return ajustes.sort((a, b) => a.error - b.error)[0]!;
  });
  return (saldo, dias) => centimos(suma(cargos.map((c) => c.factor * c.base(saldo, dias))));
}

function exigirFecha(fecha: string) {
  if (!esFecha(fecha)) throw new ErrorDeEntrada('fecha', 'Escribe la fecha del pago como AAAA-MM-DD y revisa que ese día exista.');
}

/** Cómo está el préstamo el día del pago, antes de pagar. */
function situar(antes: Cronograma, tasa: Tasa, fecha: string) {
  exigirFecha(fecha);
  const pagadas = antes.cuotas.filter((c) => c.fecha <= fecha);
  const pendientes = antes.cuotas.slice(pagadas.length);
  const proxima = pendientes[0];
  if (!proxima) throw new ErrorDeEntrada('fecha', 'La fecha del pago es posterior a la última cuota. Revisa la fecha o el cronograma.');
  const anterior = pagadas.at(-1);
  if (!anterior && proxima.dias === null) {
    throw new ErrorDeEntrada('cronograma', 'Falta la cuota anterior al pago. Pega el cronograma desde una cuota antes.');
  }
  const debia = anterior?.saldo ?? antes.debia;
  const dias = anterior ? diasEntre(anterior.fecha, fecha) : proxima.dias! - diasEntre(fecha, proxima.fecha);
  if (dias < 0) throw new ErrorDeEntrada('fecha', 'La fecha del pago es anterior al préstamo.');
  return { debia, dias, interes: centimos(interesDe(tasa, debia, dias)), pendientes, proxima };
}

/** Reparte el pago: primero el interés de los días que pasaron, y lo demás baja la deuda. */
export function repartir(antes: Cronograma, tasa: Tasa, pago: Pago): Reparto {
  if (!(pago.monto > 0)) throw new ErrorDeEntrada('monto', 'Escribe cuánto adelantaste, sin contar la cuota del mes.');
  const { debia, dias, interes, pendientes, proxima } = situar(antes, tasa, pago.fecha);
  if (pago.monto >= debia + interes) {
    throw new ErrorDeEntrada('monto', `Con ese monto el préstamo se cancela: ese día debías ${debia.toFixed(2)} de capital. Esta cuenta es para pagos parciales.`);
  }
  const capital = centimos(pago.monto - interes);
  if (capital <= 0) throw new ErrorDeEntrada('monto', 'Ese monto no alcanza ni para el interés de los días que pasaron.');
  const cargosDelMes = suma(proxima.otros) + Math.ceil(pago.monto * ITF * 100) / 100;
  return {
    debia,
    dias,
    interes,
    capital,
    capitalMinimo: centimos(capital - cargosDelMes),
    esAdelanto: pago.monto <= 2 * totalDe(proxima) + 0.005,
    pendientes,
  };
}

/** Lo que se paga cada mes. Si el total del banco no incluye los seguros, tampoco aquí. */
export const cuotaDe = (cronograma: Cronograma) =>
  mediana(cronograma.cuotas.map((c) => (cronograma.totalConOtros ? totalDe(c) : centimos(c.capital + c.interes))));

/** Desde dónde sigue el préstamo después del pago. */
export interface Inicio {
  fecha: string;
  debe: number;
  pendientes: Cuota[];
}

/** Arma el cronograma que corresponde después del pago. */
export function recalcular(antes: Cronograma, tasa: Tasa, inicio: Inicio, eleccion: Eleccion): Cuota[] {
  exigirFecha(inicio.fecha);
  const cargos = modelarCargos(antes);
  const final = inicio.pendientes.at(-1)!.fecha;
  const ultimaPagada = antes.cuotas.filter((c) => c.fecha <= inicio.fecha).at(-1);
  const pagados = ultimaPagada ? diasEntre(ultimaPagada.fecha, inicio.fecha) : 0;
  const pagaria = (c: Cuota) => c.capital + c.interes + (antes.totalConOtros ? suma(c.otros) : 0);
  const correr = (cuota: number): Cuota[] => {
    let [saldo, desde] = [inicio.debe, inicio.fecha];
    const cuotas: Cuota[] = [];
    for (const { n, fecha } of inicio.pendientes) {
      if (saldo <= 0) break;
      const dias = diasEntre(desde, fecha);
      const partida = !cuotas.length && pagados > 0;
      const interes = centimos(partida ? interesDe(tasa, saldo, diasTrasPago(tasa, dias, pagados)) : interesDeCuota(tasa, saldo, dias, cuotas.length > 0));
      const otros = cargos(saldo, dias);
      const capital = fecha === final ? saldo : Math.min(saldo, centimos(cuota - interes - (antes.totalConOtros ? otros : 0)));
      saldo = centimos(saldo - capital);
      cuotas.push({ n, fecha, dias, capital, interes, otros: [otros], saldo });
      desde = fecha;
    }
    return cuotas;
  };
  const actual = cuotaDe({ ...antes, cuotas: inicio.pendientes });
  if (eleccion === 'plazo') return correr(actual);
  let [baja, alta] = [0, actual];
  for (let paso = 0; paso < 40; paso++) {
    const media = (baja + alta) / 2;
    const ultima = correr(media).at(-1)!;
    if (ultima.fecha !== final || pagaria(ultima) < media) alta = media;
    else baja = media;
  }
  return correr(centimos(alta));
}

/** Cuánto hay que adelantar ese día para que queden `quedan` cuotas, pagando lo mismo cada mes. Con 0 se cancela todo. */
export function montoPara(antes: Cronograma, tasa: Tasa, fecha: string, quedan: number): number {
  const { debia, interes, pendientes } = situar(antes, tasa, fecha);
  if (quedan >= pendientes.length) return 0;
  if (quedan <= 0) return centimos(debia + interes);
  let [alcanza, pasa] = [0, debia];
  for (let paso = 0; paso < 40; paso++) {
    const debe = (alcanza + pasa) / 2;
    if (recalcular(antes, tasa, { fecha, debe, pendientes }, 'plazo').length <= quedan) alcanza = debe;
    else pasa = debe;
  }
  return centimos(debia + interes - Math.floor(alcanza * 100) / 100);
}
