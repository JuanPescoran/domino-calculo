import { describe, expect, it } from 'vitest';
import { normalizar, sacarFechas } from '../../src/prestamo/fechas';

describe('fechas', () => {
  it.each([
    ['03/02/2021', '2021-02-03'],
    ['3-2-21', '2021-02-03'],
    ['03.02.2021', '2021-02-03'],
    ['2021-02-03', '2021-02-03'],
    ['3 de setiembre de 2021', '2021-09-03'],
    ['03-Set-21', '2021-09-03'],
    ['03 sep. 2021', '2021-09-03'],
  ])('lee %s', (texto, esperada) => {
    expect(sacarFechas(`5 ${texto} 100.00`).fechas).toEqual([esperada]);
  });

  it('rechaza un día que no existe', () => {
    expect(normalizar('30/02/2021')).toBeNull();
  });

  it('no confunde montos con fechas', () => {
    expect(sacarFechas('1 11986.99 1013.01 152.29 8.97 10.00').fechas).toEqual([]);
  });
});
