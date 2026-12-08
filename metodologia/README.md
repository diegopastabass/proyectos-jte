# Metodología de trabajo

Cómo JTE Analytics recibe, acuerda, desarrolla y entrega los proyectos de software, y cómo se gestionan los cambios y las urgencias. El documento oficial es [marco-trabajo/marco_trabajo.pdf](marco-trabajo/marco_trabajo.pdf). Esta página es la guía práctica para aplicarlo en el repo, con o sin asistentes de IA.

```
metodologia/
├── marco-trabajo/      documento oficial del marco (LaTeX y PDF)
├── plantillas/         plantillas en Markdown de cada documento del flujo
├── prompts/            instrucciones para los agentes, compartidas por Claude Code y Gemini CLI
└── scripts/            utilidades (etiquetas de GitHub)
```

---

## 1. El flujo en una página

| Etapa | Quién | Resultado en el repo |
|-------|-------|----------------------|
| 1. Contacto inicial | Jefatura | Notas o audio de la reunión (se pegan en el comando `/levantamiento`) |
| 2. Levantamiento | Desarrollo + IA | `<Cliente>/specs/NNN-nombre/definicion.md` en versión 0.x |
| 3. Validación | Cliente | Aprobación escrita, anotada en el historial del documento |
| 4. Especificación base | Desarrollo | `definicion.md` en versión 1.0 + `tareas.md` + issues en GitHub |
| 5. Desarrollo y entregas | Desarrollo | Commits y PR que cierran issues; `notas-entrega.md` |
| Gestión de cambios | Desarrollo y Jefatura | Un issue por solicitud; si cambia lo acordado, nueva versión de `definicion.md` |

## 2. Dónde vive cada cosa

| Qué | Dónde |
|-----|-------|
| Especificación de un proyecto o de un cambio grande | `<Cliente>/specs/NNN-nombre-corto/` (numeración correlativa por cliente: `001-`, `002-`…) |
| Documento de Definición | `<Cliente>/specs/NNN-nombre-corto/definicion.md` |
| Tareas derivadas de la especificación | `<Cliente>/specs/NNN-nombre-corto/tareas.md` |
| Notas de cada entrega al cliente | `<Cliente>/specs/NNN-nombre-corto/notas-entrega.md` (la más reciente arriba) |
| Solicitudes, cambios, errores e incidentes | **GitHub Issues** de este repo (el "tablero único" del marco) |
| Estado de cada solicitud | GitHub Projects, con las columnas del marco (ver §4) |
| Documentación técnica del cliente | `<Cliente>/DOCUMENTACION.md` (§10.5 del catálogo; no cambia) |
| Manual de primeros auxilios de un servidor | `operacion/<servidor>.md`, desde [plantillas/manual-primeros-auxilios.md](plantillas/manual-primeros-auxilios.md) |

La especificación dice **qué** se construye y por qué; `DOCUMENTACION.md` dice **cómo** quedó construido. Las dos se mantienen al día.

## 3. Tamaño del cambio: cuánto proceso aplica

| Tamaño | Ejemplos | Qué se necesita |
|--------|----------|-----------------|
| **S** · error o ajuste menor | Corregir un texto, un color, un error de cálculo | Issue (tipo *error* o *ajuste*) → commit o PR que lo cierre |
| **M** · cambio o funcionalidad | Agregar el exportador F1 a un cliente, una pantalla nueva | Issue + `definicion.md` corto (o una nueva versión del existente) + `tareas.md` |
| **L** · proyecto o módulo nuevo | Cliente nuevo, app de negocio nueva | Flujo completo de las 5 etapas |

## 4. El tablero (GitHub Issues + Projects)

- Toda solicitud se registra como issue **el mismo día** en que llega, por el canal que sea (WhatsApp, Trello, correo, reunión). Si no está en el tablero, no existe.
- Usa los formularios del repo (*New issue*): Error, Ajuste menor, Cambio, Nueva funcionalidad e Incidente. Cada uno pone su etiqueta `tipo:*`.
- El título lleva el cliente entre corchetes: `[Tambo] El totalizador de ayer muestra 0`.
- Columnas del Project: `Bandeja de entrada → Por evaluar → Aprobada → En curso → En revisión → Entregada`.
- Un commit o PR que resuelve un issue lo nombra (`Closes #12`) para que se cierre solo.
- Revisión semanal de 15 minutos con la jefatura sobre la columna *Bandeja de entrada* y lo pendiente.

Las etiquetas se crean una sola vez con [scripts/crear-etiquetas.sh](scripts/crear-etiquetas.sh) (requiere `gh` autenticado).

## 5. Comandos para los agentes

Los mismos comandos existen en Claude Code (`.claude/commands/`) y en Gemini CLI (`.gemini/commands/`). Los dos leen las instrucciones de [prompts/](prompts/), así que hay **una sola versión** de cada instrucción: si cambias un prompt, cambia para ambos agentes.

| Comando | Para qué | Ejemplo |
|---------|----------|---------|
| `/levantamiento` | Etapa 2: de notas de reunión a `definicion.md`. Primero entrega la lista de dudas | `/levantamiento Tambo: <pega aquí las notas o la transcripción>` |
| `/tareas` | Etapa 4: de `definicion.md` aprobado a `tareas.md` (y, si lo pides, a issues) | `/tareas Tambo/specs/002-exportador` |
| `/nueva-solicitud` | Gestión de cambios: de un mensaje de WhatsApp a un issue clasificado | `/nueva-solicitud Tambo, de Juan por WhatsApp: "<mensaje>"` |
| `/notas-entrega` | Etapa 5: resumen de una entrega para el cliente | `/notas-entrega Tambo/specs/002-exportador` |
| `/revision-incidente` | Anexo C: revisión posterior a un incidente, sin culpables | `/revision-incidente #45` |

Las reglas que todos los agentes deben seguir están en [`AGENTS.md`](../AGENTS.md) (raíz del repo). `CLAUDE.md` y `GEMINI.md` solo lo importan.

## 6. Editar el documento del marco

```bash
cd metodologia/marco-trabajo
latexmk -pdf marco_trabajo.tex
latexmk -c marco_trabajo.tex
```

El logo sale de `jte/marca/logo/png/` (no se copia). Cada cambio del marco sube la versión en la portada y en el pie de página, y se versiona el PDF junto al `.tex`.
