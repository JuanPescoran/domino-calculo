/** Entrada que no se puede calcular. `campo` dice qué dato corregir. */
export class ErrorDeEntrada extends Error {
  constructor(
    readonly campo: string,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorDeEntrada';
  }
}
