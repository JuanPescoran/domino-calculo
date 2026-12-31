const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'se', 'oct', 'nov', 'dic'];
const NOMBRE = String.raw`(?:ene|feb|mar|abr|may|jun|jul|ago|sep?t?|oct|nov|dic)[a-z]*\.?`;
const ANIO = String.raw`(?:(?:19|20)\d{2}|\d{2})`;
/** Una fecha escrita de cualquiera de las formas que usan los bancos. */
export const FECHA = new RegExp(
  [
    String.raw`(?<![\d.,])\d{4}-\d{1,2}-\d{1,2}(?!\d)`,
    String.raw`(?<![\d.,])\d{1,2}([/.\-])\d{1,2}\1${ANIO}(?![\d,]|\.\d)`,
    String.raw`(?<![\d.,])\d{1,2}[/.\- ](?:de )?${NOMBRE}[/.\- ](?:del? )?${ANIO}(?![\d,]|[./\-]\d|[/.\- ](?:de )?${NOMBRE})`,
  ].join('|'),
  'gi',
);

/** Encuentra las fechas de una línea, con día primero como se escriben en el Perú. */
export function sacarFechas(linea: string): { fechas: string[]; resto: string } {
  const fechas: string[] = [];
  const resto = linea.replace(FECHA, (texto) => {
    const fecha = normalizar(texto);
    if (fecha) fechas.push(fecha);
    return fecha ? ' ' : texto;
  });
  return { fechas, resto };
}

/** Pasa una fecha escrita a AAAA-MM-DD, o devuelve null si no existe. */
export function normalizar(texto: string): string | null {
  const partes = texto.toLowerCase().replace(/\bdel?\b/g, ' ').split(/[/\-.\s]+/).filter(Boolean);
  if (partes.length !== 3) return null;
  const [d, m, a] = partes[0]!.length === 4 ? [partes[2]!, partes[1]!, partes[0]!] : [partes[0]!, partes[1]!, partes[2]!];
  const mes = /^\d+$/.test(m) ? Number(m) : MESES.findIndex((nombre) => m.startsWith(nombre)) + 1;
  const anio = a.length === 2 ? 2000 + Number(a) : Number(a);
  const dia = new Date(Date.UTC(anio, mes - 1, Number(d)));
  if (dia.getUTCMonth() !== mes - 1 || dia.getUTCDate() !== Number(d)) return null;
  return dia.toISOString().slice(0, 10);
}

/** Dice si es un día que existe, escrito como AAAA-MM-DD. */
export const esFecha = (texto: string) => /^\d{4}-\d{2}-\d{2}$/.test(texto) && normalizar(texto) === texto;

export const diasEntre = (desde: string, hasta: string) => (Date.parse(hasta) - Date.parse(desde)) / 86_400_000;
