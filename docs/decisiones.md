# Decisiones

Qué se eligió, por qué y qué se dejó de lado. Las de la pantalla están en [domino](https://github.com/JuanPescoran/domino/blob/main/docs/decisiones.md).

| Decisión | Por qué | Qué se descartó |
|---|---|---|
| El lector reconoce cada columna por la cuenta, no por su título | Cada banco le pone otro nombre y al copiar de un PDF el título se pierde. Capital y saldo forman una cadena; el interés es el que da una tasa constante | Una lista de nombres por banco |
| Los ejemplos que publican los bancos son los datos de prueba | Son cronogramas reales de forma y no tienen datos de nadie | Pedir cronogramas de personas para probar |
| Una fila que no se pudo leer se devuelve aparte | Callarla daría un veredicto con cuotas de menos | Ignorarla o detener todo |
| Una cuota cuyas cifras no suman, o cuyo saldo no baja lo que dice el capital, se marca como mal copiada | El sistema de un banco no imprime eso. Sirve para no culpar al banco de un error al copiar, y servirá igual si una foto se lee con IA | Tratarla como error del banco |
| El segundo cronograma prueba primero el orden de columnas del primero, y solo lo acepta si esa columna se parece al interés de antes | Con dos o tres cuotas no se distingue el interés del seguro. Pero confiar en el orden sin comprobarlo acusaba al banco en 90 de 500 casos cuando el orden cambiaba | Confiar siempre en el orden del primero |
| Una fecha se da por mal copiada si el interés sale de otro número entero de días y la cuota siguiente lo compensa | El banco calcula con la fecha verdadera, así que sus propios intereses delatan el error al copiar. Un interés inflado de verdad no se compensa en la siguiente | Comparar cuántos días hay entre cuotas: los fines de semana y los meses sin pago lo engañan |
| Una cuota que no se pudo leer frena el reclamo | Antes se perdía sin aviso y parecía que el banco había recortado el plazo | Avisar solo en la lista de líneas sin leer |
| La tasa sale del propio cronograma | Nadie la sabe de memoria y la del aviso no siempre es la del préstamo. En los cinco ejemplos sale la que publica el banco, con dos decimales | Pedirla en un formulario |
| Se prueban dos formas de contar el interés, por días y por mes, y gana la que falla en menos cuotas | Con la mediana del error, una tasa alta contada por días parecía contada por mes: los meses de 31 días la engañaban | Suponer siempre días |
| El capital esperado es un rango: entre cobrar solo el interés y cobrar además los seguros y comisiones del mes | Los bancos no coinciden: Ripley no descuenta nada más, BBVA cobra el seguro por días y Caja Paita el mes completo | Elegir una forma y acusar a los demás |
| Un pago de hasta dos cuotas, contando la del mes, se trata como posible adelanto | Es la regla del [artículo 29 del reglamento de la SBS](https://www.bn.com.pe/transparenciabn/transparencia-financiera/Res-SBS-3274-2017-Reglamento-Gestion-Conducta-Mercado.pdf) | Exigir siempre que baje la deuda |
| La comparación usa el capital mínimo del rango y un margen de S/ 1 | Así la duda va a favor del banco: lo que se marca se puede sostener en un reclamo | Usar el capital máximo y acusar por centavos |
| El banco puede tomar el pago como si incluyera la cuota de ese mes, o no | Caja Paita y Caja Tacna saltan esa cuota y BBVA no. Se prueban los dos caminos y vale el que más se acerca | Suponer uno |
| Si nadie preguntó qué reducir, corresponde reducir el número de cuotas | Lo dice el artículo 29 | Dejarlo sin veredicto |
| No hay texto de reclamo si una cifra parece mal copiada, o si lo que falta es casi una cuota | Lo segundo pasa cuando la persona escribe el pago sin restar la cuota del mes. Un reclamo equivocado le hace perder tiempo y razón | Redactarlo con una advertencia |
| El código decide y no hay IA en esta parte | Es una cuenta con una sola respuesta. La IA solo haría falta para leer una foto, y estas mismas pruebas de suma dirían si leyó bien | Preguntarle a un modelo si el banco cobró bien |
| El cálculo vive en su propio repositorio | Decisión de Juan: cada parte, un repositorio. Aquí se prueba y se versiona sola, y otra aplicación lo puede usar | Un solo repositorio con carpetas separadas |
| Se entrega como paquete en Releases, no en npm | No pide otra cuenta, y el candado de quien lo instala guarda la huella del archivo. Desde npm 12 hay que permitir a propósito los paquetes que vienen de una dirección: `domino` lo hace en su `.npmrc`, solo para lo que pide directamente | npm, para cuando lo use alguien más. Una dependencia de git: también está bloqueada de fábrica y además compila al instalar |
| Solo el último paso del flujo «Versión» puede escribir, y no ejecuta código del repositorio | Un permiso de escritura junto a las pruebas dejaría que una dependencia mala publicara por su cuenta | Un solo trabajo con todos los permisos |
| Las rutas internas terminan en `.ts` y al compilar pasan a `.js` | Así el paquete se abre con Node sin un empaquetador | Rutas sin extensión, que solo entienden Vite y parecidos |
