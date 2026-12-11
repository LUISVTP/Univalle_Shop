# Sesión, seguridad del API Gateway y seguimiento de pedidos

Esta ampliación cierra el pendiente de identidad del proyecto: la tienda ya no
se usa con un perfil recuperado por ID. Ahora hay inicio de sesión con correo
institucional, tokens firmados, autorización por dueño en el Gateway y consulta
de pedidos con su línea de tiempo.

## Flujo de sesión

```text
React ──POST /api/auth/login──▶ Gateway ──POST /auth/login──▶ user-services
                                  │                              │
                                  │◀──────── { token, user } ────┘
React guarda token + usuario
React ──Authorization: Bearer <token>──▶ Gateway
                                          ├─ valida firma HS256
                                          ├─ valida emisor y expiración
                                          └─ enruta al microservicio
```

- `user-services` emite el token con `node:crypto` (HMAC-SHA256) usando
  `AUTH_SECRET`. El formato es compatible con un JWT HS256:
  `header.payload.signature`.
- El token incluye `sub` (ID Mongo), `name`, `email`, `iss`, `iat` y `exp`.
- El Gateway verifica el token en un `AuthGuard` global. Las pocas rutas
  públicas se marcan con `@Public()`.
- El Gateway nunca acepta el `userId` del cuerpo para crear pedidos: lo
  reemplaza por el `sub` de la sesión.
- Antes de consultar, cancelar, pagar o agregar un pedido, el Gateway comprueba
  que el `userId` del pedido coincida con la sesión. La respuesta es `404` para
  no revelar pedidos de otros usuarios.

## Endpoints

| Método y ruta | Acceso | Descripción |
| --- | --- | --- |
| `POST /api/users` | Público | Registro con correo `@correounivalle.edu.co`. |
| `POST /api/auth/login` | Público | Valida dominio y contraseña; devuelve token y perfil. |
| `GET /api/auth/me` | Sesión | Perfil del usuario autenticado. |
| `GET /api/users/:id` | Dueño | Solo el propio perfil. |
| `GET /api/products`, `GET /api/products/:id`, `GET /api/products/:id/activity`, `GET /api/search` | Público | Catálogo y búsqueda de solo lectura. |
| `POST /api/products` | Sesión | Publicar un producto. |
| `GET /api/orders` | Sesión | Pedidos del usuario, más recientes primero. |
| `POST /api/orders` | Sesión | Crea un pedido; el comprador sale del token. |
| `GET /api/orders/:id` | Dueño | Estado actual del pedido. |
| `GET /api/orders/:id/events` | Dueño | Historial para el seguimiento. |
| `POST /api/orders/:id/cancel` | Dueño | Cancela un pedido propio. |
| `GET /api/orders/:id/summary` | Dueño | Agregación pedido + usuario + producto. |
| `POST /api/payments` | Dueño del pedido | Pago simulado. |
| `GET /api/payments/:id` | Dueño | Consulta de la transacción. |
| `GET /api/recommendations/:userId` y `POST .../preferences` | Dueño | Recomendaciones e intereses propios. |

## CQRS sin broker

La demo local no levanta Kafka. Por eso:

- `GET /api/orders/:id` usa la proyección y, si aún no existe, reconstruye el
  estado desde `order_events` y actualiza la vista.
- `GET /api/orders` combina la proyección con el historial de eventos del
  usuario, agrupado por `aggregateId`, para no ocultar pedidos recientes.
- `GET /api/orders/:id/events` siempre lee el event store, que es la fuente de
  verdad del seguimiento.

Con Kafka/RabbitMQ el consumidor sigue proyectando de forma asíncrona y las
consultas usan la vista sin dejar de ser consistentes con el historial.

## Variables de entorno

| Variable | Servicio | Uso |
| --- | --- | --- |
| `AUTH_SECRET` | `user-services`, `api-gateway` | Firma y verificación del token. Obligatorio cambiarlo en producción. |
| `AUTH_TOKEN_TTL_SECONDS` | `user-services` | Vigencia del token; 28800 s (8 h) por defecto. |
| `ALLOWED_EMAIL_DOMAIN` | `user-services` | Dominio institucional permitido. |

`docker compose` comparte el mismo valor de `AUTH_SECRET` entre ambos
contenedores mediante la variable de entorno del host.

## Límites conocidos

- El token se guarda en `localStorage` para simplificar la demo. En producción
  conviene una cookie `HttpOnly`, `Secure` y `SameSite`.
- La "verificación del correo institucional" consiste en validar el dominio y
  las credenciales. No se envía un enlace o código de verificación por correo.
- Faltan roles, refresh tokens, revocación de sesiones, recuperación de
  contraseña y limitación de intentos de login (rate limiting).
