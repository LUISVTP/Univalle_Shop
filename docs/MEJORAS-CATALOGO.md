# Mejoras del catálogo de UnivalleShop

## Interfaz de la tienda

- La portada destaca hasta tres productos disponibles que tienen una imagen. La galería muestra el nombre y el precio de cada uno y admite botones, flechas del teclado y gestos táctiles.
- Las tarjetas dan más espacio a la foto y muestran juntos el precio, las unidades disponibles y el botón **Agregar**. Al seleccionar la foto, se abre una vista ampliada.
- La navegación y la cuadrícula se adaptan al ancho de la pantalla. El catálogo permite buscar por nombre y limitar los resultados por precio.

## Fotos de los artículos

La demostración incluye ocho imágenes de referencia. Cada producto de prueba recibe su propia imagen cuando se carga el catálogo. La vista ampliada identifica las imágenes de referencia.

| Artículo | Imagen incluida |
| --- | --- |
| Cuaderno de cálculo | `cuaderno-calculo.jpg` |
| Café del Valle | `cafe-valle.jpg` |
| Libro de programación | `libro-programacion.jpg` |
| Bolsa para el campus | `bolsa-campus.jpg` |
| Kit de dibujo | `kit-dibujo.jpg` |
| Café agotado | `cafe-tinto.jpg` |
| Agenda universitaria | `agenda.jpg` |
| Cuaderno cuadriculado | `cuaderno-cuadriculado.jpg` |

En **Publicar**, el campo opcional **Enlace a la foto** acepta un enlace HTTPS directo. Al salir del campo aparece una vista previa. El catálogo guarda el enlace en `imageUrl` y lo devuelve también en los resultados de búsqueda y en las recomendaciones. La foto sigue alojada en el sitio de origen.

Si una publicación nueva se guarda sin enlace, la tarjeta muestra **Foto no disponible**, aunque exista otra publicación con el mismo nombre. El mismo mensaje aparece si falla la carga de la foto. Los ocho artículos de demostración creados antes de que existiera `imageUrl` conservan su imagen de referencia por nombre.

## Verificación

- La compilación del frontend y las 25 pruebas automatizadas del frontend, catálogo, búsqueda y recomendaciones se completaron correctamente. Las pruebas verifican que el enlace se guarda y que, entre dos publicaciones con el mismo nombre, la foto aparece solo en la que tiene el enlace.
- La prueba de integración con los servicios y MongoDB verificó que las ocho imágenes se sirven como JPEG y que el catálogo, la búsqueda y las recomendaciones devuelven los enlaces correspondientes.
- En el navegador se revisaron la navegación en escritorio y móvil, el cambio de producto destacado, la ampliación de una imagen y la foto del kit de dibujo en los resultados de búsqueda.

Para repetir la prueba de integración, ejecuta `node scripts/full-stack.mjs --smoke` desde la raíz. Para explorar la tienda con los ocho artículos de ejemplo, consulta la [guía de ejecución](SEIS-SERVICIOS-Y-REACT.md#ejecutar-y-probar).
