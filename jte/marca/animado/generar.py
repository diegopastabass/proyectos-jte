#!/usr/bin/env python3
"""Genera los logos animados (SVG con CSS interno) a partir de ../logo/piezas.json.

Uso:  python3 generar.py

Cada SVG funciona solo: en <img>, como fondo CSS o incrustado. Todos respetan
prefers-reduced-motion (muestran el logo quieto).
Filosofía de movimiento: un circuito que se arma y se energiza. Precisión, sin rebotes.
"""
import json
from pathlib import Path

AQUI = Path(__file__).resolve().parent
PIEZAS = json.loads((AQUI.parent / "logo" / "piezas.json").read_text())

VERDE = "#008522"
BLANCO = "#FFFFFF"
CURVA = "cubic-bezier(0.22, 1, 0.36, 1)"
VB = "0 0 685 377"

# Centro y radio de los dos nodos del circuito (medidos sobre el logo original).
NODOS = [(173.64, 317.85), (413.56, 36.28)]
R_NODO = 19

# Orden de lectura y dirección desde la que entra cada pieza (unidades del viewBox).
ENTRADA = [
    ("j-cuerpo", -36, 14),
    ("j-cuna", -24, -28),
    ("t-barra", 0, -36),
    ("t-franja", 0, 36),
    ("t-fuste", 0, 44),
    ("e-cuerpo", 36, 0),
    ("e-brazo-sup", 36, -18),
    ("e-brazo-medio", 44, 0),
]

SIN_MOVIMIENTO = """
@media (prefers-reduced-motion: reduce) {
  * { animation: none !important; }
  .p { opacity: 1 !important; transform: none !important; }
  .anillo, .nucleo, .franja { display: none; }
}"""


def svg(titulo: str, estilo: str, cuerpo: str, defs: str = "") -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{VB}" width="685" height="377" overflow="visible">
<title>{titulo}</title>
<style>{estilo}{SIN_MOVIMIENTO}
</style>
{f'<defs>{defs}</defs>' if defs else ''}
{cuerpo}
</svg>
"""


def paths(clase="p", extra=""):
    return "\n".join(
        f'<path id="{n}" class="{clase} {n}" d="{PIEZAS[n]}"{extra}/>' for n, _, _ in ENTRADA
    )


def clip_forma():
    return f'<clipPath id="forma">{"".join(f"<path d=\"{PIEZAS[n]}\"/>" for n, _, _ in ENTRADA)}</clipPath>'


def anillos(contraste, color, retardo, periodo=None):
    """Pulso en cada nodo: un núcleo que se enciende y un anillo en el color de contraste
    que se expande por dentro del logo (recortado a su forma). periodo=None: una sola vez."""
    rep = "infinite" if periodo else "1 forwards"
    dur = periodo or 1.2
    anillos_, nucleos = [], []
    for i, (cx, cy) in enumerate(NODOS):
        anim = f"{dur}s {CURVA} {retardo + i * 0.18:.2f}s {rep}"
        anillos_.append(
            f'<circle class="anillo" cx="{cx}" cy="{cy}" r="{R_NODO}" fill="none" stroke="{contraste}" '
            f'stroke-width="4" style="animation: anillo {anim}"/>'
        )
        nucleos.append(
            f'<circle class="nucleo" cx="{cx}" cy="{cy}" r="{R_NODO * 0.42:.2f}" fill="{color}" '
            f'style="animation: nucleo {anim}"/>'
        )
    return f'<g clip-path="url(#forma)">{"".join(anillos_)}</g>' + "".join(nucleos)


KEY_ANILLO = """
.anillo, .nucleo { transform-box: fill-box; transform-origin: center; opacity: 0; }
@keyframes anillo {
  0% { opacity: 0.95; transform: scale(1); }
  70%, 100% { opacity: 0; transform: scale(3.2); }
}
@keyframes nucleo {
  0% { opacity: 0; transform: scale(0.4); }
  15% { opacity: 1; transform: scale(1); }
  60%, 100% { opacity: 0; transform: scale(1); }
}"""


def ensamble(color, contraste):
    estilo = f"""
.p {{ fill: {color}; opacity: 0; animation: entra 0.75s {CURVA} both; }}
@keyframes entra {{ to {{ opacity: 1; transform: translate(0, 0); }} }}"""
    for i, (n, dx, dy) in enumerate(ENTRADA):
        estilo += f"\n.{n} {{ transform: translate({dx}px, {dy}px); animation-delay: {0.1 + i * 0.08:.2f}s; }}"
    estilo += KEY_ANILLO
    fin = 0.1 + len(ENTRADA) * 0.08 + 0.45
    return svg("JTE Analytics", estilo, paths() + "\n" + anillos(contraste, color, fin), clip_forma())


def pulso(color, luz):
    clip = clip_forma()
    estilo = f"""
.p {{ fill: {color}; }}
.franja {{ animation: barre 3.6s {CURVA} infinite; }}
@keyframes barre {{
  0% {{ transform: translateX(-260px); }}
  55%, 100% {{ transform: translateX(860px); }}
}}""" + KEY_ANILLO
    cuerpo = (
        paths()
        # El sesgo va en un grupo aparte: una animación CSS de transform pisa el atributo transform.
        + f'\n<g clip-path="url(#forma)"><g transform="skewX(-20)"><rect class="franja" x="0" y="-60" width="120" '
        f'height="500" fill="{luz}" opacity="0.45"/></g></g>\n'
        + anillos(luz, color, 1.4, periodo=3.6)
    )
    return svg("JTE Analytics", estilo, cuerpo, clip)


def carga(color):
    n = len(ENTRADA)
    periodo = 2.4
    estilo = f"""
.p {{ fill: {color}; opacity: 0.18; animation: enciende {periodo}s {CURVA} infinite; }}
@keyframes enciende {{
  0% {{ opacity: 0.18; }}
  18% {{ opacity: 1; }}
  55% {{ opacity: 1; }}
  80%, 100% {{ opacity: 0.18; }}
}}"""
    for i, (nombre, _, _) in enumerate(ENTRADA):
        estilo += f"\n.{nombre} {{ animation-delay: {i * periodo / (n * 2):.2f}s; }}"
    return svg("Cargando", estilo, paths())


def trazo(color):
    estilo = f"""
.p {{
  fill: {color}; fill-opacity: 0;
  stroke: {color}; stroke-width: 2.5; stroke-linejoin: round;
  stroke-dasharray: 1; stroke-dashoffset: 1;
  animation: dibuja 1.6s {CURVA} both, rellena 0.6s {CURVA} 1.7s both;
}}
@keyframes dibuja {{ to {{ stroke-dashoffset: 0; }} }}
@keyframes rellena {{ to {{ fill-opacity: 1; stroke-opacity: 0; }} }}"""
    for i, (n, _, _) in enumerate(ENTRADA):
        estilo += f"\n.{n} {{ animation-delay: {i * 0.09:.2f}s, {1.5 + i * 0.03:.2f}s; }}"
    return svg("JTE Analytics", estilo, paths(extra=' pathLength="1"'))


SALIDAS = {
    "jte-ensamble.svg": ensamble(VERDE, BLANCO),
    "jte-ensamble-blanco.svg": ensamble(BLANCO, VERDE),
    "jte-pulso.svg": pulso(VERDE, BLANCO),
    "jte-pulso-blanco.svg": pulso(BLANCO, VERDE),
    "jte-carga.svg": carga(VERDE),
    "jte-carga-blanco.svg": carga(BLANCO),
    "jte-trazo.svg": trazo(VERDE),
}

if __name__ == "__main__":
    for nombre, contenido in SALIDAS.items():
        (AQUI / nombre).write_text(contenido)
        print(f"{nombre}: {len(contenido.encode()) / 1024:.1f} KB")
