/// <reference types="vite/client" />
import { leerCronograma } from '../../src/prestamo/leer';
import type { Cronograma } from '../../src/prestamo/tipos';

const BANCOS = import.meta.glob<string>('./bancos/*.txt', { query: '?raw', import: 'default', eager: true });

export const textoDe = (nombre: string) => BANCOS[`./bancos/${nombre}.txt`]!;
export const cronogramaDe = (nombre: string) => leerCronograma(textoDe(nombre));

interface Datos {
  monto: number;
  tea: number;
  cuotas: number;
  conteo: 'dias' | 'meses';
  seguro?: number;
  desde?: string;
}

/** Arma un préstamo de cuota fija, sin usar el código que se está probando. */
export function prestamo({ monto, tea, cuotas, conteo, seguro = 0, desde = '2025-03-12' }: Datos): Cronograma {
  const fecha = (k: number) => {
    const d = new Date(`${desde}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + k);
    return d.toISOString().slice(0, 10);
  };
  const dias = (k: number) => (Date.parse(fecha(k)) - Date.parse(fecha(k - 1))) / 86_400_000;
  const factor = (k: number) => (1 + tea) ** (conteo === 'dias' ? dias(k) / 360 : 1 / 12) - 1;
  const redondo = (x: number) => Number(x.toFixed(2));
  const correr = (fija: number) => {
    let saldo = monto;
    return Array.from({ length: cuotas }, (_, i) => {
      const [interes, otro] = [redondo(saldo * factor(i + 1)), redondo(saldo * seguro)];
      const capital = i + 1 === cuotas ? saldo : redondo(fija - interes - otro);
      saldo = redondo(saldo - capital);
      return { n: i + 1, fecha: fecha(i + 1), dias: i ? dias(i + 1) : null, capital, interes, otros: seguro ? [otro] : [], saldo };
    });
  };
  let [bajo, alto] = [0, monto * 2];
  for (let paso = 0; paso < 40; paso++) {
    const medio = (bajo + alto) / 2;
    const ultima = correr(medio).at(-1)!;
    if (ultima.capital > medio - ultima.interes) bajo = medio;
    else alto = medio;
  }
  return { cuotas: correr(redondo(alto)), debia: monto, totalConOtros: true, sinLeer: [], dudosas: [] };
}
