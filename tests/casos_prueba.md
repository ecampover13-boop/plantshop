# Casos de prueba de compra concurrente (SC-06)
 
| ID | Caso | Datos | Resultado esperado |
|---|---|---|---|
| CP-29 | Dos compras simultáneas de la última unidad | Producto con stock 1; dos compras de 1 unidad al mismo tiempo | Solo una compra se aprueba; stock final 0, nunca negativo |
| CP-30 | Compra con stock insuficiente y protección de la base | Producto con stock 0; compra de 5 unidades; intento directo de stock -1 | La compra se rechaza; la base rechaza el stock negativo (CHECK) |
 
Relacionados con SC-01 (#1).
