import { describe, expect, it } from 'vitest';
import { comprobarPago, contar, hallarTasa, leerCronograma, redactarReclamo, type Pago } from '../src/index.ts';
import { recalcular } from '../src/pago.ts';
import { cronogramaDe, textoDe } from './ayuda.ts';

const antes = cronogramaDe('paita-antes');
const pago: Pago = { fecha: '2022-02-27', monto: 3000, eleccion: 'plazo' };
const filas = (banco: string, desde: number) => textoDe(banco).trim().split('\n').slice(1).filter((l) => Number(l.split('\t')[0]) >= desde).join('\n');
const juzgar = (texto: string, cambio: Partial<Pago> = {}) => comprobarPago(antes, { ...pago, ...cambio }, leerCronograma(texto));

describe('cuando el banco lo hizo bien', () => {
  it.each([
    ['paita-menos-plazo', 'plazo'],
    ['paita-menos-plazo', null],
    ['paita-menos-cuota', 'cuota'],
  ] as const)('%s, si se pidió %s', (banco, eleccion) => {
    const v = juzgar(textoDe(banco), { eleccion });
    expect(v).toMatchObject({ hallazgos: [], dudas: [], deMas: 0, saltoCuota: true });
    expect(redactarReclamo({ ...pago, eleccion }, v)).toBeNull();
  });

  it('también si pasaron dos meses y la lista ya empieza más adelante', () => {
    expect(juzgar(filas('paita-menos-cuota', 16), { eleccion: 'cuota' }).hallazgos).toEqual([]);
  });

  it('también si el cronograma nuevo repite las cuotas ya pagadas', () => {
    const completo = `${textoDe('paita-antes').trim().split('\n').slice(0, 13).join('\n')}\n${filas('paita-menos-plazo', 14)}`;
    expect(juzgar(completo)).toMatchObject({ hallazgos: [], dudas: [], deMas: 0 });
  });

  it('sin cronograma nuevo, dice cómo debería quedar', () => {
    const v = comprobarPago(antes, pago);
    expect(v.nuevo).toBeNull();
    expect(v.esperado.cuotas.length).toBeLessThan(v.sinPago.cuotas.length);
    expect(v.esperado.total + pago.monto).toBeLessThan(v.sinPago.total);
  });
});

describe('cuando algo no cuadra', () => {
  it('el pago nunca se aplicó', () => {
    const v = juzgar(filas('paita-antes', 13));
    expect(v.hallazgos).toEqual([{ que: 'sin-aplicar', debes: 7469.14, deberias: 4623.3 }]);
    expect(v.deMas).toBeGreaterThan(3000);
  });

  it('el pago se usó para adelantar cuotas', () => {
    expect(juzgar(filas('paita-antes', 17)).hallazgos[0]).toMatchObject({ que: 'adelanto', cuotas: 4 });
  });

  it('se redujo lo que no se pidió', () => {
    const v = juzgar(textoDe('paita-menos-cuota'));
    expect(v.hallazgos).toEqual([{ que: 'eleccion', pedida: 'plazo', aplicada: 'cuota', pidio: true }]);
    expect(v.deMas).toBeCloseTo(268, -1);
  });

  it('si nadie preguntó, tocaba reducir el número de cuotas', () => {
    const [h] = juzgar(textoDe('paita-menos-cuota'), { eleccion: null }).hallazgos;
    expect(contar(h!)).toContain('Nadie preguntó qué reducir');
  });

  it('si el monto incluía la cuota del mes, pide revisarlo antes de reclamar', () => {
    const conCuota = { ...pago, monto: 3733.83 };
    const v = comprobarPago(antes, conCuota, leerCronograma(textoDe('paita-menos-plazo')));
    expect(v.hallazgos).toMatchObject([{ que: 'capital', falta: 733.79, cuotaIncluida: 733.83 }]);
    expect(contar(v.hallazgos[0]!)).toContain('réstala y vuelve a comprobar');
    expect(redactarReclamo(conCuota, v)).toBeNull();
  });

  it('reconoce cuando cobraron el interés del mes completo', () => {
    const debe = 6914.44 - (3000 - 733.83);
    const nuevas = recalcular(antes, hallarTasa(antes), { fecha: '2022-03-03', debe, pendientes: antes.cuotas.slice(13) }, 'plazo');
    const v = comprobarPago(antes, pago, { ...antes, debia: debe, cuotas: nuevas });
    expect(v.hallazgos).toEqual([{ que: 'mes-completo', cobrado: 174.14, corresponde: 149.02, dias: 24 }]);
  });

  it('no culpa al banco de una cifra mal copiada', () => {
    const v = juzgar(textoDe('paita-menos-plazo').replace('87.91', '97.91'));
    expect(v.dudas).toEqual([{ donde: 'nuevo', cuota: 16, por: 'suma' }]);
    expect(redactarReclamo(pago, v)).toBeNull();
  });

  it('desconfía si la deuda bajó más que lo pagado', () => {
    const inmediato = textoDe('paita-menos-plazo').replace('03/04/2022', '03/03/2022');
    expect(() => juzgar(inmediato, { monto: 1500 })).toThrow('bajó más de lo que escribiste');
  });

  it('redacta el reclamo con las cifras y el pedido', () => {
    expect(redactarReclamo(pago, juzgar(textoDe('paita-menos-cuota')))).toMatchInlineSnapshot(`
      "El 27/02/2022 hice un pago anticipado de S/ 3,000.00 a mi préstamo. Comparé el cronograma anterior con el nuevo y encontré esto:

      - Se pidió reducir el número de cuotas y se redujo el monto de la cuota.

      Ese día debía S/ 7,469.14 de capital y se habían generado S/ 149.02 de interés en 24 días.

      Hasta el final del préstamo pagaría cerca de S/ 267.12 de más.

      Pido que corrijan la aplicación del pago desde el 27/02/2022, me entreguen el cronograma corregido y me envíen la liquidación que muestre cuánto fue a capital, a interés, a seguros y a comisiones.

      Me baso en el artículo 29 del Reglamento de Gestión de Conducta de Mercado (Resolución SBS N.° 3274-2017)."
    `);
  });
});
