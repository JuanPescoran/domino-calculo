import { describe, expect, it } from 'vitest';
import { ErrorDeEntrada } from '../src/index.ts';
import { azar, ERRORES, FORMAS, inventar, juzgar, type Falla } from './banco.ts';

const CASOS = 500;
const SEMILLA = 5_000_000;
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
const formaDe = (semilla: number) => FORMAS[semilla % FORMAS.length]!;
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
    const caso = inventar(s, falla, false, formaDe(s));
    const juicio = intentar(caso);
    if (!juicio) return [];
    const { hallados, deMas, dudas } = juicio;
    return [{ marcado: hallados.length > 0, acierta: !dudas && (falla === 'ninguno' ? !hallados.length : hallados.includes(falla)), error: caso.deMas > 10 ? Math.abs(deMas / caso.deMas - 1) * 100 : null }];
  });
  const errores = casos.flatMap((c) => (c.error === null ? [] : [c.error]));
  return { sinLeer: CASOS - casos.length, marcados: casos.filter((c) => c.marcado).length, aciertos: casos.filter((c) => c.acierta).length, error: errores.length ? mediana(errores) : null };
}

const COPIAS = ['orden', 'monto', 'fecha', 'fecha-anterior', 'fila', 'fila-anterior'] as const;
type Copia = (typeof COPIAS)[number];
const LO_COPIADO: Record<Copia, string> = {
  orden: 'El nuevo trae las columnas en otro orden',
  monto: 'Un dígito mal en un monto del nuevo',
  fecha: 'Un dígito mal en una fecha del nuevo',
  'fecha-anterior': 'Un dígito mal en una fecha del anterior',
  fila: 'Falta una fila del nuevo',
  'fila-anterior': 'Falta una fila del anterior',
};

/** Un cronograma correcto que llega mal: con otro orden o mal copiado. */
function copiar(semilla: number, copia: Copia) {
  const [caso, r] = [inventar(semilla, 'ninguno', copia === 'orden', formaDe(semilla)), azar(semilla + 7)];
  const donde = copia.endsWith('anterior') ? 'antes' : 'despues';
  let texto = caso[donde];
  if (copia.startsWith('fila')) {
    const filas = texto.split('\n');
    filas.splice(r.entero(0, filas.length - 1), 1);
    texto = filas.join('\n');
  } else if (copia !== 'orden') {
    const trozo = r.uno([...texto.matchAll(copia === 'monto' ? /(?<=\t)[\d,]+\.\d\d/g : /\d\d\/\d\d\/\d{4}/g)].filter((m, _, todos) => m[0].length > 5 || todos.every((t) => t[0].length <= 5)));
    const lugar = trozo.index + r.uno([...trozo[0]].flatMap((d, k) => (/\d/.test(d) ? [k] : [])));
    texto = texto.slice(0, lugar) + ((Number(texto[lugar]) + r.entero(1, 9)) % 10) + texto.slice(lugar + 1);
  }
  const juicio = intentar({ ...caso, [donde]: texto });
  if (!juicio) return 'no lee';
  return juicio.dudas ? 'avisa' : juicio.hallados.length ? 'acusa' : 'calla';
}

describe('medición', () => {
  it('encuentra los errores sembrados y no acusa sin motivo', { timeout: 300_000 }, async () => {
    const filas = ERRORES.map((falla) => ({ falla, ...medir(falla) }));
    const copias = COPIAS.map((copia) => {
      const salidas = semillas.map((s) => ({ que: copiar(s, copia), forma: formaDe(s) }));
      const veces = (que: string) => salidas.filter((x) => x.que === que).length;
      const conTotal = salidas.filter((x) => x.que === 'acusa' && x.forma !== 'sin-total').length;
      return { copia, avisa: veces('avisa'), noLee: veces('no lee'), calla: veces('calla'), acusa: veces('acusa'), conTotal };
    });
    expect(filas[0]!.marcados).toBe(0);
    for (const f of filas) expect(f.aciertos, f.falla).toBeGreaterThanOrEqual(CASOS * 0.97);
    for (const c of copias) expect(c.conTotal, c.copia).toBeLessThanOrEqual(CASOS * 0.01);
    await expect(
      [
        '# Medición del comprobador de pagos anticipados',
        '',
        `La escribe \`pruebas/medicion.test.ts\`, y la prueba falla si los números cambian. Cada fila son ${CASOS} préstamos inventados: de S/ 3,000 a S/ 60,000, de 12 a 48 cuotas, con TEA de 10 % a 90 %. Van por partes iguales con cinco formas de publicar el cronograma: la común, con fecha inicial y final en cada fila, sin columna de saldo, sin columna del total, y con los vencimientos de fin de semana pasados al lunes.`,
        '',
        '| Lo que hizo el banco | Marcados | Con la causa correcta y sin dudas | No se pudo leer | Error al calcular lo que se paga de más (mediana) |',
        '|---|---|---|---|---|',
        ...filas.map((f) => `| ${NOMBRES[f.falla]} | ${f.marcados} | ${f.aciertos} | ${f.sinLeer} | ${f.error === null || f.falla === 'ninguno' ? '—' : `${f.error.toFixed(1)} %`} |`),
        '',
        '## Cuando el banco lo hizo bien, pero el cronograma llega mal',
        '',
        '| Qué pasó al copiar | Avisa que se revise | Pide copiarlo de nuevo | No lo nota, y no acusa | Culpa al banco | De ellas, con columna del total |',
        '|---|---|---|---|---|---|',
        ...copias.map((c) => `| ${LO_COPIADO[c.copia]} | ${c.avisa} | ${c.noLee} | ${c.calla} | ${c.acusa} | ${c.conTotal} |`),
        '',
        'Sin la columna del total no hay con qué comparar: un interés mal copiado se ve igual que uno mal cobrado.',
        '',
        '## Qué no dice',
        '',
        '- El banco de estas pruebas es inventado. Hace sus cuentas con otro código, pero salió del mismo autor: un banco real puede tener una regla que aquí no está.',
        '- De bancos reales hay cinco cronogramas publicados (Ripley, BBVA y Caja Paita) y cuatro repartos de un pago (esos tres y Caja Tacna). Todos cuadran.',
        '- Falta probarlo con cronogramas de personas.',
        '- Solo cambia una cosa a la vez: no prueba dos errores al copiar juntos.',
        '- Solo soles, un pago anticipado a la vez y un préstamo al día, sin cuotas vencidas.',
        '',
      ].join('\n'),
    ).toMatchFileSnapshot('../docs/medicion.md');
  });
});
