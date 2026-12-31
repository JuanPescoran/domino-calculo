import { ErrorDeEntrada } from './errores.ts';
import { FECHA, diasEntre, sacarFechas } from './fechas.ts';
import { centimos, mediana, suma, type Cronograma, type Duda } from './tipos.ts';

const MONTO = /\(?-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{1,2}\)?(?![\d%])/g;
const MINIMO = 3;
const PARTE_CON_ERROR = 0.2;
const ALTO_AL_MES = 0.25;
const MAXIMO_PRIMERA = 120;
const CASI_CONSTANTE = 0.1;
/** Un seguro no llega a la mitad del interés que se cobraba antes. */
const MITAD_DE_ANTES = 0.5;
/** La última cuota junta los redondeos de todas y puede no sumar justo. */
const REDONDEO_FINAL = 0.1;
const DIAS_DEL_MES = 30.4;

interface Linea {
  n: number | null;
  /** Null si trae una fecha que no existe, como 30/02. */
  fecha: string | null;
  desde: string | null;
  montos: number[];
}
type Serie = readonly number[];

const cerca = (a: number, b: number) => Math.abs(a - b) < 0.02;
const iguales = (a: Serie, b: Serie) => a.filter((v, k) => cerca(v, b[k]!)).length;
/** Iguales salvo unas pocas cifras mal copiadas: una como mínimo, o la quinta parte. */
const seParecen = (a: Serie, b: Serie) => iguales(a, b) >= Math.max(2, a.length - Math.max(1, Math.floor(a.length * PARTE_CON_ERROR)));

function leerLinea(linea: string): Linea | null {
  const { fechas, resto } = sacarFechas(linea);
  const imposible = resto.search(FECHA) >= 0;
  if (!fechas.length && !imposible) return null;
  const limpio = resto.replace(/(US\$|S\/\.?|\$)/gi, ' ').replace(/(^|\s)[-–](?=\s|$)/g, '$1 0.00 ');
  const montos = (limpio.match(MONTO) ?? []).map((t) => Number(t.replace(/[(),]/g, '')) * (t.startsWith('(') ? -1 : 1));
  const n = /\d+/.exec(linea.slice(0, linea.search(FECHA)))?.[0];
  return { n: n && n.length < 4 ? Number(n) : null, fecha: imposible ? null : fechas.at(-1)!, desde: fechas.length > 1 ? fechas[0]! : null, montos };
}

interface Cadena {
  debia: number[];
  eslabones: number;
}

/** Saldo antes de cada cuota, si `saldos` baja lo que dice `capital`. Una cifra mal copiada rompe hasta dos eslabones. */
function cadena(saldos: Serie, capital: Serie): Cadena | null {
  const total = saldos.length - 1;
  const minimo = Math.max(1, total - Math.max(2, Math.floor(total * PARTE_CON_ERROR)));
  const despues = iguales(saldos.slice(1), saldos.slice(1).map((_, k) => saldos[k]! - capital[k + 1]!));
  const antes = iguales(saldos.slice(1), saldos.slice(1).map((_, k) => saldos[k]! - capital[k]!));
  if (Math.max(despues, antes) < minimo) return null;
  return despues >= antes
    ? { eslabones: despues, debia: saldos.map((s, k) => (k ? saldos[k - 1]! : centimos(s + capital[k]!))) }
    : { eslabones: antes, debia: [...saldos] };
}

/** Cuánto varía la tasa que saldría si `interes` fuera el interés sobre `debia`. 0 es una tasa constante. */
function variacion(interes: Serie, debia: Serie, dias: readonly (number | null)[]): number {
  const medir = (tasas: number[]) => {
    const centro = mediana(tasas);
    return centro > 0 && centro < ALTO_AL_MES ? mediana(tasas.map((t) => Math.abs(t - centro))) / centro : Infinity;
  };
  const filas = interes.map((v, k) => ({ v, s: debia[k]!, d: dias[k] })).filter((f) => f.s > 0 && f.v > 0.5);
  if (filas.length < 2) return Infinity;
  const porMes = medir(filas.map((f) => f.v / f.s));
  const conDias = filas.filter((f) => f.d);
  return Math.min(porMes, conDias.length > 1 ? medir(conDias.map((f) => (Math.log1p(f.v / f.s) / f.d!) * 30)) : Infinity);
}

interface Leida {
  original: string;
  linea: Linea;
}
type Fechada = Leida & { linea: { fecha: string } };
const conFecha = (l: Leida): l is Fechada => l.linea.fecha !== null;

const leerLineas = (lineas: string[]): Leida[] =>
  lineas.flatMap((original) => {
    const linea = leerLinea(original);
    return linea ? [{ original: original.trim(), linea }] : [];
  });

function columnasDe(leidas: Leida[]): number {
  const veces = new Map<number, number>();
  for (const { linea } of leidas) veces.set(linea.montos.length, (veces.get(linea.montos.length) ?? 0) + 1);
  return [...veces].filter(([n]) => n >= MINIMO).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
}

/** Junta una tabla que llegó con cada celda en su propia línea, como pasa al copiar de algunos PDF. */
const rearmar = (texto: string) => texto.replace(/\s+/g, ' ').split(new RegExp(String.raw`(?<=\s)(?=\d{1,3} (?:${FECHA.source}))`, 'i'));

/** Lee un cronograma pegado de un PDF, de Excel o de la web del banco. No necesita encabezados: reconoce cada columna por la cuenta. Con `anterior`, prueba primero el orden de ese otro. */
export function leerCronograma(texto: string, anterior?: Cronograma): Cronograma {
  let leidas = leerLineas(texto.split(/\r\n|\r|\n/));
  if (columnasDe(leidas) < MINIMO) leidas = leerLineas(rearmar(texto));
  const ancho = columnasDe(leidas);
  const completas = leidas.filter(conFecha).filter((l) => l.linea.montos.length === ancho);
  const buenas = completas.map((l) => l.linea).filter((l) => l.montos.filter((m) => m > 0).length > 1);
  if (buenas.length < 2 || ancho < MINIMO) {
    throw new ErrorDeEntrada('cronograma', 'No encontré las cuotas. Copia la tabla completa, con la fecha, el capital, el interés y el saldo de cada cuota.');
  }
  const filas = [...buenas].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const repetida = filas.find((f, k) => k > 0 && f.fecha === filas[k - 1]!.fecha);
  if (repetida) throw new ErrorDeEntrada('cronograma', `Hay dos cuotas con la fecha ${repetida.fecha}. Pega un solo cronograma.`);
  const dias = filas.map((f, k) => (f.desde ? diasEntre(f.desde, f.fecha) : k ? diasEntre(filas[k - 1]!.fecha, f.fecha) : null));
  const columnas = Array.from({ length: ancho }, (_, c) => filas.map((f) => f.montos[c]!));
  const roles = (anterior && comoAntes(columnas, anterior)) ?? reconocer(columnas, dias, anterior && ritmoDe(anterior));
  if (!roles) {
    throw new ErrorDeEntrada('cronograma', 'Encontré las cuotas, pero no pude reconocer cuál columna es el capital y cuál el interés. Revisa que no falten columnas.');
  }
  const { capital, interes, debia } = roles;
  const desembolso = leidas.filter(conFecha).find(({ linea }) => {
    const antes = diasEntre(linea.fecha, filas[0]!.fecha);
    const esCuota = linea.n !== null && linea.n > 0 && linea.n + 1 === filas[0]!.n;
    const cobros = linea.montos.filter((m) => m > 0 && !cerca(m, debia[0]!));
    return antes > 0 && antes <= MAXIMO_PRIMERA && !esCuota && cobros.length < 2 && linea.montos.some((m) => cerca(m, debia[0]!));
  });
  if (desembolso) dias[0] ??= diasEntre(desembolso.linea.fecha, filas[0]!.fecha);
  const { otros, conOtros, total } = acompanantes(columnas, roles);
  const seguidas = filas.filter((f, k) => {
    const paso = k && f.n !== null ? f.n - (filas[k - 1]!.n ?? NaN) : 0;
    return paso === 1 || (paso > 1 && paso === Math.round(diasEntre(filas[k - 1]!.fecha, f.fecha) / DIAS_DEL_MES));
  }).length;
  const numeradas = filas.every((f) => f.n !== null) && seguidas >= (filas.length - 1) / 2;
  const cuotas = filas.map((f, k) => ({
    n: numeradas ? f.n! : k + 1,
    fecha: f.fecha,
    dias: dias[k]!,
    capital: columnas[capital]![k]!,
    interes: columnas[interes]![k]!,
    otros: otros.map((c) => columnas[c]![k]!),
    saldo: k + 1 < filas.length ? debia[k + 1]! : centimos(debia[k]! - columnas[capital]![k]!),
  }));
  const queda = debia.map((s, k) => centimos(s - columnas[capital]![k]!));
  const referencias = columnas.flatMap((columna) => [debia, queda].filter((r) => seParecen(columna, r)).slice(0, 1).map((r) => ({ columna, r })));
  const dudosas = cuotas.flatMap((c, k): Duda[] => {
    const partes = c.capital + c.interes + (conOtros ? suma(c.otros) : 0);
    return [
      ...(total !== null && Math.abs(columnas[total]![k]! - partes) >= (k + 1 < cuotas.length ? 0.02 : REDONDEO_FINAL) ? [{ cuota: c.n, por: 'suma' as const }] : []),
      ...(!cerca(queda[k]!, c.saldo) || referencias.some(({ columna, r }) => !cerca(columna[k]!, r[k]!)) ? [{ cuota: c.n, por: 'saldo' as const }] : []),
    ];
  });
  const sueltas = leidas.filter((l) => !completas.some((c) => c === l) && l !== desembolso);
  const perdidas = sueltas.filter((l) => l.linea.montos.length >= Math.max(2, ancho - 1)).map((l): Duda => ({
    cuota: l.linea.n ?? leidas.slice(0, leidas.indexOf(l)).filter((o) => completas.some((c) => c === o)).length + 1,
    por: l.linea.fecha === null ? 'fecha' : 'fila',
  }));
  const desordenadas = cuotas.filter((c, k) => k > 0 && c.n <= cuotas[k - 1]!.n).map((c): Duda => ({ cuota: c.n, por: 'fecha' }));
  const saltadas = cuotas.flatMap((c, k) => Array.from({ length: k ? Math.max(0, c.n - cuotas[k - 1]!.n - 1) : 0 }, (_, j): Duda => ({ cuota: c.n - 1 - j, por: 'fila' })));
  const tramos = filas.map((f, k) => (k && f.desde && cuotas[k]!.n === cuotas[k - 1]!.n + 1 ? diasEntre(filas[k - 1]!.fecha, f.desde) : null));
  const usual = mediana(tramos.filter((t) => t !== null));
  const cortadas = tramos.flatMap((t, k): Duda[] => (t !== null && t !== usual ? [k - 1, k].map((j) => ({ cuota: cuotas[j]!.n, por: 'fecha' })) : []));
  const incompleto: Duda[] = Math.abs(queda.at(-1)!) > 1 ? [{ cuota: cuotas.at(-1)!.n + 1, por: 'fila' }] : [];
  return {
    cuotas,
    dudosas: [...dudosas, ...perdidas, ...desordenadas, ...saltadas, ...cortadas, ...incompleto],
    formato: { ancho, capital, interes, conSaldo: referencias.length > 0 },
    debia: debia[0]!,
    totalConOtros: conOtros,
    sinLeer: sueltas.map((l) => l.original),
  };
}

interface Roles {
  capital: number;
  interes: number;
  debia: number[];
}

const mas = (a: Serie, b: Serie) => a.map((v, k) => v + b[k]!);

/** Las columnas que sumadas a `base` dan `total`, prefiriendo la suma con más columnas. */
function sumandos(columnas: Serie[], libres: number[], base: Serie, total: Serie): number[] | null {
  let mejor: number[] | null = null;
  for (let mascara = 0; mascara < 1 << Math.min(libres.length, 8); mascara++) {
    const grupo = libres.filter((_, b) => mascara & (1 << b));
    if (grupo.length > (mejor?.length ?? -1) && seParecen(total, grupo.reduce((t, c) => mas(t, columnas[c]!), base))) mejor = grupo;
  }
  return mejor;
}

const mejorCadena = (columnas: Serie[], c: number) =>
  columnas.flatMap((s, k) => (k === c ? [] : (cadena(s, columnas[c]!) ?? []))).sort((a, b) => b.eslabones - a.eslabones)[0];

/** Interés de cada mes sobre la deuda, a grandes rasgos. Sirve para distinguirlo de un seguro o del total. */
const ritmo = (interes: Serie, debia: Serie) => mediana(interes.flatMap((v, k) => (v > 0 && debia[k]! > 0 ? [v / debia[k]!] : [])));
const ritmoDe = ({ cuotas, debia }: Cronograma) => ritmo(cuotas.map((c) => c.interes), cuotas.map((_, k) => (k ? cuotas[k - 1]!.saldo : debia)));

/** Con dos o tres cuotas no se distingue el interés del seguro. Vale el orden del cronograma anterior si lo que hay ahí se parece a su interés. */
function comoAntes(columnas: Serie[], anterior: Cronograma): Roles | null {
  if (anterior.formato?.ancho !== columnas.length) return null;
  const { capital, interes } = anterior.formato;
  const debia = mejorCadena(columnas, capital)?.debia;
  if (!debia) return null;
  const veces = ritmo(columnas[interes]!, debia) / ritmoDe(anterior);
  const libres = columnas.map((_, c) => c).filter((c) => c !== capital && c !== interes);
  const esTotal = sumandos(columnas, libres, columnas[capital]!, columnas[interes]!)?.length;
  return veces > MITAD_DE_ANTES && veces < 5 && !esTotal ? { capital, interes, debia } : null;
}

function reconocer(columnas: Serie[], dias: readonly (number | null)[], esperado?: number): Roles | null {
  const hallados: (Roles & { eslabones: number; respaldo: number; lejos: number; monto: number })[] = [];
  const todas = columnas.map((_, c) => c);
  todas.filter((c) => suma(columnas[c]!) > 0).forEach((c) => {
    const capital = columnas[c]!;
    const mejor = mejorCadena(columnas, c);
    let resta = suma(capital);
    const debia = mejor?.debia ?? capital.map((v) => { const antes = centimos(resta); resta -= v; return antes; });
    const queda = debia.map((s, k) => centimos(s - capital[k]!));
    const respaldo = Math.max(...columnas.flatMap((s) => [iguales(s, debia), iguales(s, queda)]));
    for (const i of todas) {
      const soloDos = debia.length === 2 && esperado && Math.abs(columnas[i]![1]! / debia[1]! / esperado - 1) < CASI_CONSTANTE;
      if (i === c || (!soloDos && variacion(columnas[i]!, debia, dias) > CASI_CONSTANTE)) continue;
      const esTotal = sumandos(columnas, todas.filter((o) => o !== i && o !== c), capital, columnas[i]!)?.length;
      const esMasQueCapital = sumandos(columnas, todas.filter((o) => o !== i && o !== c), columnas[i]!, capital)?.length;
      const veces = esperado ? ritmo(columnas[i]!, debia) / esperado : 1;
      if (!esTotal && !esMasQueCapital && veces > MITAD_DE_ANTES) hallados.push({ capital: c, interes: i, debia, eslabones: mejor?.eslabones ?? 0, respaldo, lejos: Math.abs(Math.log(veces)), monto: suma(columnas[i]!) });
    }
  });
  return hallados.sort((a, b) => b.eslabones - a.eslabones || b.respaldo - a.respaldo || a.lejos - b.lejos || b.monto - a.monto)[0] ?? null;
}

/** Seguros y comisiones: las columnas que, sumadas a capital e interés, dan el total. */
function acompanantes(columnas: Serie[], { capital, interes, debia }: Roles): { otros: number[]; conOtros: boolean; total: number | null } {
  const base = mas(columnas[capital]!, columnas[interes]!);
  const queda = debia.map((s, k) => centimos(s - columnas[capital]![k]!));
  const libres = columnas.map((_, c) => c).filter((c) => c !== capital && c !== interes && !seParecen(columnas[c]!, debia) && !seParecen(columnas[c]!, queda));
  const sumas = libres.map((total) => ({ total, grupo: sumandos(columnas, libres.filter((c) => c !== total), base, columnas[total]!) })).filter((s) => s.grupo);
  const completa = sumas.sort((a, b) => b.grupo!.length - a.grupo!.length)[0];
  if (completa?.grupo!.length) return { otros: completa.grupo!, conOtros: true, total: completa.total };
  const totales = sumas.map((s) => s.total);
  return { otros: libres.filter((c) => !totales.includes(c) && suma(columnas[c]!) < suma(base)), conOtros: !totales.length, total: totales[0] ?? null };
}
