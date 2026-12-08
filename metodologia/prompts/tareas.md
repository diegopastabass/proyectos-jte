# Instrucción: tareas (etapa 4)

Divide una especificación aprobada en tareas pequeñas y verificables, en `tareas.md` junto al `definicion.md`, siguiendo la plantilla `metodologia/plantillas/tareas.md`.

## Entrada

La carpeta de la especificación (`<Cliente>/specs/NNN-nombre-corto/`). Opcional: "y crea los issues".

## Pasos

1. **Comprueba la línea base.** Lee `definicion.md`. Si su estado no es *Aprobado* (versión 1.0 o superior, con aprobación escrita anotada), detente y avisa: la metodología no permite planificar sobre un documento no aprobado.
2. **Lee el contexto técnico:** §1 y §3 de `CATALOGO_FEATURES.md`, la fila del cliente en §12 y sus hallazgos en §13, su `DOCUMENTACION.md` y el código que vayas a tocar. Si el cliente es nuevo o se reescribe, parte de la plantilla §10 (o §11 para apps de negocio).
3. **Divide en tareas** de menos de medio día cuando sea posible. Cada tarea:
   - responde al menos a un requerimiento (R01…) y todo requerimiento queda cubierto por alguna tarea;
   - dice cómo se verifica (prueba en el navegador, consulta a la API, comparación con datos reales);
   - menciona la feature del catálogo que aplica (F1–F5) y sus archivos de referencia.
4. **Orden y dependencias:** indica qué tarea necesita a cuál, y respeta el orden de despliegue BD → API → dashboard.
5. **Riesgos:** si una tarea depende de algo por confirmar con el cliente (unidades, escalas, umbrales), márcala y no la des por planificable hasta resolverlo.
6. **Issues (solo si el usuario lo pide):** crea un issue por tarea con `gh issue create`, título `[<Cliente>] T0X: <tarea>`, etiqueta `spec` y un enlace a `tareas.md`. Muestra antes la lista de issues que vas a crear y espera confirmación. Anota los números en la columna *Issue*.

## No hacer

- No empieces a programar en esta etapa.
- No agregues tareas que no respondan a un requerimiento: si falta algo en la especificación, es un cambio y va por `/nueva-solicitud`.
