import { describe, expect, it } from 'vitest';
import { leerCronograma } from '../src/leer.ts';
import { suma, totalDe } from '../src/tipos.ts';
import { cronogramaDe, textoDe } from './ayuda.ts';

describe('leer un cronograma', () => {
  it.each([
    ['ripley', 36, 8000, 2069.86],
    ['bbva', 12, 13000, 1030.58],
    ['paita-antes', 24, 13000, 4492.16],
    ['paita-menos-cuota', 11, 4623.3, 755.07],
    ['paita-menos-plazo', 8, 4623.3, 502.92],
  ])('%s: cuotas, deuda e intereses', (banco, cuotas, debia, intereses) => {
    const c = cronogramaDe(banco);
    expect(c.cuotas).toHaveLength(cuotas);
    expect(c.debia).toBeCloseTo(debia, 2);
    expect(suma(c.cuotas.map((x) => x.interes))).toBeCloseTo(intereses, 1);
    expect(suma(c.cuotas.map((x) => x.capital))).toBeCloseTo(debia, 1);
    expect(c.cuotas.at(-1)!.saldo).toBeCloseTo(0, 2);
    expect(c.sinLeer).toEqual([]);
  });

  it.each(['ripley', 'bbva', 'paita-antes'])('%s: basta con pegar cuatro cuotas seguidas', (banco) => {
    const [completo, lineas] = [cronogramaDe(banco), textoDe(banco).trim().split('\n').slice(1)];
    for (let k = 0; k + 4 <= lineas.length; k++) {
      const parte = leerCronograma(lineas.slice(k, k + 4).join('\n'));
      const columnas = ({ n, capital, interes, otros }: (typeof parte.cuotas)[number]) => ({ n, capital, interes, otros });
      expect(parte.cuotas.map(columnas)).toEqual(completo.cuotas.slice(k, k + 4).map(columnas));
    }
  });

  it('separa los seguros aunque la cuota no los incluya', () => {
    const c = cronogramaDe('ripley');
    expect(c.cuotas[0]!.otros).toEqual([24]);
    expect(totalDe(c.cuotas[0]!)).toBe(293.15);
  });

  it('acepta la tabla con cada celda en su línea', () => {
    const filas = textoDe('paita-antes').split('\n').slice(1).join('\n');
    expect(leerCronograma(filas.replace(/\t/g, '\n'))).toEqual(leerCronograma(filas));
  });

  it('acepta S/ y separadores de tabla', () => {
    const texto = textoDe('paita-antes').replace(/\t(?=[\d,]+\.)/g, ' | S/ ');
    expect(leerCronograma(texto)).toEqual(cronogramaDe('paita-antes'));
  });

  it('acepta las cuotas de abajo hacia arriba', () => {
    const texto = textoDe('bbva').trim().split('\n').reverse().join('\n');
    expect(leerCronograma(texto).cuotas).toEqual(cronogramaDe('bbva').cuotas);
  });

  it('con dos cuotas, sigue el orden del cronograma anterior', () => {
    const corto = '5\t06/03/2025\t3,042.05\t1,654.09\t73.54\t9.13\t1,736.76\n6\t06/04/2025\t1,387.96\t1,387.96\t52.35\t4.16\t1,444.47';
    const anterior = { ...cronogramaDe('ripley'), formato: { ancho: 5, capital: 1, interes: 2, conSaldo: true } };
    expect(leerCronograma(corto, anterior).cuotas.map((c) => c.interes)).toEqual([73.54, 52.35]);
  });

  it('si el orden cambió, lo reconoce de nuevo', () => {
    expect(leerCronograma(textoDe('bbva'), { ...cronogramaDe('ripley'), formato: { ancho: 6, capital: 2, interes: 1, conSaldo: true } })).toEqual(cronogramaDe('bbva'));
  });

  it('sin número de cuota, las cuenta en orden', () => {
    const texto = textoDe('ripley').replace(/^\d+ /gm, '');
    expect(leerCronograma(texto).cuotas).toEqual(cronogramaDe('ripley').cuotas);
  });

  it('no necesita la columna del saldo', () => {
    const texto = textoDe('paita-antes').split('\n').map((l) => l.split('\t').slice(0, -1).join('\t')).join('\n');
    expect(leerCronograma(texto).debia).toBeCloseTo(13000, 2);
  });

  it('usa el desembolso para contar los días de la primera cuota', () => {
    const c = leerCronograma(`Desembolso 03/02/2021 S/ 13,000.00\n${textoDe('paita-antes')}`);
    expect(c.cuotas[0]!.dias).toBe(28);
    expect(c.sinLeer).toEqual([]);
  });

  it('sabe que el total del banco puede no incluir los seguros', () => {
    const texto = textoDe('ripley').replaceAll('293.15', '');
    const filas = cronogramaDe('ripley').cuotas.map((c, k) => `${texto.split('\n')[k + 1]} ${(c.capital + c.interes).toFixed(2)}`);
    expect(leerCronograma(filas.slice(0, -1).join('\n'))).toMatchObject({ totalConOtros: false, dudosas: [{ cuota: 36, por: 'fila' }] });
  });

  it.each([
    ['un interés', '304.27', '804.27', [{ cuota: 3, por: 'suma' }]],
    ['un capital', '445.82', '448.82', [{ cuota: 5, por: 'suma' }, { cuota: 5, por: 'saldo' }]],
  ])('señala %s mal copiado', (_, bien, mal, dudosas) => {
    expect(cronogramaDe('paita-antes').dudosas).toEqual([]);
    expect(leerCronograma(textoDe('paita-antes').replace(bien, mal)).dudosas).toEqual(dudosas);
  });

  it('una cifra mal copiada se nota aunque solo queden tres cuotas', () => {
    const lineas = textoDe('paita-antes').trim().split('\n').slice(-3).join('\n');
    for (const [bien, mal] of [['692.58', '697.58'], ['36.26', '86.26'], ['710.48\n', '770.48\n'], ['710.48\n', '710.98\n'], ['733.83', '133.83']] as const) {
      const c = leerCronograma(lineas.replace(bien, mal));
      expect(c.dudosas, mal).not.toEqual([]);
      expect(c.cuotas[1]!.capital).toBe(mal === '697.58' ? 697.58 : 692.58);
    }
  });

  it('avisa qué fila no pudo leer', () => {
    const texto = textoDe('paita-antes').replace('\t424.57\t', '\t\t');
    expect(leerCronograma(texto).sinLeer[0]).toContain('03/05/2021');
  });

  it.each([
    ['', 'No encontré las cuotas'],
    ['hola, adelanté 3,000.00 soles el 27/02/2022', 'No encontré las cuotas'],
    [`${textoDe('paita-antes')}${textoDe('paita-menos-cuota')}`, 'Hay dos cuotas con la fecha'],
  ])('explica por qué no pudo', (texto, mensaje) => {
    expect(() => leerCronograma(texto)).toThrow(mensaje);
  });
});
