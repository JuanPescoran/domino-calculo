# Medición del comprobador de pagos anticipados

La escribe `pruebas/prestamo/medicion.test.ts`, y la prueba falla si los números cambian. Cada fila son 200 préstamos inventados: de S/ 3,000 a S/ 60,000, de 12 a 48 cuotas, con TEA de 10 % a 90 %.

| Lo que hizo el banco | Marcados | Con la causa correcta | No se pudo leer | Error al calcular lo que se paga de más (mediana) |
|---|---|---|---|---|
| Todo bien | 0 | 200 | 0 | — |
| El pago nunca se aplicó | 200 | 200 | 0 | 0.4 % |
| Se usó para adelantar cuotas | 200 | 200 | 0 | 8.9 % |
| Llegó menos al capital | 200 | 200 | 0 | 0.2 % |
| Se redujo lo que no se pidió | 200 | 200 | 0 | 0.5 % |
| Subió la tasa | 200 | 200 | 0 | 1.2 % |
| Cobra dos veces los mismos días | 200 | 200 | 0 | 1.4 % |
| Un interés inflado en una cuota | 200 | 200 | 0 | 8.9 % |

Con un dígito mal copiado en un cronograma correcto: avisa que se revise en 182 casos, no lo nota en 17 y culpa al banco en 1.

## Qué no dice

- El banco de estas pruebas es inventado. Hace sus cuentas con otro código, pero salió del mismo autor: un banco real puede tener una regla que aquí no está.
- De bancos reales hay cinco cronogramas publicados (Ripley, BBVA y Caja Paita) y cuatro repartos de un pago (esos tres y Caja Tacna). Todos cuadran.
- Falta probarlo con cronogramas de personas.
- Solo soles, un pago anticipado a la vez y un préstamo al día, sin cuotas vencidas.
- Con dos o tres cuotas por pagar y otro orden de columnas, puede no reconocerlas.
