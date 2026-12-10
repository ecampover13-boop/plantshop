# PlantShop v1.0.1

## Puesta en marcha
1. `npm install` (instala también `connect-pg-simple` y `qrcode`).
2. Revisa tu `.env` con `.env.example` (añade `PG_POOL_MAX`, `MFA_REQUIRED` y `MFA_ENC_KEY`).
3. `npm start`. Al iniciar, la app agrega solas las columnas MFA y la tabla `session`
   (o ejecuta `database/migracion_v1.0.1.sql`).
4. Pruebas automatizadas: `npm test` (BD simulada; escribe los registros en `tests/resultados/`).

## Correcciones de la auditoría (v1.0.0 → v1.0.1)
| Defecto | Corrección | Dónde |
|---|---|---|
| H-01 CSRF | Token por sesión (`csurf`) exigido en todo POST; los formularios llevan `_csrf` y los `fetch` el encabezado `CSRF-Token` | `src/app.js`, vistas, `public/js/app.js` |
| H-02 Carrito no atómico | Suma y límite de stock en una sola sentencia SQL | `cartController.js` |
| H-03 Fuerza bruta | 5 intentos fallidos por minuto y por IP; el sexto recibe HTTP 429 | `middlewares/rateLimit.js`, `authController.js` |
| H-04 Sesiones en memoria | Sesiones en PostgreSQL (`connect-pg-simple`) | `src/app.js` |
| H-05 Cabeceras | CSP, X-Frame-Options, nosniff, Referrer-Policy; sin X-Powered-By | `middlewares/security.js` |
| H-06 Caída del proceso | `try/catch` en `locals` y `pool.connect()` dentro del `try` en el checkout | `middlewares/auth.js`, `orderController.js` |
| H-07 Contraseñas | Mínimo 8, letras y números, lista de contraseñas comunes | `authController.js` |
| H-08 Redondeo | Un único cálculo en centavos para carrito y checkout | `utils/money.js` |
| H-09 Menú admin | Resalta por prefijo de ruta | `admin/partials/head.ejs` |
| H-10 Listados | Paginación de 15 filas en productos, pedidos y usuarios | `adminController.js` |
| T-04 Estados | Máquina de estados validada; transición inválida → HTTP 409 | `adminController.js` |
| Cambio | MFA TOTP (RFC 6238), códigos de respaldo, pool de 25 conexiones | `mfaController.js`, `utils/totp.js`, `config/db.js` |

## MFA
- `MFA_REQUIRED=admin` (por defecto): el administrador debe activarla en su primer ingreso (QR + código).
- Los clientes pueden activarla desde el enlace «MFA» del encabezado.
- Si se pierde el autenticador: usar un código de respaldo o `npm run mfa:reset -- correo@dominio.com`.

## Ventanas emergentes
Los mensajes (registro exitoso, ingreso, cierre de sesión, pedido registrado, producto guardado, errores de
contraseña o de formulario, confirmación antes de eliminar) usan un modal de Bootstrap (`#psModal`).
Desde el código: `flash(req, 'success', 'Título', 'Texto')` antes de redirigir, o `popup(res, 'error', 'Título', 'Texto')` antes de renderizar.
