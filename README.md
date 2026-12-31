# Dominó: el cálculo

[![CI](https://github.com/JuanPescoran/domino-calculo/actions/workflows/ci.yml/badge.svg)](https://github.com/JuanPescoran/domino-calculo/actions/workflows/ci.yml)

Lee un cronograma de préstamo, halla su tasa y comprueba si el banco aplicó bien un pago anticipado. Sin pantalla, sin internet y sin librerías: recibe texto y devuelve un veredicto.

La aplicación que lo usa está en [domino](https://github.com/JuanPescoran/domino). · **In English:** the calculation core of Dominó. It parses a pasted loan schedule with no column mapping, infers the interest rate, rebuilds the schedule after a prepayment and explains what the bank got wrong. Zero dependencies.

## Usarlo

```
npm install https://github.com/JuanPescoran/domino-calculo/releases/download/v1.1.1/domino-calculo-1.1.1.tgz
```

Con npm 12 o superior agrega `--allow-remote=root`: npm ya no baja paquetes de una dirección si no lo permites.

```ts
import { comprobarPago, contar, leerCronograma, redactarReclamo } from 'domino-calculo';

const antes = leerCronograma(textoDeAntes);
const nuevo = leerCronograma(textoNuevo, antes);
const pago = { fecha: '2026-12-22', monto: 2000, eleccion: 'plazo' } as const;

const veredicto = comprobarPago(antes, pago, nuevo);
veredicto.hallazgos.map(contar); // «Al capital le faltan S/ 863.56: la deuda quedó en…»
redactarReclamo(pago, veredicto); // el texto para el banco, o null si todo cuadra
```

| Función | Qué contesta |
|---|---|
| `leerCronograma(texto, anterior?)` | Qué cuotas hay en esa tabla, y cuáles parecen mal copiadas |
| `hallarTasa(cronograma)` | Qué tasa cobra y si la cuenta por días o por meses |
| `montoPara(antes, tasa, fecha, quedan)` | Cuánto adelantar para que queden esas cuotas |
| `comprobarPago(antes, pago, nuevo?)` | Cómo debía quedar y qué hizo mal el banco |
| `redactarReclamo(pago, veredicto)` | Qué escribir |

Una entrada que no se puede calcular lanza `ErrorDeEntrada`, con el campo y cómo corregirlo.

## Qué tan bien funciona

[La medición](docs/medicion.md) la escribe una prueba y falla si los números cambian. Con los cronogramas que publican Ripley, BBVA y Caja Paita sale la misma TEA que dicen ellos. **Falta probarlo con cronogramas de personas.**

## Trabajar en él

```
npm ci
npm run pruebas
npm run compilar
```

Una versión nueva: cambia el número en `package.json`, fusiona y crea un Release con la etiqueta `vX.Y.Z` desde la página de GitHub, o sube solo la etiqueta. El flujo «Versión» prueba, empaca y deja ahí el archivo. Nunca reemplaza uno que ya está: un número publicado no cambia.

[Por qué está hecho así](docs/decisiones.md) · Licencia MIT.
