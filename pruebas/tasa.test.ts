import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hallarTasa, revisarCuotas } from '../../src/prestamo/tasa';
import type { Cronograma } from '../../src/prestamo/tipos';
import { cronogramaDe, prestamo } from './ayuda';

describe('hallar la tasa', () => {
  it.each([
    ['ripley', 15.94],
    ['bbva', 15],
    ['paita-antes', 34.49],
    ['paita-menos-cuota', 34.49],
    ['paita-menos-plazo', 34.49],
  ])('%s: sale la TEA que publica el banco', (banco, tea) => {
    const tasa = hallarTasa(cronogramaDe(banco));
    expect(tasa.conteo).toBe('dias');
    expect(tasa.tea * 100).toBeCloseTo(tea, 2);
  });

  it('halla la tasa de cualquier préstamo, cuente por días o por meses', () =>
    fc.assert(
      fc.property(fc.integer({ min: 2000, max: 90000 }), fc.integer({ min: 8, max: 110 }), fc.integer({ min: 6, max: 72 }), fc.constantFrom('dias' as const, 'meses' as const), (monto, tea, cuotas, conteo) => {
        const tasa = hallarTasa(prestamo({ monto, tea: tea / 100, cuotas, conteo }));
        expect(Math.abs(tasa.tea * 100 - tea)).toBeLessThan(0.1);
        expect(tasa.conteo).toBe(conteo);
      }),
      { seed: 7, numRuns: 150 },
    ));

  it('con la tasa anterior, un interés cambiado entre cuatro cuotas no la mueve', () => {
    const tasa = hallarTasa(cronogramaDe('paita-antes'));
    const c = cronogramaDe('paita-menos-plazo');
    const [a, b, ...otras] = c.cuotas.slice(-4);
    const cortas = { ...c, debia: a!.saldo + a!.capital, cuotas: [a!, { ...b!, interes: b!.interes * 1.2 }, ...otras] };
    expect(hallarTasa(cortas, tasa)).toBe(tasa);
    expect(revisarCuotas(cortas, tasa).map((d) => d.cuota)).toEqual([b!.n]);
  });

  it('si el banco cuenta por meses, una primera cuota de 21 días cobra 21 de 30', () => {
    const c = prestamo({ monto: 9000, tea: 0.4, cuotas: 12, conteo: 'meses' });
    const interes = Number((9000 * (1.4 ** (21 / 360) - 1)).toFixed(2));
    const corta = { ...c, cuotas: c.cuotas.map((x, k) => (k ? x : { ...x, dias: 21, interes })) };
    expect(revisarCuotas(corta, hallarTasa(corta))).toEqual([]);
  });

  it('pide más cuotas cuando no alcanza', () => {
    const c = cronogramaDe('bbva');
    expect(() => hallarTasa({ ...c, cuotas: c.cuotas.slice(0, 1) })).toThrow('al menos dos cuotas');
  });
});

describe('revisar las cuotas', () => {
  it.each(['ripley', 'bbva', 'paita-antes', 'paita-menos-cuota', 'paita-menos-plazo'])('%s: nada que marcar', (banco) => {
    const c = cronogramaDe(banco);
    expect(revisarCuotas(c, hallarTasa(c))).toEqual([]);
  });

  const cambiar = (c: Cronograma, k: number, cambio: Partial<Cronograma['cuotas'][number]>): Cronograma => ({
    ...c,
    cuotas: c.cuotas.map((x, i) => (i === k ? { ...x, ...cambio } : x)),
  });

  it('señala la cuota con un interés cambiado, y solo esa', () => {
    const c = cronogramaDe('ripley');
    for (let k = 0; k < c.cuotas.length - 2; k++) {
      const malo = cambiar(c, k, { interes: c.cuotas[k]!.interes + 3 });
      expect(revisarCuotas(malo, hallarTasa(malo)).map((d) => [d.cuota, d.que])).toEqual([[k + 1, 'interes']]);
    }
  });

  it('señala un saldo que no baja lo que dice el capital', () => {
    const c = cambiar(cronogramaDe('bbva'), 4, { saldo: 7921.77 });
    expect(revisarCuotas(c, hallarTasa(c))[0]).toEqual({ cuota: 5, que: 'saldo', escrito: 7921.77, esperado: 7821.77 });
  });
});
