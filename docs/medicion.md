# Medición del comprobador de pagos anticipados

La escribe `pruebas/medicion.test.ts`, y la prueba falla si los números cambian. Cada fila son 500 préstamos inventados: de S/ 3,000 a S/ 60,000, de 12 a 48 cuotas, con TEA de 10 % a 90 %. Van por partes iguales con cinco formas de publicar el cronograma: la común, con fecha inicial y final en cada fila, sin columna de saldo, sin columna del total, y con los vencimientos de fin de semana pasados al lunes.

| Lo que hizo el banco | Marcados | Con la causa correcta y sin dudas | No se pudo leer | Error al calcular lo que se paga de más (mediana) |
|---|---|---|---|---|
| Todo bien | 0 | 500 | 0 | — |
| El pago nunca se aplicó | 500 | 500 | 0 | 0.3 % |
| Se usó para adelantar cuotas | 500 | 500 | 0 | 8.7 % |
| Llegó menos al capital | 500 | 500 | 0 | 0.1 % |
| Se redujo lo que no se pidió | 500 | 500 | 0 | 0.1 % |
| Subió la tasa | 500 | 500 | 0 | 1.0 % |
| Cobra dos veces los mismos días | 499 | 498 | 0 | 1.6 % |
| Un interés inflado en una cuota | 500 | 499 | 0 | 5.0 % |

## Cuando el banco lo hizo bien, pero el cronograma llega mal

| Qué pasó al copiar | Avisa que se revise | Pide copiarlo de nuevo | No lo nota, y no acusa | Culpa al banco | De ellas, con columna del total |
|---|---|---|---|---|---|
| El nuevo trae las columnas en otro orden | 2 | 4 | 494 | 0 | 0 |
| Un dígito mal en un monto del nuevo | 435 | 3 | 49 | 13 | 0 |
| Un dígito mal en una fecha del nuevo | 370 | 91 | 39 | 0 | 0 |
| Un dígito mal en una fecha del anterior | 401 | 75 | 24 | 0 | 0 |
| Falta una fila del nuevo | 397 | 60 | 43 | 0 | 0 |
| Falta una fila del anterior | 469 | 13 | 18 | 0 | 0 |

Sin la columna del total no hay con qué comparar: un interés mal copiado se ve igual que uno mal cobrado.

## Qué no dice

- El banco de estas pruebas es inventado. Hace sus cuentas con otro código, pero salió del mismo autor: un banco real puede tener una regla que aquí no está.
- De bancos reales hay cinco cronogramas publicados (Ripley, BBVA y Caja Paita) y cuatro repartos de un pago (esos tres y Caja Tacna). Todos cuadran.
- Falta probarlo con cronogramas de personas.
- Solo cambia una cosa a la vez: no prueba dos errores al copiar juntos.
- Solo soles, un pago anticipado a la vez y un préstamo al día, sin cuotas vencidas.
