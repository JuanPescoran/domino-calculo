import { describe, expect, it } from 'vitest';
import { ErrorDeEntrada } from '../../src/prestamo';
import { azar, ERRORES, inventar, juzgar, type Falla } from './banco';

const CASOS = 200;
const SEMILLA = 50_000;
const NOMBRES: Record<Falla, string> = {
  ninguno: 'Todo bien',
  'sin-aplicar': 'El pago nunca se aplicó',
  adelanto: 'Se usó para adelantar cuotas',
  capital: 'Llegó menos al capital',
  eleccion: 'Se redujo lo que no se pidió',
  tasa: 'Subió la tasa',
  'dias-repetidos': 'Cobra dos veces los mismos días',
  cuota: 'Un interés inflado en una cuota',
};
const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;
const semillas = Array.from({ length: CASOS }, (_, k) => SEMILLA + k);

function intentar(caso: ReturnType<typeof inventar>) {
  try {
    return juzgar(caso);
  } catch (e) {
    if (e instanceof ErrorDeEntrada) return null;
    throw e;
  }
}

function medir(falla: Falla) {
  const casos = semillas.flatMap((s) => {
    const caso = inventar(s, falla);
    const juicio = intentar(caso);
    if (!juicio) return [];
    const { hallados, deMas } = juicio;
    return [{ marcado: hallados.length > 0, acierta: falla === 'ninguno' ? !hallados.length : hallados.includes(falla), error: caso.deMas > 10 ? Math.abs(deMas / caso.deMas - 1) * 100 : null }];
  });
  const errores = casos.flatMap((c) => (c.error === null ? [] : [c.error]));
  return { sinLeer: CASOS - casos.length, marcados: casos.filter((c) => c.marcado).length, aciertos: casos.filter((c) => c.acierta).length, error: errores.length ? mediana(errores) : null };
}

/** Cambia un dígito de un monto del cronograma nuevo, como al copiar mal. */
function malCopiar(semilla: number) {
  const [caso, r] = [inventar(semilla, 'ninguno'), azar(semilla + 7)];
  const montos = [...caso.despues.matchAll(/(?<=\t)[\d,]+\.\d\d/g)].filter((m) => m[0].length > 5);
  const monto = r.uno(montos);
  const lugar = monto.index + r.uno([...monto[0]].flatMap((d, k) => (/\d/.test(d) ? [k] : [])));
  const otro = String((Number(caso.despues[lugar]) + r.entero(1, 9)) % 10);
  const juicio = intentar({ ...caso, despues: caso.despues.slice(0, lugar) + otro + caso.despues.slice(lugar + 1) });
  return !juicio || juicio.dudas ? 'avisa' : juicio.hallados.length ? 'acusa' : 'calla';
}

describe('medición', () => {
  it('encuentra los errores sembrados y no acusa sin motivo', { timeout: 60_000 }, async () => {
    const filas = ERRORES.map((falla) => ({ falla, ...medir(falla) }));
    const copias = semillas.map(malCopiar);
    const veces = (que: string) => copias.filter((c) => c === que).length;
    expect(filas[0]!.marcados).toBe(0);
    for (const f of filas) expect(f.aciertos, f.falla).toBeGreaterThanOrEqual(CASOS * 0.97);
    expect(veces('acusa')).toBeLessThanOrEqual(CASOS * 0.02);
    await expect(
      [
        '# Medición del comprobador de pagos anticipados',
        '',
        `La escribe \`pruebas/prestamo/medicion.test.ts\`, y la prueba falla si los números cambian. Cada fila son ${CASOS} préstamos inventados: de S/ 3,000 a S/ 60,000, de 12 a 48 cuotas, con TEA de 10 % a 90 %.`,
        '',
        '| Lo que hizo el banco | Marcados | Con la causa correcta | No se pudo leer | Error al calcular lo que se paga de más (mediana) |',
        '|---|---|---|---|---|',
        ...filas.map((f) => `| ${NOMBRES[f.falla]} | ${f.marcados} | ${f.aciertos} | ${f.sinLeer} | ${f.error === null || f.falla === 'ninguno' ? '—' : `${f.error.toFixed(1)} %`} |`),
        '',
        `Con un dígito mal copiado en un cronograma correcto: avisa que se revise en ${veces('avisa')} casos, no lo nota en ${veces('calla')} y culpa al banco en ${veces('acusa')}.`,
        '',
        '## Qué no dice',
        '',
        '- El banco de estas pruebas es inventado. Hace sus cuentas con otro código, pero salió del mismo autor: un banco real puede tener una regla que aquí no está.',
        '- De bancos reales hay cinco cronogramas publicados (Ripley, BBVA y Caja Paita) y cuatro repartos de un pago (esos tres y Caja Tacna). Todos cuadran.',
        '- Falta probarlo con cronogramas de personas.',
        '- Solo soles, un pago anticipado a la vez y un préstamo al día, sin cuotas vencidas.',
        '- Con dos o tres cuotas por pagar puede no reconocer las columnas. En ese caso lo dice.',
        '',
      ].join('\n'),
    ).toMatchFileSnapshot('../../docs/medicion.md');
  });
});
