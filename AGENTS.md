# Dominó: el cálculo

Autonomía: 1

## Comandos

- `npm ci` instala con candado.
- `npm run tipos`, `npm run pruebas`, `npm run compilar`: todo tiene que pasar.

## Mapa

- `src/index.ts` la única puerta: lo que no sale por ahí no se usa afuera.
- `src/leer.ts` y `fechas.ts` leen la tabla. `tasa.ts` halla la tasa. `pago.ts` reparte y rearma. `comprobar.ts` compara. `reclamo.ts` lo cuenta.
- `pruebas/bancos/` cronogramas publicados por bancos. `pruebas/banco.ts` un banco inventado que se equivoca a pedido.
- `docs/medicion.md` lo escribe una prueba. `docs/decisiones.md` por qué está así.

## Reglas

- Sin librerías, pantalla, red, reloj ni azar. `pruebas/limites.test.ts` lo comprueba.
- Quitar o cambiar algo que sale por `src/index.ts` rompe a `domino`: pide un número mayor de versión.
- Español de Perú. Identificadores sin ñ ni tildes. Cifras con punto decimal y coma de miles.
- Sin comentarios, salvo documentación de funciones públicas.
- Una entrada mala lanza `ErrorDeEntrada` con el campo y cómo corregirlo.
- La duda va a favor del banco: no se acusa sin poder sostenerlo.
- Un cronograma de una persona real no entra al repositorio, ni sin nombre.
- Los PR apuntan a `main`.
