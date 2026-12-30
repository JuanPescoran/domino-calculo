# Medición del comprobador de pagos anticipados

La escribe `pruebas/prestamo/medicion.test.ts`, y la prueba falla si los números cambian. Cada fila son 200 préstamos inventados: de S/ 3,000 a S/ 60,000, de 12 a 48 cuotas, con TEA de 10 % a 90 %.

| Lo que hizo el banco | Marcados | Con la causa correcta | No se pudo leer | Error al calcular lo que se paga de más (mediana) |
|---|---|---|---|---|
| Todo bien | 0 | 199 | 1 | — |
| El pago nunca se aplicó | 200 | 200 | 0 | 0.3 % |
| Se usó para adelantar cuotas | 200 | 200 | 0 | 7.6 % |
| Llegó menos al capital | 200 | 200 | 0 | 0.0 % |
| Se redujo lo que no se pidió | 199 | 199 | 1 | 0.1 % |
| Subió la tasa | 199 | 199 | 1 | 0.6 % |
| Cobra dos veces los mismos días | 200 | 200 | 0 | 0.7 % |
| Un interés inflado en una cuota | 199 | 199 | 1 | 3.4 % |

Con un dígito mal copiado en un cronograma correcto: avisa que se revise en 194 casos, no lo nota en 5 y culpa al banco en 1.

## Qué no dice

- El banco de estas pruebas es inventado. Hace sus cuentas con otro código, pero salió del mismo autor: un banco real puede tener una regla que aquí no está.
- De bancos reales hay cinco cronogramas publicados (Ripley, BBVA y Caja Paita) y cuatro repartos de un pago (esos tres y Caja Tacna). Todos cuadran.
- Falta probarlo con cronogramas de personas.
- Solo soles, un pago anticipado a la vez y un préstamo al día, sin cuotas vencidas.
- Con dos o tres cuotas por pagar puede no reconocer las columnas. En ese caso lo dice.
