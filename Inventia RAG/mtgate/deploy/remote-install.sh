#!/usr/bin/env bash
# Parte remota de deploy.sh. Corre como root en el servidor.
#   remote-install.sh <directorio-subido> <versión>
set -euo pipefail
TMP=$1
VERSION=$2

id mtgate >/dev/null 2>&1 || useradd --system --home /var/lib/mtgate --shell /usr/sbin/nologin mtgate

# Binario: una carpeta por versión, la anterior queda para volver atrás.
install -d -m 755 /opt/mtgate/releases
install -m 755 "$TMP/mtgate" "/opt/mtgate/releases/mtgate-$VERSION"
if [ -L /usr/local/bin/mtgate ]; then
    ln -sfn "$(readlink -f /usr/local/bin/mtgate)" /opt/mtgate/previous
fi
ln -sfn "/opt/mtgate/releases/mtgate-$VERSION" /usr/local/bin/mtgate
# Conserva las 5 versiones más recientes.
ls -1t /opt/mtgate/releases/mtgate-* | tail -n +6 | xargs -r rm -f

# Comando corto para administrar con el mismo usuario del servicio.
cat > /usr/local/bin/mtg <<'EOF'
#!/bin/sh
# mtg <comando>: ejecuta `mtgate <comando>` como el usuario del servicio.
exec sudo -u mtgate MTGATE_DATA=/var/lib/mtgate /usr/local/bin/mtgate "$@"
EOF
chmod 755 /usr/local/bin/mtg

# Variables: se crean una sola vez y nunca se sobrescriben.
install -d -m 750 /etc/mtgate
if [ ! -f /etc/mtgate/mtgate.env ]; then
    cat > /etc/mtgate/mtgate.env <<'EOF'
# Configuración de mtgate. Después de editar: sudo systemctl restart mtgate
# Sin MTGATE_DATABASE_URL el servicio recibe, confirma y acumula en el WAL.
#MTGATE_DATABASE_URL=postgres://usuario:clave@host:5432/base?sslmode=require
TZ=America/Santiago
RUST_LOG=info,sqlx=warn
EOF
    chmod 600 /etc/mtgate/mtgate.env
fi

install -m 644 "$TMP/mtgate.service" /etc/systemd/system/mtgate.service
install -m 644 "$TMP/mtgate-capture.service" /etc/systemd/system/mtgate-capture.service
install -d -m 755 /var/log/mtgate-capture
systemctl daemon-reload

# Directorio de datos (systemd también lo crea con StateDirectory, pero no
# antes de que el servicio arranque).
install -d -o mtgate -g mtgate -m 750 /var/lib/mtgate
systemctl enable mtgate >/dev/null 2>&1
if [ -f "$TMP/devices.toml" ]; then
    install -m 644 "$TMP/devices.toml" /var/lib/mtgate/devices-subido.toml
    /usr/local/bin/mtg config publish /var/lib/mtgate/devices-subido.toml --comment "deploy $VERSION"
fi
systemctl restart mtgate
if command -v tcpdump >/dev/null; then
    systemctl enable --now mtgate-capture >/dev/null 2>&1
fi

cat >> /home/ubuntu/CAMBIOS.md <<EOF

## $(date '+%Y-%m-%d %H:%M %Z') — mtgate $VERSION
- Binario en /opt/mtgate/releases/mtgate-$VERSION (enlace /usr/local/bin/mtgate; anterior en /opt/mtgate/previous).
- Servicios: mtgate.service y mtgate-capture.service (capturas en /var/log/mtgate-capture). Variables en /etc/mtgate/mtgate.env.
- Revertir versión: sudo ln -sfn "\$(readlink -f /opt/mtgate/previous)" /usr/local/bin/mtgate && sudo systemctl restart mtgate
- Quitar todo: sudo systemctl disable --now mtgate mtgate-capture && sudo rm -rf /opt/mtgate /etc/mtgate /var/lib/mtgate /usr/local/bin/mtgate /usr/local/bin/mtg /etc/systemd/system/mtgate*.service && sudo userdel mtgate
EOF
chown ubuntu: /home/ubuntu/CAMBIOS.md 2>/dev/null || true
rm -rf "$TMP"

sleep 2
echo "== estado"
systemctl is-active mtgate mtgate-capture || true
ss -ulnp | grep ':7110 ' || echo "AVISO: nadie escucha en UDP 7110"
/usr/local/bin/mtg config versions | head -3
journalctl -u mtgate -n 5 --no-pager -o cat
