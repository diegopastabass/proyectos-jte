#!/bin/zsh
# Crea (o actualiza) en GitHub las etiquetas que usan los formularios de issues
# y los comandos de la metodología. Se ejecuta una sola vez; repetirlo no duplica nada.
# Requiere la CLI de GitHub autenticada: gh auth status
set -euo pipefail

REPO="${1:-diegopastabass/proyectos-jte}"

etiqueta() {
  gh label create "$1" --repo "$REPO" --color "$2" --description "$3" --force
}

# Tipo de solicitud (sección 5.2 del marco)
etiqueta "tipo:error"               "DC2626" "Algo acordado en la especificación no funciona"
etiqueta "tipo:ajuste"              "4FA3D9" "Cambio menor de menos de 1 hora que no modifica lo acordado"
etiqueta "tipo:cambio"              "F59E0B" "Modifica algo ya definido; requiere aprobación"
etiqueta "tipo:nueva-funcionalidad" "008522" "Fuera del alcance acordado; se cotiza o planifica aparte"
etiqueta "tipo:incidente"           "16201A" "Un sistema en producción dejó de funcionar (Anexo C)"

# Gravedad de incidentes (Anexo C)
etiqueta "gravedad:critica" "B91C1C" "El cliente no puede operar"
etiqueta "gravedad:alta"    "EA580C" "Falla una función importante, hay alternativa"
etiqueta "gravedad:normal"  "A3A3A3" "Puede esperar al siguiente día hábil"

# Tareas que salen de una especificación (/tareas)
etiqueta "spec" "E2F1E5" "Tarea derivada de una especificación (<Cliente>/specs/)"

echo "Etiquetas listas en $REPO"
