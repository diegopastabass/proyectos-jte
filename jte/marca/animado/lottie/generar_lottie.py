#!/usr/bin/env python3
"""Logo animado en Lottie (skill wiggle): ensamble de las 8 piezas y pulso en los nodos.

Necesita la biblioteca `lottie` (pip install "lottie[all]").
Uso:  python generar_lottie.py
Salida: jte-ensamble.json (fondo transparente, para web y apps) y
        jte-ensamble-fondo.json (con fondo blanco, base para el GIF y el MP4).

Filosofía de movimiento: marca técnica y confiable → precisión mecánica, sin rebote.
Curva de marca cubic-bezier(0.22, 1, 0.36, 1), 60 fps, entrada de 1,5 s y pausa final.
"""
import json
from pathlib import Path

from lottie import objects, Point, Color
from lottie.parsers.svg import parse_svg_file
from lottie.exporters.core import export_lottie

AQUI = Path(__file__).resolve().parent
PIEZAS = json.loads((AQUI.parent.parent / "logo" / "piezas.json").read_text())

FPS = 60
DUR = 150  # 2,5 s: 1,5 s de entrada y 1 s quieto
W, H = 800, 480
OX, OY = (W - 685) / 2, (H - 377) / 2
VERDE = Color(0, 133 / 255, 34 / 255)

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
NODOS = [(173.64, 317.85), (413.56, 36.28)]


def ease(kf_prop):
    for kf in kf_prop.keyframes[:-1]:
        kf.out_value = objects.easing.KeyframeBezierHandle(0.22, 1)
        kf.in_value = objects.easing.KeyframeBezierHandle(0.36, 1)


def capa_pieza(nombre, dx, dy, i, tmp):
    svg = tmp / f"{nombre}.svg"
    svg.write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 685 377" width="685" height="377">'
        f'<path fill="#008522" d="{PIEZAS[nombre]}"/></svg>'
    )
    anim = parse_svg_file(str(svg))
    capa = anim.layers[0]
    capa.name = nombre
    inicio = 6 + i * 5  # 0,1 s + 80 ms por pieza
    fin = inicio + 45  # 0,75 s
    t = capa.transform
    t.position.add_keyframe(inicio, Point(OX + dx, OY + dy))
    t.position.add_keyframe(fin, Point(OX, OY))
    t.opacity.add_keyframe(inicio, 0)
    t.opacity.add_keyframe(fin, 100)
    ease(t.position)
    ease(t.opacity)
    capa.in_point, capa.out_point = 0, DUR
    return capa


def capa_circulo(cx, cy, retardo, nombre, diametro, pintura, escala_fin, vida):
    """Círculo con animación de escala y opacidad (anillo o núcleo de un nodo)."""
    capa = objects.ShapeLayer()
    capa.name = nombre
    capa.in_point, capa.out_point = 0, DUR
    grupo = capa.add_shape(objects.Group())
    elipse = grupo.add_shape(objects.Ellipse())
    elipse.size.value = Point(diametro, diametro)
    elipse.position.value = Point(0, 0)
    grupo.add_shape(pintura)
    t = capa.transform
    t.position.value = Point(OX + cx, OY + cy)
    if nombre == "nucleo":
        t.scale.add_keyframe(retardo, Point(40, 40))
        t.scale.add_keyframe(retardo + vida * 0.15, Point(100, 100))
    else:
        t.scale.add_keyframe(retardo, Point(100, 100))
        t.scale.add_keyframe(retardo + vida, Point(escala_fin, escala_fin))
    t.opacity.add_keyframe(0, 0)
    t.opacity.add_keyframe(retardo - 1, 0)
    t.opacity.add_keyframe(retardo + (vida * 0.15 if nombre == "nucleo" else 1), 95)
    t.opacity.add_keyframe(retardo + vida * 0.6, 0)
    ease(t.scale)
    ease(t.opacity)
    return capa


def capas_nodo(cx, cy, retardo):
    # El anillo es blanco: se ve sobre el cuerpo verde del logo, como energía que lo recorre.
    anillo = capa_circulo(cx, cy, retardo, "anillo", 38, objects.Stroke(Color(1, 1, 1), 4), 220, 60)
    nucleo = capa_circulo(cx, cy, retardo, "nucleo", 16, objects.Fill(VERDE), 100, 72)
    return [anillo, nucleo]


def construir(fondo: bool):
    anim = objects.Animation(DUR, FPS)
    anim.width, anim.height = W, H
    anim.name = "JTE ensamble"
    tmp = AQUI / ".tmp"
    tmp.mkdir(exist_ok=True)
    capas = []
    fin_entrada = 6 + len(ENTRADA) * 5 + 27
    for i, (cx, cy) in enumerate(NODOS):
        capas.extend(capas_nodo(cx, cy, fin_entrada + i * 11))
    for i, (n, dx, dy) in enumerate(ENTRADA):
        capas.append(capa_pieza(n, dx, dy, i, tmp))
    if fondo:
        bg = objects.ShapeLayer()
        bg.name = "fondo"
        bg.in_point, bg.out_point = 0, DUR
        g = bg.add_shape(objects.Group())
        r = g.add_shape(objects.Rect())
        r.size.value = Point(W, H)
        r.position.value = Point(W / 2, H / 2)
        g.add_shape(objects.Fill(Color(1, 1, 1)))
        capas.append(bg)
    # En Lottie la primera capa queda arriba.
    for i, c in enumerate(capas, start=1):
        c.index = i  # índices únicos: el parser de SVG deja todas las capas en 0
        anim.add_layer(c)
    for f in tmp.iterdir():
        f.unlink()
    tmp.rmdir()
    return anim


if __name__ == "__main__":
    export_lottie(construir(False), str(AQUI / "jte-ensamble.json"))
    export_lottie(construir(True), str(AQUI / "jte-ensamble-fondo.json"))
    print("listo")
