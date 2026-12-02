# Prueba MVP de mtgate en un servidor Linux con IP elástica

Guía, 2026-12-02. Contexto en [ARQUITECTURA.md](ARQUITECTURA.md); comandos en [mtgate/README.md](mtgate/README.md).

## 1. Qué se prueba

- **Sí:** equipos MT reales (los configurados hoy en MTDP, o equipos similares) envían por UDP a un servidor Linux nuevo con su propia IP elástica. `mtgate` confirma las tramas, las guarda en su WAL y escribe en un **PostgreSQL de prueba** en el mismo servidor. Se capturan todas las tramas para validar el decodificador.
- **No:** no toca el servidor Windows, MTDP ni el RDS de producción. Tampoco incluye el panel web, que viene en las etapas 4 y 5.

**Criterios de éxito**
1. Llegan tramas de los equipos y cada una recibe su confirmación.
2. `wal stats` muestra 0 tramas "no soportadas" y 0 fallidas.
3. Las tablas de prueba tienen los tags esperados, con valores coherentes con lo que muestra el dashboard actual para el mismo equipo y la misma hora.

## 2. Cómo llegan los datos al servidor nuevo

Los equipos envían a la IP configurada en ellos: hoy es la IP elástica del Windows (`52.207.191.146`; cinco equipos tienen `44.223.64.208`). Hay tres caminos:

| Opción | Cómo | Riesgo | Para el MVP |
|---|---|---|---|
| **A. Equipos de prueba** | Uno o dos MT-101/MT-151 de bodega (o "muy similares"), configurados por cable con MTManager con la IP nueva como servidor y en modo `dynamic` | Ninguno para producción | **Recomendada** |
| **B. Segundo destino en un equipo real** | Si el firmware permite una lista de destinos para los eventos, agregar la IP nueva *además* de la actual. Hay que revisarlo en MTManager | Bajo. Hay que confirmar que el equipo no espere confirmación de ambos destinos | Ideal si existe: es un modo sombra real |
| **C. Mover la IP elástica del Windows al Linux** | Reasignar la IP en AWS | **Alto**: MTDP deja de recibir. Es el corte, no una prueba | No |

Con la opción A, los equipos "similares" tendrán otra serie. Llegan igual y quedan como **detectados**; se dan de alta en el §6.

## 3. Servidor en AWS

- **Instancia:** EC2 con Ubuntu 24.04 LTS, 2 vCPU, 2 GB de RAM y 20 GB de disco (por ejemplo, `t3.small`). Si es Graviton (`t4g`), la imagen se compila igual en el servidor.
- **IP elástica:** asignarla y asociarla a la instancia. Es la IP que se configura en los equipos.
- **Security group de entrada:**
  - UDP 7110 desde `0.0.0.0/0`. Los equipos salen por el NAT del operador con IPs que cambian (`190.196.222.101`, `191.126.x`, `181.42.x`, `161.0.161.x`…); se puede restringir más adelante.
  - TCP 22 solo desde tu IP.
  - Nada más: el PostgreSQL de prueba solo escucha en `127.0.0.1`.
- **Hora:** Ubuntu trae `chrony`/`timesyncd`. Zona horaria: `sudo timedatectl set-timezone America/Santiago`.

## 4. Instalación (Docker)

```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 tcpdump git
```

**Código.** Solo hace falta la carpeta `mtgate/`. El repositorio es público, así que la carpeta `INVENTIA/` **no** está ni debe estar en él.

```bash
git clone https://github.com/diegopastabass/proyectos-jte.git && cd "proyectos-jte/Inventia RAG/mtgate/deploy"
```

**Configuración de MTDP.** Copiar desde tu equipo, porque no está en git: contiene credenciales y datos de clientes.

```bash
scp INVENTIA/MTopc2/sample.xml INVENTIA/MTopc2/mt_aliases ubuntu@<IP-ELÁSTICA>:~/proyectos-jte/Inventia\ RAG/mtgate/deploy/import/
```

**Variables.** Cambiar la clave en los dos lugares del archivo.

```bash
cp mtgate.env.example mtgate.env && chmod 600 mtgate.env && nano mtgate.env
```

**Construir e importar.** El primer build tarda unos minutos.

```bash
sudo docker compose build
```

```bash
sudo docker compose run --rm mtgate config import-mtdp /import/sample.xml /import/mt_aliases --comment "MVP"
```

**Levantar y crear las tablas** en la base de prueba:

```bash
sudo docker compose up -d
```

```bash
sudo docker compose exec -T mtgate mtgate config tables | sudo docker compose exec -T postgres psql -q -U mtgate -d telemetria
```

```bash
sudo docker compose logs -f mtgate
```

En el log debe aparecer `configuración aplicada version=1 devices=35` y `escuchando UDP bind=0.0.0.0:7110`.

## 5. Captura de tráfico (dejarla corriendo toda la prueba)

```bash
sudo mkdir -p /var/log/mtgate-capture && sudo cp mtgate-capture.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now mtgate-capture
```

Deja un `.pcap` por día en `/var/log/mtgate-capture/`. **Son lo más valioso de la prueba**: con ellos se confirma el formato real de las tramas y se construyen las pruebas definitivas.

## 6. Verificación

Todos los comandos de `mtgate` se ejecutan con `sudo docker compose exec mtgate mtgate <comando>`:

| Comando | Qué mirar |
|---|---|
| `wal stats` | `pendientes` cerca de 0; `fallidas` y `no soportadas` en 0 |
| `discovered` | Equipos que envían pero no están configurados: serie, IP y bloques de su último evento |
| `wal recent <serie> 5` | Últimas tramas de un equipo, con su estado, tipo y bytes |
| `config versions` | Versión activa |

**Datos en la base de prueba:**

```bash
sudo docker compose exec postgres psql -U mtgate -d telemetria -c "SELECT mt_name, mt_value, mt_time, mt_time_2 FROM ssr_ranguil ORDER BY mt_time_2 DESC LIMIT 20"
```

**Dar de alta un equipo detectado** (opción A):

```bash
sudo docker compose exec mtgate mtgate config export > devices.toml
```

En `devices.toml`, copiar el bloque `[[device]]` de un equipo parecido (con sus `[[device.block]]` y `[device.aliases]`) y cambiar `name`, `serial` y `read_table`. Después:

```bash
sudo docker compose cp devices.toml mtgate:/tmp/devices.toml && sudo docker compose exec mtgate mtgate config publish /tmp/devices.toml --comment "alta equipo de prueba"
```

Si la tabla nueva no existía, repetir el comando de `config tables` del §4. El servicio aplica la versión en menos de 5 s, y las tramas del equipo que llegaron antes del alta se pueden reprocesar con `wal requeue-unsupported`, si quedaron como no soportadas.

**Comparar con producción.** Si el equipo también reporta a MTDP (opción B), comparar la misma variable y la misma hora en RDS y en la base de prueba.

## 7. Diagnóstico

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| No aparece nada en el log ni en la captura | El equipo no apunta a la IP nueva, o el security group bloquea | `sudo tcpdump -ni any udp port 7110`; revisar la configuración del equipo en MTManager |
| La captura muestra paquetes, pero `mtgate` no los registra | `mtgate` no está escuchando | `sudo ss -ulnp \| grep 7110`; revisar `docker compose logs mtgate` |
| El equipo reintenta mucho (ids repetidos en `wal recent`) | La confirmación no le llega | Revisar que el security group permita la salida (por defecto lo hace) |
| El equipo queda en `discovered` | Su serie no está en la configuración | Darlo de alta (§6) |
| `no soportadas` crece | El equipo usa un tipo de trama que todavía no se decodifica (logger `'y'`, `'C'`) | **Mandar la captura**: con ella se implementa el decodificador y luego `wal requeue-unsupported` reprocesa todo, sin pérdida |
| `fallidas` > 0 | La base rechaza las filas (tabla inexistente, tipos) | `wal recent <serie>` muestra el error; corregir y ejecutar `wal requeue-failed` |

## 8. Qué devolver después de la prueba

1. Los `.pcap` de `/var/log/mtgate-capture/`.
2. La salida de `wal stats` y `discovered`.
3. Para un par de equipos, `wal recent <serie> 20`.
4. Si hubo opción B, una comparación de valores contra RDS.

Con eso se cierran las dudas de PROTOCOLO.md §9 y se decide el paso a modo sombra.

## 9. Detener o volver atrás

```bash
sudo docker compose down
```

Con `down -v` se borran además los datos de prueba. Los equipos de prueba se reconfiguran a su IP original con MTManager. Producción nunca se tocó.

## 10. Alternativa sin Docker

El binario es estático (musl) y corre en cualquier Linux. Se extrae de la imagen y se instala con `deploy/mtgate.service`:

```bash
sudo docker create --name mtgate-tmp mtgate:mvp && sudo docker cp mtgate-tmp:/usr/local/bin/mtgate . && sudo docker rm mtgate-tmp
```

```bash
sudo useradd --system --home /var/lib/mtgate --shell /usr/sbin/nologin mtgate
```

```bash
sudo install -m 755 mtgate /usr/local/bin/ && sudo install -D -m 600 mtgate.env /etc/mtgate/mtgate.env && sudo cp mtgate.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now mtgate
```

Los comandos de administración se ejecutan como el mismo usuario, para que los archivos de la base sigan siendo suyos:

```bash
sudo -u mtgate MTGATE_DATA=/var/lib/mtgate mtgate wal stats
```

En este modo hace falta un PostgreSQL aparte, y `MTGATE_DATABASE_URL` debe apuntar a él.

## 11. Seguridad durante la prueba

- `mtgate.env` con permisos 600; nunca en git.
- PostgreSQL solo en `127.0.0.1`; la única puerta abierta a internet es UDP 7110.
- El protocolo MT no tiene autenticación: cualquiera que conozca una serie podría enviar tramas a su nombre. Es igual con MTDP. En una base de prueba no afecta; para producción conviene restringir el puerto a los rangos de los operadores.
