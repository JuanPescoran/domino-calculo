/** Una cuota del cronograma. `saldo` es lo que queda por pagar de capital después de ella. */
export interface Cuota {
  n: number;
  fecha: string;
  dias: number | null;
  capital: number;
  interes: number;
  otros: number[];
  saldo: number;
}

export interface Cronograma {
  cuotas: Cuota[];
  /** Capital que se debía antes de la primera cuota de la lista. */
  debia: number;
  /** Indica si la columna del total ya incluye seguros y comisiones. */
  totalConOtros: boolean;
  /** Líneas con fecha que no se pudieron leer. */
  sinLeer: string[];
  /** Cuotas cuyas cifras no cuadran entre sí. Un banco no las publica así: casi siempre es una cifra mal copiada. */
  dudosas: Duda[];
  /** En qué columna vino cada cosa. Ayuda a leer otro cronograma del mismo banco. */
  formato?: Formato;
}

export interface Formato {
  ancho: number;
  capital: number;
  interes: number;
}

export interface Duda {
  cuota: number;
  /** `suma`: capital, interés y cargos no dan el total. `saldo`: la deuda no baja lo que dice el capital. */
  por: 'suma' | 'saldo';
}

/** Cómo cobra el interés el banco: por los días que pasaron o lo mismo cada mes. */
export interface Tasa {
  conteo: 'dias' | 'meses';
  porPeriodo: number;
  tea: number;
}

/** Una celda que no coincide con la cuenta. */
export interface Desvio {
  cuota: number;
  que: 'saldo' | 'interes';
  escrito: number;
  esperado: number;
}

export const suma = (valores: readonly number[]) => valores.reduce((t, v) => t + v, 0);
export const centimos = (x: number) => Math.round(x * 100 + Number.EPSILON) / 100;
export const totalDe = (c: Cuota) => centimos(c.capital + c.interes + suma(c.otros));

export function mediana(valores: readonly number[]): number {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = orden.length >> 1;
  return orden.length % 2 ? orden[medio]! : (orden[medio - 1]! + orden[medio]!) / 2;
}
