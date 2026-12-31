import { describe, expect, it } from 'vitest';
import { comprobarPago, contar, ErrorDeEntrada, leerCronograma, redactarReclamo, type Cronograma, type Pago } from '../src/index.ts';
import { cronogramaDe, prestamo, textoDe } from './ayuda.ts';

const antes = cronogramaDe('paita-antes');
const pago: Pago = { fecha: '2022-02-27', monto: 3000, eleccion: 'plazo' };
const desdeCuota = (n: number) => leerCronograma(textoDe('paita-antes').trim().split('\n').slice(n).join('\n'), antes);
const cambiarInteres = (c: Cronograma, k: number, soles: number): Cronograma => ({
  ...c,
  cuotas: c.cuotas.map((x, i) => (i === k ? { ...x, interes: x.interes + soles } : x)),
});

function campoDelError(calcular: () => unknown): string {
  try {
    calcular();
  } catch (e) {
    return e instanceof ErrorDeEntrada ? e.campo : String(e);
  }
  return 'no avisó';
}

describe('comprobar un pago', () => {
  it('cuenta los días desde la última cuota pagada, o desde el desembolso si aún no hay ninguna', () => {
    const enLaPrimera = comprobarPago(cronogramaDe('ripley'), { fecha: '2023-06-21', monto: 1000, eleccion: null }).reparto;
    expect(enLaPrimera).toMatchObject({ debia: 8000, dias: 20 });
    expect(enLaPrimera.interes).toBeCloseTo(8000 * (1.1594 ** (20 / 360) - 1), 1);
    expect(enLaPrimera.pendientes[0]!.n).toBe(1);

    const elDiaDeLaCuota = comprobarPago(antes, { ...pago, fecha: '2022-02-03' }).reparto;
    expect(elDiaDeLaCuota).toMatchObject({ debia: 7469.14, dias: 0, interes: 0, capital: 3000 });
    expect(elDiaDeLaCuota.pendientes[0]!.n).toBe(13);
  });

  it('perdona hasta un sol de diferencia en la deuda, y pasado eso dice cuánto falta', () => {
    const nuevo = cronogramaDe('paita-menos-plazo');
    const conDeudaMayor = (soles: number): Cronograma => ({
      ...nuevo,
      debia: nuevo.debia + soles,
      cuotas: nuevo.cuotas.map((c, k) => ({ ...c, saldo: k === nuevo.cuotas.length - 1 ? 0 : c.saldo + soles, capital: k === nuevo.cuotas.length - 1 ? c.capital + soles : c.capital })),
    });
    expect(comprobarPago(antes, pago, conDeudaMayor(0.9)).hallazgos).toEqual([]);
    const v = comprobarPago(antes, pago, conDeudaMayor(1.5));
    expect(v.hallazgos).toEqual([{ que: 'capital', falta: 1.5, debes: 4624.8, deberias: 4623.3, cuotaIncluida: null }]);
    expect(redactarReclamo(pago, v)).toContain('Al capital le faltan S/ 1.50');
  });

  it('reclama un interés de más en una cuota, y no uno de menos', () => {
    const nuevo = cronogramaDe('paita-menos-plazo');
    expect(comprobarPago(antes, pago, cambiarInteres(nuevo, 2, 3)).hallazgos).toEqual([{ que: 'cuota', desvio: { cuota: 16, escrito: 90.91, esperado: 87.91 } }]);
    expect(comprobarPago(antes, pago, cambiarInteres(nuevo, 2, -3))).toMatchObject({ hallazgos: [], deMas: 0 });
  });

  it('una cifra dudosa del cronograma anterior frena el reclamo solo si es de una cuota por pagar', () => {
    const conError = (bien: string, mal: string) => {
      const v = comprobarPago(leerCronograma(textoDe('paita-antes').replace(bien, mal)), pago, cronogramaDe('paita-menos-cuota'));
      return { dudas: v.dudas, reclamo: redactarReclamo(pago, v) };
    };
    expect(conError('174.14', '194.14')).toEqual({ dudas: [{ donde: 'antes', cuota: 13, por: 'suma' }], reclamo: null });
    expect(conError('304.27', '804.27')).toEqual({ dudas: [], reclamo: expect.stringContaining('se redujo el monto de la cuota') });
  });

  it('dice qué dato corregir cuando no se puede calcular', () => {
    const sinPagar = { ...cronogramaDe('paita-menos-plazo'), cuotas: antes.cuotas.slice(0, 12) };
    const inmediato = leerCronograma(textoDe('paita-menos-plazo').replace('03/04/2022', '03/03/2022'));
    expect(campoDelError(() => leerCronograma('sin tabla'))).toBe('cronograma');
    expect(campoDelError(() => comprobarPago(antes, pago, sinPagar))).toBe('nuevo');
    expect(campoDelError(() => comprobarPago(antes, { ...pago, monto: 1500 }, inmediato))).toBe('monto');
    expect(campoDelError(() => comprobarPago(cronogramaDe('ripley'), { ...pago, fecha: '2023-05-31' }))).toBe('fecha');
  });
});

describe('contarlo', () => {
  it('si el pago no pasa de dos cuotas pide la constancia, y si pasa cita el artículo 29', () => {
    const reclamo = (monto: number, cubiertas: number) => {
      const suyo: Pago = { fecha: '2022-02-03', monto, eleccion: 'plazo' };
      const v = comprobarPago(antes, suyo, desdeCuota(13 + cubiertas));
      expect(v.hallazgos).toMatchObject([{ que: 'adelanto', cuotas: cubiertas }]);
      return redactarReclamo(suyo, v)!;
    };
    expect(reclamo(1467.66, 2)).toContain('pido la constancia de mi elección');
    expect(reclamo(1467.66, 2)).not.toContain('artículo 29');
    expect(reclamo(2300, 3)).toContain('artículo 29');
    expect(reclamo(2300, 3)).not.toContain('constancia');
  });

  it('cada hallazgo dice lo que cobraron y lo que corresponde, sin cruzarlos', () => {
    expect(contar({ que: 'sin-aplicar', debes: 7469.14, deberias: 4623.3 })).toBe('El pago no aparece en el cronograma nuevo: la deuda sigue en S/ 7,469.14 y debería ser S/ 4,623.30.');
    expect(contar({ que: 'mes-completo', cobrado: 174.14, corresponde: 149.02, dias: 24 })).toBe('Cobraron el interés del mes completo, S/ 174.14, y hasta el día del pago solo habían pasado 24 días: corresponden S/ 149.02.');
    expect(contar({ que: 'tasa', antes: 0.3449, despues: 0.4 })).toBe('La tasa subió de 34.49 % a 40.00 % al año.');
    expect(contar({ que: 'dias-repetidos', cuota: 14, cobrado: 250, corresponde: 135.13 })).toBe('La cuota 14 vuelve a cobrar los días que ya se pagaron con el adelanto: dice S/ 250.00 de interés y corresponden S/ 135.13.');
    expect(contar({ que: 'cuota', desvio: { cuota: 16, escrito: 90.91, esperado: 87.91 } })).toBe('La cuota 16 cobra S/ 90.91 de interés y corresponden S/ 87.91.');
  });
});

describe('no culpar al banco por leer mal', () => {
  it('un cronograma correcto con otras columnas en otro orden no acusa al banco', () => {
    const filas = textoDe('paita-menos-plazo').trim().split('\n').slice(1).map((l) => l.split('\t'));
    const conTotalAntes = filas.map(([n, fecha, capital, interes, seguro, itf, total, saldo]) => [n, fecha, capital, total, seguro, itf, interes, saldo].join('\t')).join('\n');
    expect(comprobarPago(antes, pago, leerCronograma(conTotalAntes, antes)).hallazgos).toEqual([]);
  });

  it('una fila con una fecha que no existe se devuelve aparte', () => {
    const texto = textoDe('paita-menos-cuota').replace('03/02/2023', '30/02/2023');
    expect(leerCronograma(texto).sinLeer).toEqual([expect.stringContaining('30/02/2023')]);
  });

  it('el día de la semana delante de la fecha no se toma como marzo', () => {
    const texto = textoDe('bbva').replace('1 30/05/2014', '1 mar. 30/05/2014');
    expect(leerCronograma(texto).cuotas[0]!.fecha).toBe('2014-05-30');
  });

  it('una fecha de pago en otro formato se rechaza', () => {
    expect(campoDelError(() => comprobarPago(cronogramaDe('ripley'), { ...pago, fecha: '03/03/2024' }))).toBe('fecha');
  });

  it('si el banco cobra por mes y se paga el día de la cuota, la siguiente cobra un mes', () => {
    const porMes = prestamo({ monto: 9000, tea: 0.4, cuotas: 24, conteo: 'meses' });
    const [pagada, siguiente] = [porMes.cuotas[3]!, porMes.cuotas[4]!];
    const primera = comprobarPago(porMes, { fecha: pagada.fecha, monto: 3000, eleccion: 'plazo' }).esperado.cuotas[0]!;
    expect(primera.interes / (primera.saldo + primera.capital)).toBeCloseTo(siguiente.interes / pagada.saldo, 4);
  });
});
