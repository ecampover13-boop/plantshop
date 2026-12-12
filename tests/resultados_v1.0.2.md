# Resultados de pruebas – versión 1.0.2
 
Fecha: (fecha de hoy)
Ejecutado por: Roberto Campoverde
Comando: node tests/compra_concurrente.js 1
 
## Salida
CP-29  compra A: APROBADA | compra B: RECHAZADA (stock insuficiente) | stock final: 0  =>  CUMPLE
CP-30  compra de 5 sin stock: RECHAZADA (stock insuficiente) | la base rechazó stock negativo (CHECK)  =>  CUMPLE
 
## Conclusión
| Caso | Resultado |
|---|---|
| CP-29 | CUMPLE / NO CUMPLE |
| CP-30 | CUMPLE / NO CUMPLE |
