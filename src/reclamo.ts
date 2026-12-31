import type { Hallazgo, Veredicto } from './comprobar.ts';
import type { Eleccion, Pago } from './pago.ts';

export const soles = (x: number) => `S/ ${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const porciento = (x: number) => `${(x * 100).toFixed(2)} %`;
export const fechaCorta = (fecha: string) => fecha.split('-').reverse().join('/');
const REDUCIR: Record<Eleccion, string> = { plazo: 'el número de cuotas', cuota: 'el monto de la cuota' };

/** Explica un hallazgo en una frase, con sus cifras. */
export function contar(h: Hallazgo): string {
  switch (h.que) {
    case 'sin-aplicar':
      return `El pago no aparece en el cronograma nuevo: la deuda sigue en ${soles(h.debes)} y debería ser ${soles(h.deberias)}.`;
    case 'adelanto':
      return `El pago se usó para cubrir las próximas ${h.cuotas} cuotas. La deuda quedó en ${soles(h.debes)}; si hubiera ido al capital, sería ${soles(h.deberias)}.`;
    case 'capital':
      return `Al capital le faltan ${soles(h.falta)}: la deuda quedó en ${soles(h.debes)} y debería ser ${soles(h.deberias)}.${h.cuotaIncluida === null ? '' : ` Es casi lo mismo que una cuota de ${soles(h.cuotaIncluida)}: si el monto que escribiste la incluía, réstala y vuelve a comprobar.`}`;
    case 'mes-completo':
      return `Cobraron el interés del mes completo, ${soles(h.cobrado)}, y hasta el día del pago solo habían pasado ${h.dias} días: corresponden ${soles(h.corresponde)}.`;
    case 'eleccion':
      return h.pidio
        ? `Se pidió reducir ${REDUCIR[h.pedida]} y se redujo ${REDUCIR[h.aplicada]}.`
        : `Nadie preguntó qué reducir. En ese caso toca reducir ${REDUCIR[h.pedida]}, y se redujo ${REDUCIR[h.aplicada]}.`;
    case 'tasa':
      return `La tasa subió de ${porciento(h.antes)} a ${porciento(h.despues)} al año.`;
    case 'dias-repetidos':
      return `La cuota ${h.cuota} vuelve a cobrar los días que ya se pagaron con el adelanto: dice ${soles(h.cobrado)} de interés y corresponden ${soles(h.corresponde)}.`;
    case 'cuota':
      return `La cuota ${h.desvio.cuota} cobra ${soles(h.desvio.escrito)} de interés y corresponden ${soles(h.desvio.esperado)}.`;
  }
}

/** Redacta el reclamo listo para copiar. Es null si todo cuadra o si antes hay que revisar lo que se escribió. */
export function redactarReclamo(pago: Pago, { hallazgos, reparto, deMas, dudas }: Veredicto): string | null {
  const porRevisar = dudas.length > 0 || hallazgos.some((h) => h.que === 'capital' && h.cuotaIncluida !== null);
  if (!hallazgos.length || porRevisar) return null;
  const posible = reparto.esAdelanto && hallazgos.some((h) => h.que === 'adelanto' || h.que === 'sin-aplicar');
  return [
    `El ${fechaCorta(pago.fecha)} hice un pago anticipado de ${soles(pago.monto)} a mi préstamo. Comparé el cronograma anterior con el nuevo y encontré esto:`,
    hallazgos.map((h) => `- ${contar(h)}`).join('\n'),
    `Ese día debía ${soles(reparto.debia)} de capital y se habían generado ${soles(reparto.interes)} de interés en ${reparto.dias} días.`,
    deMas > 1 ? `Hasta el final del préstamo pagaría cerca de ${soles(deMas)} de más.` : '',
    `Pido que corrijan la aplicación del pago desde el ${fechaCorta(pago.fecha)}, me entreguen el cronograma corregido y me envíen la liquidación que muestre cuánto fue a capital, a interés, a seguros y a comisiones.`,
    posible
      ? 'El pago no pasa de dos cuotas. Si lo tomaron como adelanto, pido la constancia de mi elección.'
      : 'Me baso en el artículo 29 del Reglamento de Gestión de Conducta de Mercado (Resolución SBS N.° 3274-2017).',
  ].filter(Boolean).join('\n\n');
}
