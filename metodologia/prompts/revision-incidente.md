# Instrucción: revisión posterior al incidente (Anexo C)

Prepara la revisión de un incidente con el formato de `metodologia/plantillas/revision-incidente.md`, **sin buscar culpables**.

## Entrada

El número del issue del incidente o una descripción de lo ocurrido.

## Pasos

1. Lee el issue (`gh issue view <n> --comments`) y reúne lo que haya: horarios, servicios afectados, acciones realizadas. Si se te da acceso a logs, úsalos para la línea de tiempo.
2. Completa las cinco preguntas: qué pasó, a quién afectó, por qué pasó, cómo se resolvió y qué cambiaremos.
3. En **¿Por qué pasó?** busca la causa de fondo en los sistemas o en el procedimiento (faltaba un reinicio automático, no había manual, no había alerta), nunca en una persona. Redacta sin nombres propios en esa sección.
4. En **¿Qué cambiaremos?** propone medidas concretas, cada una con responsable y fecha sugeridos. Revisa la §C.6 (Prevención) del marco y los hallazgos de la §13 del catálogo relacionados.
5. Muestra la revisión al usuario. Cuando la confirme, publícala como comentario del issue (`gh issue comment`) y propone crear un issue por cada medida.

## No hacer

- No ejecutes acciones sobre servidores en producción como parte de la revisión.
- No asignes culpas ni uses lenguaje que las sugiera.
