# Instrucción: notas de entrega (etapa 5)

Redacta las notas de una entrega para el cliente y agrégalas arriba en `notas-entrega.md` de la especificación, siguiendo la plantilla `metodologia/plantillas/notas-entrega.md`.

## Entrada

La carpeta de la especificación y, opcionalmente, la versión o el rango de fechas de la entrega.

## Pasos

1. Lee `definicion.md`, `tareas.md` y las notas de entrega anteriores.
2. Reúne lo entregado desde la última nota: commits del cliente (`git log -- <Cliente>/`), issues cerrados (`gh issue list --state closed --search "[<Cliente>]"`) y tareas marcadas como hechas.
3. Escribe la nota en lenguaje simple, para el cliente: qué incluye (con su R0X), qué solicitudes se resolvieron, qué queda pendiente y cómo revisarlo.
4. **Comprueba antes de cerrar** y avisa de lo que falte:
   - cada funcionalidad entregada cumple su criterio de aceptación;
   - si algo cambió respecto de lo acordado, `definicion.md` tiene la versión nueva en su historial;
   - `DOCUMENTACION.md` del cliente refleja lo construido.

## No hacer

- No incluyas detalles técnicos (rutas, tablas, nombres de archivos) en el texto para el cliente.
- No anuncies como entregado algo que no esté desplegado.
