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
  /** Sin columna de saldo, la deuda sale de sumar los capitales y una fila que falte la cambia toda. */
  conSaldo: boolean;
}

export interface Duda {
  cuota: number;
  /** `suma`: capital, interés y cargos no dan el total. `saldo`: la deuda no baja lo que dice el capital. `fecha`: no existe o no calza con el interés. `fila`: falta una cuota o no se pudo leer. */
  por: 'suma' | 'saldo' | 'fecha' | 'fila';
}

/** Cómo cobra el interés el banco: por los días que pasaron o lo mismo cada mes. */
export interface Tasa {
  conteo: 'dias' | 'meses';
  porPeriodo: number;
  tea: number;
}

/** Un interés que no coincide con la cuenta. */
export interface Desvio {
  cuota: number;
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
