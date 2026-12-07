#!/usr/bin/env python3
"""Piezas gráficas "Trazado vivo" (ver filosofia-trazado-vivo.md).

Genera una red de pistas tipo circuito impreso, determinista (semilla fija), y la
compone en dos piezas:
  og-image.png        1200 × 630, imagen para compartir la landing
  afiche-trazado-vivo.pdf / .png   afiche A3 vertical

Necesita Chromium (o Chrome) para pasar el HTML a PNG y PDF.
Uso:  python3 generar_piezas.py
"""
import json
import math
import random
import shutil
import subprocess
from pathlib import Path

AQUI = Path(__file__).resolve().parent
MARCA = AQUI.parent
PIEZAS = json.loads((MARCA / "logo" / "piezas.json").read_text())
LOGO_D = " ".join(PIEZAS.values())

PAPEL = "#F4F1EA"
TINTA = "#16201A"
VERDE = "#008522"
AGUA = "#4FA3D9"

DIRS = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]


class Red:
    """Pistas sobre una grilla: giros de 45°, sin cruces y con separación mínima."""

    def __init__(self, cols, rows, paso, semilla, dentro):
        self.cols, self.rows, self.paso = cols, rows, paso
        self.rnd = random.Random(semilla)
        self.ocupado = set()
        self.dentro = dentro  # f(col, fila) -> bool
        self.pistas = []

    def libre(self, c, f, propias):
        if not (0 <= c < self.cols and 0 <= f < self.rows) or not self.dentro(c, f):
            return False
        for dc in (-1, 0, 1):
            for df in (-1, 0, 1):
                v = (c + dc, f + df)
                if v in self.ocupado and v not in propias:
                    return False
        return True

    def cruza_diagonal(self, a, b):
        # Un paso diagonal no puede pasar entre dos celdas ocupadas en esquina.
        (c1, f1), (c2, f2) = a, b
        if c1 != c2 and f1 != f2:
            return (c2, f1) in self.ocupado and (c1, f2) in self.ocupado
        return False

    def caminar(self, inicio, d, largo, giro=0.16, sesgo=None):
        camino = [inicio]
        propias = {inicio}
        for _ in range(largo):
            opciones = [d]
            if self.rnd.random() < giro:
                opciones = [(d + 1) % 8, (d - 1) % 8] + opciones
                self.rnd.shuffle(opciones)
            if sesgo is not None:
                # Serpentea, pero nunca se aleja más de 45° del rumbo y tiende a volver a él.
                desvio = lambda k: min((k - sesgo) % 8, (sesgo - k) % 8)
                if d != sesgo and self.rnd.random() < 0.3:
                    opciones = [sesgo] + opciones
                opciones = [k for k in opciones if desvio(k) <= 1] or [sesgo]
            avanzo = False
            for nd in opciones + [(d + 1) % 8, (d - 1) % 8]:
                dc, df = DIRS[nd]
                c, f = camino[-1]
                sig = (c + dc, f + df)
                vecinas_propias = set(camino[-2:])
                if self.libre(*sig, vecinas_propias) and not self.cruza_diagonal(camino[-1], sig):
                    camino.append(sig)
                    propias.add(sig)
                    d = nd
                    avanzo = True
                    break
            if not avanzo:
                break
        return camino

    def agregar(self, camino, tipo):
        for celda in camino:
            self.ocupado.add(celda)
        self.pistas.append((camino, tipo))

    def poblar(self, intentos, densidad, min_largo=4):
        for _ in range(intentos):
            c = self.rnd.randrange(self.cols)
            f = self.rnd.randrange(self.rows)
            if self.rnd.random() > densidad(c, f) or not self.libre(c, f, set()):
                continue
            d = self.rnd.choice([0, 0, 2, 4, 6, 1, 3, 5, 7])
            camino = self.caminar((c, f), d, self.rnd.randint(5, 34))
            if len(camino) >= min_largo:
                tipo = "fuerte" if self.rnd.random() < 0.1 else "suave"
                self.agregar(camino, tipo)

    def svg(self, ox=0, oy=0):
        p = self.paso
        xy = lambda celda: (ox + celda[0] * p + p / 2, oy + celda[1] * p + p / 2)
        estilos = {
            "suave": (VERDE, 0.22, p * 0.24),
            "fuerte": (VERDE, 1.0, p * 0.3),
            "agua": (AGUA, 1.0, p * 0.36),
        }
        capas = {"suave": [], "fuerte": [], "agua": []}
        for camino, tipo in self.pistas:
            color, op, ancho = estilos[tipo]
            puntos = " ".join(f"{x:.1f},{y:.1f}" for x, y in map(xy, camino))
            r = ancho * 1.55
            (x0, y0), (x1, y1) = xy(camino[0]), xy(camino[-1])
            capas[tipo].append(
                f'<g opacity="{op}"><polyline points="{puntos}" fill="none" stroke="{color}" stroke-width="{ancho:.2f}" '
                f'stroke-linecap="round" stroke-linejoin="round"/>'
                f'<circle cx="{x0:.1f}" cy="{y0:.1f}" r="{r:.2f}" fill="{color}"/>'
                f'<circle cx="{x1:.1f}" cy="{y1:.1f}" r="{r:.2f}" fill="{color}"/>'
                f'<circle cx="{x0:.1f}" cy="{y0:.1f}" r="{r * 0.42:.2f}" fill="{PAPEL}"/>'
                f'<circle cx="{x1:.1f}" cy="{y1:.1f}" r="{r * 0.42:.2f}" fill="{PAPEL}"/></g>'
            )
        return "".join(capas["suave"] + capas["fuerte"] + capas["agua"])


FUENTES = f"""
@font-face {{ font-family: Manrope; src: url('{(MARCA / "fuentes" / "Manrope-Variable-latin.woff2").as_uri()}') format('woff2'); font-weight: 200 800; }}
@font-face {{ font-family: 'Geist Mono'; src: url('{(MARCA / "fuentes" / "GeistMono-400-latin.woff2").as_uri()}') format('woff2'); font-weight: 400; }}
@font-face {{ font-family: 'Geist Mono'; src: url('{(MARCA / "fuentes" / "GeistMono-500-latin.woff2").as_uri()}') format('woff2'); font-weight: 500; }}
"""


def logo(x, y, alto, color=VERDE):
    s = alto / 377
    return f'<g transform="translate({x} {y}) scale({s:.5f})"><path fill="{color}" d="{LOGO_D}"/></g>'


def reglas(x0, y0, x1, y1, paso, etiquetas=True):
    """Marcas de referencia en el borde del campo, como en una lámina técnica."""
    out = []
    n = 0
    x = x0
    while x <= x1 + 0.1:
        largo = 6 if n % 5 == 0 else 3
        out.append(f'<line x1="{x:.1f}" y1="{y0 - 10}" x2="{x:.1f}" y2="{y0 - 10 - largo}" stroke="{TINTA}" stroke-opacity="0.35"/>')
        if etiquetas and n % 10 == 0:
            out.append(f'<text x="{x:.1f}" y="{y0 - 22}" class="m" text-anchor="middle">{n:02d}</text>')
        x += paso
        n += 1
    n = 0
    y = y0
    while y <= y1 + 0.1:
        largo = 6 if n % 5 == 0 else 3
        out.append(f'<line x1="{x0 - 10}" y1="{y:.1f}" x2="{x0 - 10 - largo}" y2="{y:.1f}" stroke="{TINTA}" stroke-opacity="0.35"/>')
        if etiquetas and n % 10 == 0 and n > 0:
            out.append(f'<text x="{x0 - 22}" y="{y + 3:.1f}" class="m" text-anchor="end">{n:02d}</text>')
        y += paso
        n += 1
    return "".join(out)


def hilo_agua(red, inicio, sesgo, largo):
    """El único hilo azul: una pista larga que cruza la red."""
    for intento in range(40):
        camino = red.caminar(inicio, sesgo, largo, giro=0.22, sesgo=sesgo)
        if len(camino) > largo * 0.7:
            red.agregar(camino, "agua")
            return camino
        inicio = (inicio[0], min(red.rows - 2, inicio[1] + 1))
    return []


def html(ancho, alto, cuerpo, pagina=""):
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>
{FUENTES}
{pagina}
html, body {{ margin: 0; background: {PAPEL}; }}
svg {{ display: block; }}
.m {{ font: 500 9px 'Geist Mono', monospace; fill: {TINTA}; fill-opacity: 0.55; letter-spacing: 0.06em; }}
.t {{ font-family: Manrope; fill: {TINTA}; }}
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{ancho}" height="{alto}" viewBox="0 0 {ancho} {alto}">
<rect width="{ancho}" height="{alto}" fill="{PAPEL}"/>
{cuerpo}
</svg></body></html>"""


def og_image():
    W, H, P = 1200, 630, 12
    ox, oy = 456, 72
    cols, rows = (W - ox - 72) // P, (H - oy - 72) // P
    red = Red(cols, rows, P, semilla=2026, dentro=lambda c, f: True)
    hilo_agua(red, (0, rows // 2 + 3), 0, cols + 10)
    # Más denso cerca del logo, más quieto hacia el margen derecho.
    red.poblar(9000, lambda c, f: 0.95 - 0.75 * (c / cols) ** 1.4)
    x1, y1 = ox + cols * P, oy + rows * P
    cuerpo = (
        reglas(ox, oy, x1, y1, P)
        + red.svg(ox, oy)
        + logo(72, 196, 150)
        + f'<text x="72" y="398" class="t" font-size="24" font-weight="600" letter-spacing="-0.01em">Telemetría y software</text>'
        + f'<text x="72" y="428" class="t" font-size="24" font-weight="400" fill-opacity="0.6">para agua, agro y gestión</text>'
        + f'<text x="72" y="{H - 72}" class="m" style="font-size:11px">JTEANALYTICS.CL</text>'
        + f'<text x="{x1}" y="{H - 44}" class="m" text-anchor="end">LÁMINA 01 · RED DE MEDICIÓN · PASO {P} PX</text>'
    )
    return html(W, H, cuerpo), (W, H)


def afiche():
    # A3 vertical a 144 ppp de diseño: 297 × 420 mm ≈ 1684 × 2382 px.
    W, H, P = 1684, 2382, 16
    m = 128
    ox, oy = m, m + 40
    cols, rows = (W - 2 * m) // P, (H - oy - 640) // P
    cx, cy = cols / 2, rows * 0.55
    radio = min(cols, rows) * 0.62

    def dentro(c, f):
        return True

    red = Red(cols, rows, P, semilla=73, dentro=dentro)
    hilo_agua(red, (cols // 2, 0), 2, rows + 20)
    red.poblar(26000, lambda c, f: max(0.06, 1 - (math.hypot(c - cx, f - cy) / radio) ** 2))
    x1, y1 = ox + cols * P, oy + rows * P

    nodos = [c for c, t in red.pistas if t == "fuerte"][:9]
    filas = "".join(
        f'<text x="{W - m}" y="{y1 + 150 + i * 22}" class="m" text-anchor="end">N{i + 1:02d}  {c[0][0]:03d} · {c[0][1]:03d}  →  {c[-1][0]:03d} · {c[-1][1]:03d}</text>'
        for i, c in enumerate(nodos)
    )
    cuerpo = (
        reglas(ox, oy, x1, y1, P)
        + red.svg(ox, oy)
        + f'<text x="{m}" y="{y1 + 150}" class="t" font-size="88" font-weight="300" letter-spacing="-0.03em">Trazado vivo</text>'
        + f'<text x="{m}" y="{y1 + 206}" class="t" font-size="26" font-weight="400" fill-opacity="0.6">Cada camino tiene un origen y un destino.</text>'
        + filas
        + logo(m, H - m - 96, 96)
        + f'<text x="{W - m}" y="{H - m - 30}" class="m" text-anchor="end" style="font-size:12px">JTE ANALYTICS · TELEMETRÍA Y SOFTWARE</text>'
        + f'<text x="{W - m}" y="{H - m - 6}" class="m" text-anchor="end" style="font-size:12px">LÁMINA 02 · {len(red.pistas)} PISTAS · PASO {P} PX</text>'
    )
    pagina = "@page { size: 297mm 420mm; margin: 0; } @media print { svg { width: 297mm; height: 420mm; } }"
    return html(W, H, cuerpo, pagina), (W, H)


def chromium():
    for nombre in ("chromium", "chromium-browser", "google-chrome", "google-chrome-stable"):
        if shutil.which(nombre):
            return nombre
    raise SystemExit("Se necesita Chromium o Chrome para exportar.")


def exportar(nombre, contenido, tam, pdf=False):
    tmp = AQUI / f".{nombre}.html"
    tmp.write_text(contenido)
    base = [chromium(), "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
            "--virtual-time-budget=4000", f"--window-size={tam[0]},{tam[1]}"]
    subprocess.run(base + [f"--screenshot={AQUI / (nombre + '.png')}", tmp.as_uri()], check=True, capture_output=True)
    if pdf:
        subprocess.run(base + ["--no-pdf-header-footer", f"--print-to-pdf={AQUI / (nombre + '.pdf')}", tmp.as_uri()],
                       check=True, capture_output=True)
    tmp.unlink()
    print("listo:", nombre)


if __name__ == "__main__":
    contenido, tam = og_image()
    exportar("og-image", contenido, tam)
    contenido, tam = afiche()
    exportar("afiche-trazado-vivo", contenido, tam, pdf=True)
