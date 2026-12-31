import { ErrorDeEntrada } from './errores.ts';
import { diasEntre } from './fechas.ts';
import { cuotaDe, recalcular, repartir, type Eleccion, type Pago, type Reparto } from './pago.ts';
import { capitalQueFalta, fechasDudosas, mesesEnteros, hallarTasa, interesDe, revisarCuotas } from './tasa.ts';
import { centimos, suma, totalDe, type Cronograma, type Cuota, type Desvio, type Duda, type Tasa } from './tipos.ts';

const TOLERANCIA = 1;
const ALZA_DE_TASA = 0.002;
const CUOTA_MENOR = 0.99;

export type Hallazgo =
  | { que: 'sin-aplicar'; debes: number; deberias: number }
  | { que: 'adelanto'; cuotas: number; debes: number; deberias: number }
  | { que: 'capital'; falta: number; debes: number; deberias: number; /** Si falta casi una cuota, quizá el monto la incluía. */ cuotaIncluida: number | null }
  | { que: 'mes-completo'; cobrado: number; corresponde: number; dias: number }
  | { que: 'eleccion'; pedida: Eleccion; aplicada: Eleccion; pidio: boolean }
  | { que: 'tasa'; antes: number; despues: number }
  | { que: 'dias-repetidos'; cuota: number; cobrado: number; corresponde: number }
  | { que: 'cuota'; desvio: Desvio };

export interface Resumen {
  cuotas: Cuota[];
  cuota: number;
  total: number;
  intereses: number;
}

export interface Veredicto {
  tasa: Tasa;
  reparto: Reparto;
  /** Lo que falta pagar si el dinero no se hubiera adelantado. */
  sinPago: Resumen;
  esperado: Resumen;
  /** Null mientras no se pegue el cronograma nuevo. */
  nuevo: Resumen | null;
  hallazgos: Hallazgo[];
  /** Lo que se pagará de más hasta el final por lo que no cuadra. */
  deMas: number;
  /** El banco tomó el pago como si ya incluyera la cuota de ese mes. */
  saltoCuota: boolean;
  /** Cuotas que hay que volver a copiar antes de reclamar. */
  dudas: { donde: 'antes' | 'nuevo'; cuota: number; por: Duda['por'] }[];
}

function resumir(cuotas: Cuota[], conOtros: boolean): Resumen {
  const base = { cuotas, debia: 0, totalConOtros: conOtros, sinLeer: [], dudosas: [] };
  return {
    cuotas,
    cuota: cuotas.length ? cuotaDe(base) : 0,
    total: centimos(suma(cuotas.map(totalDe))),
    intereses: centimos(suma(cuotas.map((c) => c.interes))),
  };
}

const MISMA_CUOTA = 8;
const seFue = (c: Cuota, primera: Cuota) => diasEntre(c.fecha, primera.fecha) > MISMA_CUOTA;

/** Compara lo que hizo el banco con lo que correspondía. Sin cronograma nuevo, solo dice qué corresponde. */
export function comprobarPago(antes: Cronograma, pago: Pago, despues?: Cronograma): Veredicto {
  const tasa = hallarTasa(antes);
  const reparto = repartir(antes, tasa, pago);
  const pedida = pago.eleccion ?? 'plazo';
  const armar = (eleccion: Eleccion, capital: number, salta: number) =>
    recalcular(antes, tasa, { fecha: pago.fecha, debe: centimos(reparto.debia - capital), pendientes: reparto.pendientes.slice(salta) }, eleccion);
  const desde = antes.cuotas.length - reparto.pendientes.length - 1;
  const base = {
    tasa,
    dudas: dudasDe(antes, tasa, antes.cuotas[Math.max(0, desde)]!.n).map((d) => ({ donde: 'antes' as const, ...d })),
    reparto,
    sinPago: resumir(reparto.pendientes, antes.totalConOtros),
    esperado: resumir(armar(pedida, reparto.capital, 0), antes.totalConOtros),
  };
  if (!despues) return { ...base, nuevo: null, hallazgos: [], deMas: 0, saltoCuota: false };

  const cuotas = despues.cuotas.filter((c) => c.fecha > pago.fecha);
  const primera = cuotas[0];
  if (cuotas.length < 2 || !primera) {
    throw new ErrorDeEntrada('nuevo', 'El cronograma nuevo no tiene cuotas después del pago. Pega el que te dieron después de adelantar.');
  }
  const debes = centimos(primera.saldo + primera.capital);
  const previas = reparto.pendientes.filter((c) => seFue(c, primera));
  if (!previas.length && debes < reparto.debia - pago.monto - TOLERANCIA) {
    throw new ErrorDeEntrada('monto', `La deuda bajó más de lo que escribiste: pasó de ${reparto.debia.toFixed(2)} a ${debes.toFixed(2)}. Revisa el monto y la fecha del pago.`);
  }
  const aplicada: Eleccion = diasEntre(cuotas.at(-1)!.fecha, reparto.pendientes.at(-1)!.fecha) > 15 ? 'plazo' : 'cuota';
  const { salta, deberias } = [0, 1]
    .slice(0, previas.length + 1)
    .map((s) => ({ salta: s, deberias: deudaAl(primera, armar(aplicada, reparto.capitalMinimo, s)) }))
    .sort((a, b) => Math.abs(debes - a.deberias) - Math.abs(debes - b.deberias))[0]!;

  const nuevo = resumir(cuotas, despues.totalConOtros);
  const hallazgos: Hallazgo[] = [];
  if (debes > deberias + TOLERANCIA) hallazgos.push(porQueDebesMas(antes, reparto, pago, previas, debes, deberias));
  const seAplico = !hallazgos.some((h) => h.que === 'sin-aplicar' || h.que === 'adelanto');
  const bajoLaCuota = nuevo.cuota < base.sinPago.cuota * CUOTA_MENOR;
  if (seAplico && aplicada !== pedida && (aplicada === 'plazo' || bajoLaCuota)) {
    hallazgos.push({ que: 'eleccion', pedida, aplicada, pidio: pago.eleccion !== null });
  }
  const yaPagada = (d: Duda) => primera !== despues.cuotas[0] && ((d.cuota === primera.n && d.por === 'saldo') || (d.cuota < primera.n && d.por === 'fila' && !despues.sinLeer.length));
  const dudosas = despues.dudosas.filter((d) => !yaPagada(d));
  const suyo = revisarNuevo(tasa, { ...despues, cuotas, debia: debes, dudosas }, seAplico && salta === previas.length ? { reparto, pago } : null);
  hallazgos.push(...suyo.hallazgos);

  const adelantado = hallazgos.some((h) => h.que === 'adelanto');
  const justo = armar(pedida, reparto.capitalMinimo, salta).filter((c) => adelantado || !seFue(c, primera));
  return {
    ...base,
    esperado: resumir(armar(pedida, reparto.capital, salta), antes.totalConOtros),
    nuevo,
    hallazgos,
    deMas: hallazgos.length ? Math.max(0, centimos(nuevo.total - suma(justo.map(totalDe)))) : 0,
    saltoCuota: salta === 1,
    dudas: [...base.dudas, ...suyo.dudas.map((d) => ({ donde: 'nuevo' as const, ...d }))],
  };
}

function deudaAl(primera: Cuota, cuotas: Cuota[]): number {
  const fila = cuotas.find((c) => !seFue(c, primera));
  return fila ? centimos(fila.saldo + fila.capital) : 0;
}

function porQueDebesMas(antes: Cronograma, reparto: Reparto, pago: Pago, previas: Cuota[], debes: number, deberias: number): Hallazgo {
  const falta = centimos(debes - deberias);
  const [ultima, proxima] = [antes.cuotas.at(-reparto.pendientes.length - 1), reparto.pendientes[0]!];
  if (Math.abs(debes - (previas.at(-1)?.saldo ?? reparto.debia)) <= TOLERANCIA) {
    const sobra = pago.monto - suma(previas.map(totalDe));
    const cubreJusto = previas.length > 1 && sobra > -TOLERANCIA && sobra < totalDe(proxima);
    return cubreJusto ? { que: 'adelanto', cuotas: previas.length, debes, deberias } : { que: 'sin-aplicar', debes, deberias };
  }
  const trasCobrarLaCuota = proxima.saldo - (pago.monto - totalDe(proxima));
  if (previas.length === 1 && Math.abs(debes - trasCobrarLaCuota) <= TOLERANCIA) {
    return { que: 'mes-completo', cobrado: proxima.interes, corresponde: reparto.interes, dias: reparto.dias };
  }
  const margen = TOLERANCIA + reparto.capital - reparto.capitalMinimo;
  const incluida = [ultima, proxima].find((c) => c && Math.abs(falta - totalDe(c)) <= margen);
  return { que: 'capital', falta, debes, deberias, cuotaIncluida: incluida ? totalDe(incluida) : null };
}

/** Lo que hay que volver a copiar desde la cuota `desde`, una vez por cuota. */
function dudasDe(cronograma: Cronograma, tasa: Tasa, desde: number): Duda[] {
  const todas: Duda[] = [...cronograma.dudosas, ...fechasDudosas(cronograma, tasa).map((cuota) => ({ cuota, por: 'fecha' as const }))];
  if (cronograma.formato?.conSaldo === false && revisarCuotas(cronograma, tasa).length > cronograma.cuotas.length / 2) {
    todas.push({ cuota: cronograma.cuotas.at(-1)!.n + 1, por: 'fila' });
  }
  const importan = todas.filter((d) => d.cuota >= desde || d.por === 'fecha' || d.por === 'fila');
  return importan.filter((d, k) => importan.findIndex((o) => o.cuota === d.cuota) === k).sort((a, b) => a.cuota - b.cuota);
}

/** Revisa las cuotas nuevas por dentro. `alPagar` va si la primera es la que sigue al pago. */
function revisarNuevo(tasa: Tasa, nuevo: Cronograma, alPagar: { reparto: Reparto; pago: Pago } | null): { hallazgos: Hallazgo[]; dudas: Duda[] } {
  const primera = nuevo.cuotas[0]!;
  const dias = alPagar ? diasEntre(alPagar.pago.fecha, primera.fecha) : primera.dias;
  const propio = { ...nuevo, cuotas: [{ ...primera, dias }, ...nuevo.cuotas.slice(1)] };
  const suya = hallarTasa(propio, tasa);
  const hallazgos: Hallazgo[] = suya.tea > tasa.tea + ALZA_DE_TASA ? [{ que: 'tasa', antes: tasa.tea, despues: suya.tea }] : [];
  const pagados = alPagar?.reparto.dias ?? 0;
  const repetidos = pagados ? [dias! + pagados, mesesEnteros(dias! + pagados)].map((d) => interesDe(tasa, nuevo.debia, d)) : [];
  for (const desvio of revisarCuotas(propio, suya, pagados).filter((d) => d.escrito > d.esperado)) {
    const repite = desvio.cuota === primera.n && repetidos.some((x) => Math.abs(desvio.escrito / x - 1) < 0.02);
    hallazgos.push(repite ? { que: 'dias-repetidos', cuota: primera.n, cobrado: desvio.escrito, corresponde: desvio.esperado } : { que: 'cuota', desvio });
  }
  const corta: Duda[] = capitalQueFalta(propio, tasa) ? [{ cuota: propio.cuotas.at(-1)!.n + 1, por: 'fila' }] : [];
  return { hallazgos, dudas: dudasDe({ ...propio, dudosas: [...propio.dudosas, ...corta] }, suya, primera.n) };
}
