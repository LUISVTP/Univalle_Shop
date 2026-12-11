# UnivalleShop

Tienda universitaria de demostración para Desarrollo de Software 3: **seis microservicios NestJS, API Gateway, MongoDB independiente por servicio y frontend React con TypeScript**. Capas de dominio, aplicación e infraestructura, puertos y adaptadores.

| Aplicación | Funcionalidad disponible |
| --- | --- |
| `services/user-services` | Registro e **inicio de sesión** con correo institucional, hash scrypt, token firmado y consulta de perfil. |
| `services/catalog-service` | Crear, listar y consultar productos; consumidor de actividad de pedidos. |
| `services/orders-service` | Crear/cancelar pedidos, historial de eventos, pedidos por usuario y reconstrucción de vistas CQRS. |
| `services/payments-service` | Pagos **simulados**, importe obtenido de pedidos e idempotencia por pedido. |
| `services/search-service` | Índice Mongo propio, búsqueda sin distinción de acentos y filtro de precio. |
| `services/recommendations-service` | Intereses persistidos y sugerencias con razones explicables. |
| `services/api-gateway` | Entrada REST `/api`, **validación de sesión**, autorización por dueño, enrutamiento y agregación. |
| `frontend` | React: inicio de sesión, catálogo, búsqueda, publicación, perfil, seguimiento de pedidos, recomendaciones y carrito. |

## Probar localmente

Con Node.js 24 y npm, desde la raíz:

```powershell
node scripts/verify.mjs --install
node scripts/full-stack.mjs --smoke
node scripts/full-stack.mjs
```

El último comando mantiene una demo en **http://127.0.0.1:3207** y Gateway en http://127.0.0.1:3200. Crea productos y seis MongoDB temporales; imprime el correo y la contraseña del usuario de prueba para iniciar sesión, o puedes registrar otro usuario institucional. Ctrl+C detiene los procesos y elimina las bases temporales. El carrito y los comprobantes de pago se guardan en este navegador; los pedidos se consultan al servidor con la sesión.

La demo local permite comprobar React y los seis servicios sin broker: pedidos conserva el outbox pendiente y la interfaz consulta los eventos. Las consultas puntuales y el listado por usuario reconstruyen el estado desde el historial cuando la proyección CQRS aún no se aplicó. Para comprobar el circuito asíncrono completo se necesita Kafka o RabbitMQ, según la guía de patrones.

## Sesión, seguridad y seguimiento

1. El usuario se registra con `POST /api/users` usando un correo `@correounivalle.edu.co`.
2. `POST /api/auth/login` valida dominio y contraseña, y devuelve `{ token, user }`. El token es un JWT HS256 firmado por `user-services` con `AUTH_SECRET` (implementado con `node:crypto`, sin dependencias extra).
3. El frontend envía `Authorization: Bearer <token>` en cada petición. El **API Gateway** valida firma, emisor y expiración antes de enrutar.
4. Rutas protegidas: perfil (`/api/auth/me`, `/api/users/:id`), publicación, pedidos, pagos y recomendaciones. El Gateway impone que el `userId` sea el de la sesión y que cada pedido o pago pertenezca al usuario autenticado.
5. `GET /api/orders` lista los pedidos del usuario y `GET /api/orders/:id/events` devuelve la línea de tiempo para el seguimiento. Ambas consultas se pueden probar desde **Mis pedidos**.

`AUTH_SECRET` debe ser igual en `user-services` y `api-gateway`; `AUTH_TOKEN_TTL_SECONDS` define la vigencia (8 horas por defecto). En producción cambia el secreto y sirve el token preferiblemente en cookie `HttpOnly`. La verificación por correo con un proveedor real, los roles y la recuperación de contraseña siguen fuera del alcance de esta demo.

## Docker Compose

```powershell
docker compose config
docker compose up --build -d
docker compose ps
```

Frontend http://localhost:8080; Gateway http://localhost:3000. El stack declara 15 contenedores: seis servicios, seis MongoDB, Gateway, Kafka y frontend/Nginx. Cada base tiene volumen y red propios. No se exponen los puertos de MongoDB.

**Pendiente validar Docker real:** en el equipo de desarrollo no hay motor Docker disponible. Los archivos preparados y la ejecución directa con MongoDB no sustituyen construir y arrancar las imágenes.

La alternativa RabbitMQ está en `compose.rabbitmq.yaml`. Ejecuta `node scripts/create-rabbit-env.mjs` para generar credenciales locales ignoradas por Git; sigue la guía antes de usar el override. No subas archivos `.env`.

## Documentación y demostración

- [Seis servicios y React: instalación, código explicado, recorrido y límites](docs/SEIS-SERVICIOS-Y-REACT.md).
- [Sesión, seguridad del Gateway y seguimiento de pedidos](docs/SEGURIDAD-Y-PEDIDOS.md).
- [Verificación de esta ampliación](docs/VERIFICACION-SEIS-SERVICIOS.md).
- [Postman: recorrido por los seis servicios](postman/UnivalleShop-seis-servicios.postman_collection.json).
- [Patrones del primer avance: Aggregator, Chained, CQRS, Event Sourcing, Outbox, Kafka y RabbitMQ](docs/ENTREGA-1-PATRONES.md).
- [Pruebas históricas de patrones](docs/VERIFICACION-PATRONES.md).
- [Guía de arquitectura hexagonal](docs/GUIA-ARQUITECTURA.md) y [diagnóstico inicial](docs/DIAGNOSTICO.md).

`scripts/verify.mjs` comprueba las siete aplicaciones backend y React. `.github/workflows/verify.yml` ejecuta compilación, tipos y pruebas en pushes/pull requests; los resultados de GitHub deben consultarse después de su ejecución.

## Alcance y pendientes

Los pagos no cobran dinero ni reciben tarjetas. El inicio de sesión y la autorización por usuario ya están implementados en el Gateway; todavía faltan verificación de correo con un proveedor real, roles/administración, recuperación de contraseña y refresh tokens. El carrito es local, crea un pedido por producto y no reserva inventario. Faltan categorías/imágenes, gestión completa de perfiles y una saga que coordine pago, cancelación e inventario. React es una aplicación modular única, sin composición de microfrontends independientes.

Búsqueda sincroniza bajo demanda cada 30 segundos hasta 100 productos del catálogo actual; recomendaciones utiliza coincidencias de palabras. Las guías señalan los límites y lo necesario para evolucionar estas implementaciones. También siguen pendientes SDD, evidencias de Jira y continuidad semanal de los avances reales de cada microservicio.
