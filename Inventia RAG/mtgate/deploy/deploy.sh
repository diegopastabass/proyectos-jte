#!/usr/bin/env bash
# Despliega mtgate en un servidor Linux por SSH, sin compilar allá.
#
#   deploy/deploy.sh <host-ssh> [devices.toml]
#
# - Compila en este equipo (el binario solo exige glibc 2.34).
# - Sube el binario y las unidades systemd, e instala con deploy/remote-install.sh.
# - Guarda cada versión en /opt/mtgate/releases y deja la anterior en
#   /opt/mtgate/previous para volver atrás:
#     ssh <host> 'sudo ln -sfn "$(readlink -f /opt/mtgate/previous)" /usr/local/bin/mtgate && sudo systemctl restart mtgate'
# - Si se indica devices.toml, lo publica como versión nueva de la configuración.
#   Nunca subir sample.xml: generar devices.toml antes con `mtcfg import`.
set -euo pipefail

HOST=${1:?"uso: deploy/deploy.sh <host-ssh> [devices.toml]"}
CONFIG=${2:-}
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

echo "== compilando"
cargo build --release --locked -p mtgate --bin mtgate
VERSION="$(git log -1 --format=%h 2>/dev/null || echo local)-$(date +%Y%m%d%H%M%S)"

echo "== subiendo $VERSION a $HOST"
SSH=(ssh -o BatchMode=yes "$HOST")
TMP=$("${SSH[@]}" mktemp -d)
FILES=(target/release/mtgate deploy/mtgate.service deploy/mtgate-capture.service deploy/remote-install.sh)
[ -n "$CONFIG" ] && FILES+=("$CONFIG")
scp -q -o BatchMode=yes "${FILES[@]}" "$HOST:$TMP/"
[ -n "$CONFIG" ] && "${SSH[@]}" mv "$TMP/$(basename "$CONFIG")" "$TMP/devices.toml"

echo "== instalando"
"${SSH[@]}" sudo bash "$TMP/remote-install.sh" "$TMP" "$VERSION"
