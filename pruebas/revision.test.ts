import { describe, expect, it } from 'vitest';
import { comprobarPago, ErrorDeEntrada, hallarTasa, leerCronograma, montoPara, recalcular, redactarReclamo, type Cronograma, type Cuota, type Pago } from '../src/index.ts';
import { ERRORES, inventar, juzgar } from './banco.ts';
import { cronogramaDe, prestamo, textoDe } from './ayuda.ts';

const DIA = 86_400_000;
const mover = (fecha: string, dias: number) => new Date(Date.parse(fecha) + dias * DIA).toISOString().slice(0, 10);
const escrita = (fecha: string) => fecha.split('-').reverse().join('/');
const filasDe = (banco: string) => textoDe(banco).trim().split('\n').slice(1);
const sinColumna = (filas: string[], columna: number) => filas.map((l) => l.split('\t').filter((_, k) => k !== columna).join('\t'));
const sinCuota = (banco: string, n: number) => filasDe(banco).filter((l) => !l.startsWith(`${n}\t`));
const conDosFechas = (filas: string[], desde: string) => filas.map((l, k) => l.replace('\t', `\t${k ? filas[k - 1]!.split('\t')[1] : desde}\t`));
const ordenes = (n: number): number[][] => (n ? ordenes(n - 1).flatMap((o) => Array.from({ length: n }, (_, k) => [...o.slice(0, k), n - 1, ...o.slice(k)])) : [[]]);
const moverCuota = (c: Cronograma, n: number, dias: number) => tabla(c.cuotas.map((x) => (x.n === n ? { ...x, fecha: mover(x.fecha, dias) } : x)));

function tabla(cuotas: Cuota[]): string {
  return cuotas.map((c) => [c.n, escrita(c.fecha), ...[c.capital, c.interes, ...c.otros, c.capital + c.interes + c.otros.reduce((t, x) => t + x, 0), c.saldo].map((x) => x.toFixed(2))].join('\t')).join('\n');
}

const antes = cronogramaDe('paita-antes');
const pago: Pago = { fecha: '2022-02-27', monto: 3000, eleccion: 'plazo' };

function comprobar(nuevo: string, anterior = antes, suyo = pago) {
  const v = comprobarPago(anterior, suyo, leerCronograma(nuevo, anterior));
  return { dudas: v.dudas.map((d) => `${d.donde} ${d.cuota} ${d.por}`), hallazgos: v.hallazgos.map((h) => h.que), reclamo: redactarReclamo(suyo, v) };
}

describe('dudar solo de lo mal copiado', () => {
  it('un cronograma correcto no deja dudas, se pague el día que se pague y vengan como vengan las columnas', () => {
    for (const banco of ['ripley', 'paita-antes', 'paita-menos-cuota', 'paita-menos-plazo']) {
      const c = cronogramaDe(banco);
      expect(c.dudosas, banco).toEqual([]);
      for (let fecha = c.cuotas[0]!.fecha; fecha < c.cuotas.at(-3)!.fecha; fecha = mover(fecha, 5)) {
        expect(comprobarPago(c, { fecha, monto: c.debia * 0.05, eleccion: null }).dudas, `${banco}, ${fecha}`).toEqual([]);
      }
    }
    const chico = prestamo({ monto: 150, tea: 0.1, cuotas: 12, conteo: 'dias' });
    expect(comprobarPago(leerCronograma(tabla(chico.cuotas)), { fecha: chico.cuotas[3]!.fecha, monto: 20, eleccion: null }).dudas).toEqual([]);
    for (const semilla of [6, 28, 32, 52]) expect(juzgar(inventar(semilla, 'ninguno', true)), `otro orden, ${semilla}`).toMatchObject({ dudas: 0, hallados: [] });
    const filas = filasDe('paita-menos-plazo').map((l) => l.split('\t'));
    for (const orden of ordenes(6)) {
      const nuevo = filas.map(([n, fecha, ...montos]) => [n, fecha, ...orden.map((k) => montos[k])].join('\t')).join('\n');
      expect(comprobar(nuevo), orden.join()).toEqual({ dudas: [], hallazgos: [], reclamo: null });
    }
  });

  it('una fecha mal copiada señala esa cuota y ninguna otra, cobre el banco por días o por mes', () => {
    for (const dias of [-9, -1, 1, 5, 10]) {
      for (const n of [...Array.from({ length: 22 }, (_, k) => k + 1), 24]) {
        const v = comprobarPago(leerCronograma(moverCuota(antes, n, dias)), { ...pago, fecha: '2022-02-14' });
        expect(v.dudas, `cuota ${n} del anterior, ${dias} días`).toEqual([{ donde: 'antes', cuota: n, por: 'fecha' }]);
      }
      for (let n = 14; n <= 18; n++) {
        const { dudas, reclamo } = comprobar(moverCuota(cronogramaDe('paita-menos-plazo'), n, dias));
        expect({ dudas, reclamo }, `cuota ${n} del nuevo, ${dias} días`).toEqual({ dudas: [`nuevo ${n} fecha`], reclamo: null });
      }
    }
    const porMes = prestamo({ monto: 9000, tea: 0.4, cuotas: 24, conteo: 'meses', seguro: 0.001 });
    const dudasCon = (texto: string) => comprobarPago(leerCronograma(texto), { fecha: '2026-01-20', monto: 3000, eleccion: null }).dudas.map((d) => `${d.cuota} ${d.por}`);
    expect(dudasCon(tabla(porMes.cuotas))).toEqual([]);
    for (const n of [2, 9, 15]) expect(dudasCon(moverCuota(porMes, n, 10)), `por mes, cuota ${n}`).toEqual([`${n} fecha`]);
  });

  it('un interés de más que la cuota siguiente no compensa es del banco, no de la fecha', () => {
    const nuevo = cronogramaDe('paita-menos-plazo');
    const tresDiasMas = nuevo.cuotas.map((c) => (c.n === 16 ? { ...c, interes: c.interes + 8.44 } : c));
    expect(comprobar(tabla(tresDiasMas))).toEqual({ dudas: [], hallazgos: ['cuota'], reclamo: expect.stringContaining('La cuota 16 cobra') });

    const diaYMedioMas = cronogramaDe('paita-menos-cuota').cuotas.map((c) => (c.n === 24 ? { ...c, interes: c.interes + 0.6 } : c));
    expect(comprobar(tabla(diaYMedioMas), antes, { ...pago, eleccion: 'cuota' })).toMatchObject({ dudas: [], hallazgos: ['cuota'] });
    for (const falla of ERRORES) {
      for (let semilla = 1; semilla <= 10; semilla++) expect(juzgar(inventar(semilla, falla)).dudas, `${falla}, ${semilla}`).toBe(0);
    }

    const porMes = prestamo({ monto: 9000, tea: 0.4, cuotas: 24, conteo: 'meses' });
    const suyo: Pago = { fecha: mover(porMes.cuotas[5]!.fecha, 12), monto: 2500, eleccion: 'cuota' };
    const bien = comprobarPago(porMes, suyo).esperado.cuotas;
    const mesEntero = bien.map((c, k) => (k ? c : { ...c, interes: Number(((c.saldo + c.capital) * (1.4 ** (1 / 12) - 1)).toFixed(2)) }));
    expect(comprobar(tabla(bien), porMes, suyo)).toEqual({ dudas: [], hallazgos: [], reclamo: null });
    expect(comprobar(tabla(mesEntero), porMes, suyo)).toEqual({ dudas: [], hallazgos: ['dias-repetidos'], reclamo: expect.stringContaining('vuelve a cobrar los días') });
  });

  it('una cuota perdida o con una fecha imposible frena el reclamo y dice cuál es', () => {
    const nuevo = filasDe('paita-menos-cuota').join('\n');
    expect(comprobar(nuevo)).toEqual({ dudas: [], hallazgos: ['eleccion'], reclamo: expect.any(String) });
    const casos: [string, string, string[]][] = [
      ['fecha imposible', nuevo.replace('03/06/2022', '33/06/2022'), ['nuevo 16 fecha', 'nuevo 17 saldo']],
      ['fecha imposible en la última', nuevo.replace('03/02/2023', '30/02/2023'), ['nuevo 24 fecha']],
      ['falta una celda', nuevo.replace('\t100.47\t', '\t\t'), ['nuevo 16 fila', 'nuevo 17 saldo']],
      ['falta la última', nuevo.split('\n').slice(0, -1).join('\n'), ['nuevo 24 fila']],
      ['fecha imposible junto a una buena', conDosFechas(nuevo.split('\n'), '27/02/2022').join('\n').replace('\t03/06/2022\t388', '\t33/06/2022\t388'), ['nuevo 16 fecha', 'nuevo 17 saldo']],
      ['un capital en la primera', nuevo.replace('353.81', '853.81'), ['nuevo 14 suma']],
      ['otro año', nuevo.replace('03/05/2022', '03/05/2032'), ['nuevo 15 saldo', 'nuevo 16 saldo']],
    ];
    for (const [nombre, texto, dudas] of casos) {
      const r = comprobar(texto);
      expect({ dudas: r.dudas, reclamo: r.reclamo }, nombre).toEqual({ dudas, reclamo: null });
    }
    expect(comprobar(sinColumna(nuevo.split('\n'), 7).join('\n').replace('03/05/2022', '03/05/2032')).dudas).toContain('nuevo 15 fecha');
    expect(comprobar(sinCuota('paita-menos-plazo', 21).join('\n')).dudas).toEqual(['nuevo 21 fila']);
    for (const texto of [`Emitido el 28/02/2022 por 3,000.00\n${nuevo}`, nuevo.replace('476.65\t12.32\t4.99\t0.00\t493.96\t0.00', '476.25\t12.32\t4.99\t0.00\t493.56\t0.40')]) {
      expect(comprobar(texto).dudas, texto).toEqual([]);
    }
    const sinNumero = filasDe('paita-antes').map((l) => l.replace(/^\d+\t/, '')).join('\n');
    expect(leerCronograma(sinNumero.replace('\t304.27\t', '\t\t')).dudosas).toContainEqual({ cuota: 3, por: 'fila' });
    const ultimaPagada = leerCronograma(filasDe('paita-antes').join('\n').replace('7,469.14', '7,969.14'));
    expect(comprobar(nuevo, ultimaPagada).dudas).toEqual(['antes 12 saldo', 'antes 13 saldo']);
    const viejaSinCelda = leerCronograma(filasDe('paita-antes').join('\n').replace('\t304.27\t', '\t\t'));
    expect(comprobar(nuevo, viejaSinCelda)).toMatchObject({ dudas: ['antes 3 fila'], reclamo: null });
  });

  it('una fecha de pago que no existe o viene en otro formato se rechaza', () => {
    const tasa = hallarTasa(antes);
    for (const fecha of ['2022-02-30', '2022-13-01', '2022-2-27', '27/02/2022', '']) {
      for (const calcular of [() => comprobarPago(antes, { ...pago, fecha }), () => montoPara(antes, tasa, fecha, 5), () => recalcular(antes, tasa, { fecha, debe: 5000, pendientes: antes.cuotas.slice(12) }, 'plazo')]) {
        expect(calcular, fecha).toThrow(ErrorDeEntrada);
        expect(calcular, fecha).toThrow('AAAA-MM-DD');
      }
    }
  });
});

describe('lo que encontró la revisión', () => {
  it('el cronograma de BBVA no es dudoso: su última cuota se aparta 5 céntimos del total', () => {
    expect(cronogramaDe('bbva').dudosas).toEqual([]);
  });

  it('con fecha inicial y fecha de pago en cada fila, una mal copiada no culpa al banco', () => {
    const nuevo = conDosFechas(filasDe('paita-menos-plazo'), '27/02/2022').join('\n');
    expect(comprobar(nuevo.replace('16\t03/05/2022', '16\t08/05/2022')).reclamo).toBeNull();
  });

  it('sin la columna del saldo, un salto en la numeración avisa que falta una cuota', () => {
    expect(comprobar(sinColumna(sinCuota('paita-menos-plazo', 17), 7).join('\n')).reclamo).toBeNull();
  });

  it('sin la columna del saldo, el total no se toma por capital aunque venga antes', () => {
    const totalPrimero = filasDe('paita-antes').map((l) => l.split('\t')).map(([n, fecha, capital, interes, seguro, itf, total]) => [n, fecha, total, interes, capital, seguro, itf].join('\t'));
    expect(leerCronograma(totalPrimero.join('\n')).debia).toBeCloseTo(13000, 2);
  });

  it('sin la columna del total, un capital mal copiado en la primera cuota frena el reclamo', () => {
    const saldoInicial = cronogramaDe('paita-menos-plazo').cuotas.map((c) => [c.n, escrita(c.fecha), ...[c.saldo + c.capital, c.capital, c.interes, c.otros[0]!].map((x) => x.toFixed(2))].join('\t')).join('\n');
    expect(comprobar(saldoInicial.replace('593.71', '893.71')).reclamo).toBeNull();
  });

  it('con dos cuotas y las columnas en otro orden, un cronograma correcto no culpa al banco', () => {
    expect(juzgar(inventar(1205, 'ninguno', true)).hallados).toEqual([]);
  });

  it('si a la primera cuota le falta una celda, también se avisa', () => {
    expect(leerCronograma(textoDe('paita-menos-plazo').replace('\t135.13\t', '\t\t')).sinLeer).toHaveLength(1);
  });

  it('«mar.» de martes no es marzo cuando el mes viene con letras', () => {
    expect(leerCronograma(textoDe('bbva').replace('5 30/09/2014', '5 mar. 30 set. 2014')).cuotas[4]!.fecha).toBe('2014-09-30');
  });

  it('la columna de días delante de la fecha no es el número de cuota', () => {
    const conDias = filasDe('paita-antes').map((l, k) => l.replace(/^\d+/, String(antes.cuotas[k]!.dias ?? 28)));
    expect(leerCronograma(conDias.join('\n')).dudosas).toEqual([]);
  });

  it('si el banco cobra por mes y pasa al lunes lo que vence en fin de semana, no hay nada que dudar', () => {
    const habil = (fecha: string) => mover(fecha, [1, 0, 0, 0, 0, 0, 2][new Date(fecha).getUTCDay()]!);
    const porMes = prestamo({ monto: 9000, tea: 0.4, cuotas: 24, conteo: 'meses' }).cuotas.map((c) => ({ ...c, fecha: habil(c.fecha) }));
    expect(comprobarPago(leerCronograma(tabla(porMes)), { fecha: '2026-01-20', monto: 3000, eleccion: null }).dudas).toEqual([]);
  });
});

describe('un banco que cobra por mes y repite los días ya pagados', () => {
  const antesPorMes = prestamo({ monto: 9000, tea: 0.3, cuotas: 24, conteo: 'meses' });
  const mes = 1.3 ** (1 / 12) - 1;

  it.each([1, 3, 10])('pagó %s días después de la cuota y la siguiente trae el mes completo', (dias) => {
    const suyo: Pago = { fecha: mover(antesPorMes.cuotas[5]!.fecha, dias), monto: 2500, eleccion: 'cuota' };
    const bien = comprobarPago(antesPorMes, suyo).esperado.cuotas;
    expect(comprobar(tabla(bien), antesPorMes, suyo)).toEqual({ dudas: [], hallazgos: [], reclamo: null });
    const mal = bien.map((c, k) => (k ? c : { ...c, interes: Number(((c.saldo + c.capital) * mes).toFixed(2)) }));
    expect(comprobar(tabla(mal), antesPorMes, suyo).hallazgos).toEqual(['dias-repetidos']);
  });

  it('si pagó el mismo día de la cuota, el mes completo está bien', () => {
    const suyo: Pago = { fecha: antesPorMes.cuotas[5]!.fecha, monto: 2500, eleccion: 'cuota' };
    expect(comprobar(tabla(comprobarPago(antesPorMes, suyo).esperado.cuotas), antesPorMes, suyo)).toEqual({ dudas: [], hallazgos: [], reclamo: null });
  });
});
