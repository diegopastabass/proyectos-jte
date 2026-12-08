# Instrucción: levantamiento (etapa 2)

Convierte las notas de una reunión con un cliente en un **Documento de Definición** siguiendo la plantilla `metodologia/plantillas/definicion.md`.

## Entrada

El usuario entrega el nombre del cliente y las notas, la transcripción o el resumen de la reunión. Puede indicar también la carpeta de la especificación.

## Pasos

1. **Contexto.** Si el cliente ya existe en el repo, lee su fila en la §12 de `CATALOGO_FEATURES.md`, su `DOCUMENTACION.md` si lo tiene, y las especificaciones previas en `<Cliente>/specs/`. No leas código salvo que sea necesario para entender lo que el cliente ya tiene.
2. **Primero las dudas, no el documento.** Entrega una lista numerada de:
   - ambigüedades y vacíos de las notas;
   - supuestos que tendrías que hacer para escribir el documento;
   - cosas que podrían quedar fuera del alcance y conviene preguntar.

   **Detente aquí** y espera las respuestas del usuario. No rellenes vacíos con supuestos.
3. **Carpeta.** Con las respuestas, propone la carpeta `<Cliente>/specs/NNN-nombre-corto/` (siguiente número libre del cliente, nombre en minúsculas con guiones). Crea la carpeta del cliente si no existe.
4. **Redacta `definicion.md`** desde la plantilla, en versión 0.1 y estado *Borrador*:
   - escrito para el cliente: lenguaje simple, sin nombres de tablas, rutas ni tecnologías;
   - requerimientos numerados (R01…), cada uno con su criterio de aceptación verificable;
   - la sección **No incluye** siempre tiene contenido;
   - lo que siga sin respuesta va a *Supuestos y dudas*, marcado como abierto;
   - no inventes datos de negocio (nombres de equipos, unidades, relaciones entre equipos): si no están confirmados, van como duda (regla 2 y 3 de la §3 del catálogo).
5. **Cierre.** Resume en 3 a 5 líneas qué contiene el documento y qué dudas quedan abiertas. Recuerda que el siguiente paso es la revisión de la jefatura y luego la del cliente (etapa 3), y que la aprobación debe ser explícita y por escrito.

## No hacer

- No escribas código ni crees issues en esta etapa.
- No marques el documento como aprobado: eso solo ocurre con la aprobación escrita del cliente.
