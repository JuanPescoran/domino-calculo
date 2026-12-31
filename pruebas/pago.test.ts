import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { modelarCargos, montoPara, recalcular, repartir, type Pago } from '../../src/prestamo/pago';
import { hallarTasa } from '../../src/prestamo/tasa';
import { centimos, suma, totalDe, type Cronograma, type Tasa } from '../../src/prestamo/tipos';
import { cronogramaDe, prestamo } from './ayuda';

const teaDe = (tea: number): Tasa => ({ conteo: 'dias', porPeriodo: (1 + tea) ** (1 / 360) - 1, tea });
const quedan = (fecha: string, saldo: number, siguiente: string, otros: number[]): Cronograma => ({
  debia: saldo + 100,
  totalConOtros: true,
  sinLeer: [],
  dudosas: [],
  cuotas: [
    { n: 1, fecha, dias: 30, capital: 100, interes: 10, otros, saldo },
    { n: 2, fecha: siguiente, dias: 30, capital: 100, interes: 10, otros, saldo: saldo - 100 },
  ],
});

describe('repartir el pago', () => {
  it.each([
    ['BBVA', quedan('2019-04-04', 9161.28, '2019-05-06', [4.25, 10]), 0.15, { fecha: '2019-04-12', monto: 1500 }, 28.5, 1469.81],
    ['Caja Paita', cronogramaDe('paita-antes'), 0.3449, { fecha: '2022-02-27', monto: 3000 }, 149.02, 2845.84],
    ['Caja Tacna', quedan('2017-10-24', 612.36, '2017-11-24', [0.45]), 0.2534, { fecha: '2017-10-30', monto: 300 }, 2.31, 297.6],
    ['Banco Ripley', quedan('2023-01-25', 11572.79, '2023-02-25', []), 1.0199 ** 12 - 1, { fecha: '2023-02-23', monto: 1700 }, 222.59, 1477.41],
  ])('%s: interés y capital de su propio ejemplo', (_, antes, tea, pago, interes, capital) => {
    const r = repartir(antes, teaDe(tea), { ...pago, eleccion: null });
    expect(r.interes).toBeCloseTo(interes, 1);
    expect(capital).toBeGreaterThanOrEqual(r.capitalMinimo - 0.1);
    expect(capital).toBeLessThanOrEqual(r.capital + 0.02);
  });

  it('hasta dos cuotas puede tomarse como adelanto', () => {
    const c = cronogramaDe('paita-antes');
    const con = (monto: number) => repartir(c, hallarTasa(c), { fecha: '2022-02-27', monto, eleccion: null }).esAdelanto;
    expect([con(1467.66), con(1467.67)]).toEqual([true, false]);
  });

  it.each<[Partial<Pago>, string]>([
    [{ monto: 0 }, 'Escribe cuánto adelantaste'],
    [{ monto: 9000 }, 'el préstamo se cancela'],
    [{ monto: 100 }, 'no alcanza ni para el interés'],
    [{ fecha: '2030-01-01' }, 'posterior a la última cuota'],
    [{ fecha: '2021-02-20' }, 'Falta la cuota anterior'],
  ])('explica un pago que no se puede calcular', (cambio, mensaje) => {
    const c = cronogramaDe('paita-antes');
    expect(() => repartir(c, hallarTasa(c), { fecha: '2022-02-27', monto: 3000, eleccion: null, ...cambio })).toThrow(mensaje);
  });
});

describe('reconocer los cargos', () => {
  it.each([
    ['ripley', 5000, 30, 15],
    ['bbva', 9161.28, 8, 11.69],
    ['paita-antes', 5000, 8, 4.99],
  ])('%s', (banco, saldo, dias, cargo) => {
    expect(modelarCargos(cronogramaDe(banco))(saldo, dias)).toBeCloseTo(cargo, 1);
  });
});

describe('armar el cronograma nuevo', () => {
  const antes = cronogramaDe('paita-antes');
  const inicio = { fecha: '2022-02-27', debe: 4623.3, pendientes: antes.cuotas.slice(13) };

  it.each([
    ['cuota', 'paita-menos-cuota'],
    ['plazo', 'paita-menos-plazo'],
  ] as const)('menos %s: a menos de 15 céntimos del que publica Caja Paita', (eleccion, banco) => {
    const publicado = cronogramaDe(banco).cuotas;
    const armado = recalcular(antes, hallarTasa(antes), inicio, eleccion);
    expect(armado.map((c) => c.fecha)).toEqual(publicado.map((c) => c.fecha));
    armado.forEach((c, k) => expect(Math.abs(c.saldo - publicado[k]!.saldo)).toBeLessThan(0.15));
    expect(totalDe(armado[0]!)).toBeCloseTo(totalDe(publicado[0]!), 1);
  });

  it('siempre termina en cero, y acortar nunca sale más caro que bajar la cuota', () =>
    fc.assert(
      fc.property(fc.integer({ min: 3000, max: 60000 }), fc.integer({ min: 10, max: 100 }), fc.integer({ min: 12, max: 48 }), fc.double({ min: 0.1, max: 0.8, noNaN: true }), fc.constantFrom('dias' as const, 'meses' as const), (monto, tea, cuotas, parte, conteo) => {
        const c = prestamo({ monto, tea: tea / 100, cuotas, conteo, seguro: 0.001 });
        const [tasa, k] = [hallarTasa(c), cuotas >> 1];
        const desde = { fecha: c.cuotas[k]!.fecha, debe: centimos(c.cuotas[k]!.saldo * parte), pendientes: c.cuotas.slice(k + 1) };
        const [cuota, plazo] = [recalcular(c, tasa, desde, 'cuota'), recalcular(c, tasa, desde, 'plazo')];
        const intereses = (x: typeof cuota) => suma(x.map((y) => y.interes));
        expect([cuota.at(-1)!.saldo, plazo.at(-1)!.saldo]).toEqual([0, 0]);
        expect(cuota).toHaveLength(desde.pendientes.length);
        expect(intereses(plazo)).toBeLessThanOrEqual(intereses(cuota) + 0.1);
        expect(cuota.every((x) => x.capital > 0)).toBe(true);
      }),
      { seed: 11, numRuns: 100 },
    ));
});

describe('cuánto adelantar', () => {
  const antes = cronogramaDe('paita-antes');
  const tasa = hallarTasa(antes);
  const quedarian = (monto: number) => {
    const { debia, capital, pendientes } = repartir(antes, tasa, { fecha: '2022-02-27', monto, eleccion: 'plazo' });
    return recalcular(antes, tasa, { fecha: '2022-02-27', debe: centimos(debia - capital), pendientes }, 'plazo').length;
  };

  it('con ese monto quedan justo esas cuotas, y con dos soles menos queda una más', () => {
    for (let quedan = 1; quedan < 12; quedan++) {
      const monto = montoPara(antes, tasa, '2022-02-27', quedan);
      expect(quedarian(monto)).toBe(quedan);
      if (quedan < 11) expect(quedarian(monto - 2)).toBe(quedan + 1);
    }
  });

  it('nada para seguir igual, y toda la deuda con su interés para cancelar', () => {
    expect(montoPara(antes, tasa, '2022-02-27', 12)).toBe(0);
    expect(montoPara(antes, tasa, '2022-02-27', 0)).toBe(7618.16);
  });
});
