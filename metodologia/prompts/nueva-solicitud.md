# Instrucción: nueva solicitud (gestión de cambios)

Convierte un pedido que llegó por cualquier canal (WhatsApp, Trello, correo, reunión) en un **issue de GitHub** clasificado, para que quede en el tablero único.

## Entrada

El texto del mensaje tal como llegó y, si se sabe, el cliente, quién lo pidió, cuándo y por qué canal.

## Pasos

1. **Identifica el cliente** y busca su especificación vigente en `<Cliente>/specs/` (la de número más alto que trate el tema). Si no hay especificación, dilo.
2. **Clasifica** la solicitud en uno de estos tipos (sección 5.2 del marco):

   | Tipo | Cuándo | Etiqueta |
   |------|--------|----------|
   | Error | Algo que **sí** está en la especificación no funciona como se acordó | `tipo:error` |
   | Ajuste menor | Cambio de menos de 1 hora que no modifica lo acordado | `tipo:ajuste` |
   | Cambio | Modifica algo ya definido en la especificación | `tipo:cambio` |
   | Nueva funcionalidad | Estaba en "No incluye" o nunca se conversó | `tipo:nueva-funcionalidad` |
   | Incidente | Un sistema en producción dejó de funcionar | `tipo:incidente` + `gravedad:*` |

   Justifica la clasificación citando el requerimiento (R0X) o la línea de "No incluye" que corresponda.
3. **Estima el impacto** en pocas palabras: tiempo aproximado y si afecta plazos, costos u otros clientes.
4. **Propón el issue** y muéstralo antes de crearlo:
   - título: `[<Cliente>] <frase breve>`;
   - cuerpo con: solicitado por, fecha y canal, descripción, **mensaje original citado**, tipo y justificación, requerimiento afectado, impacto estimado y, para cambios y nuevas funcionalidades, "Aprobación: pendiente";
   - etiquetas según la tabla.
5. **Crea el issue** con `gh issue create` cuando el usuario confirme. Devuelve el enlace.
6. **Si es un incidente crítico**, recuerda el protocolo del Anexo C del marco (avisar a la guardia, solo acciones seguras, comunicar al cliente) antes de cualquier otra cosa.

## No hacer

- No empieces a resolver la solicitud: registrar y resolver son pasos distintos.
- No apruebes cambios ni nuevas funcionalidades: los aprueba la jefatura (y el cliente si afectan plazo o costo).
