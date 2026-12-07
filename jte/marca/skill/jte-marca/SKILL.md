---
name: jte-marca
description: Aplica la identidad de JTE Analytics (logo, verde #008522, Manrope, movimiento "circuito que se energiza") a cualquier pieza: landing, dashboards de clientes, presentaciones, documentos, afiches, correos o videos. Úsala cuando se diseñe o revise algo con la marca JTE, cuando se pida el logo, el favicon o el logo animado, o cuando haya que elegir colores, tipografía o animaciones para un proyecto de JTE, aunque no se nombre la marca.
---

# Marca JTE Analytics

Los archivos y la guía completa están en el repo, en `jte/marca/` (`README.md` y el tablero `index.html`). Esta skill resume lo que hay que respetar y dónde está cada recurso.

## Logo

- Maestro: `jte/marca/logo/jte-logo.svg` (verde). Una tinta: `-black`, `-white`, `-mono-16201a`. Ícono de app: `jte-logo-app-icon.svg`.
- Favicon: el logo completo (decisión de marca). `jte-j-chica.svg` existe como alternativa, pero no se usa.
- Para animar: `logo/piezas.json` tiene las 8 piezas con nombre; los nodos son círculos de radio 19 en (173,64; 317,85) y (413,56; 36,28), `viewBox` 685 × 377.
- Área de resguardo: un diámetro de nodo (cerca del 10 % del alto del logo).
- Nunca cambiar el color, rellenar canales o nodos, agregar efectos, deformar ni separar piezas fuera de una animación.

## Color

| Rol | HEX |
|-----|-----|
| Verde JTE (logo, botones, rellenos) | `#008522` |
| Verde texto (texto verde chico sobre claro) | `#00691B` |
| Verde suave (fondo de etiquetas) | `#E2F1E5` |
| Tinta (texto) | `#16201A` |
| Papel (fondo) | `#F4F1EA` |
| Agua (solo ilustración) | `#4FA3D9` |

Estados, solo para indicar estado en paneles y SCADA: `#22C55E` marcha, `#F59E0B` falla, `#DC2626` alarma.
Blanco sobre Verde JTE cumple 4,5:1; Verde JTE sobre Papel no cumple para texto chico, así que ahí va Verde texto.

## Tipografía

Manrope para todo (pesos 400 a 600, sin itálicas). Geist Mono solo para cifras y etiquetas técnicas. Archivos en `jte/marca/fuentes/` (OFL).

## Movimiento

- Idea: un circuito que se arma y se energiza. Precisión, sin rebotes.
- Curva `cubic-bezier(0.22, 1, 0.36, 1)`; solo `transform` y `opacity`; respetar `prefers-reduced-motion`.
- Logos animados en `jte/marca/animado/`. **Pulso** (`jte-pulso.svg`) es el logo animado preferido; **Carga** (`jte-carga.svg`) es el de los estados de carga. También hay `jte-ensamble.svg` (entrada), `jte-trazo.svg` (cortina), versiones `-blanco` para fondos oscuros, y `lottie/jte-ensamble.json` con su GIF y MP4.
- En React (landing): componente `LogoJte` en `jte/jte-dashboard/src/landing/marca/`.

## Piezas gráficas

Estética "Trazado vivo" (`jte/marca/piezas/filosofia-trazado-vivo.md`): red de pistas de circuito a 45°, nodos con hueco, papel plano, verde con poca tinta y un solo hilo azul agua. Generador: `jte/marca/piezas/generar_piezas.py`; en web, `jte-dashboard/src/landing/marca/red.ts` y `FondoTrazado.tsx` (fondo con foco que sigue al mouse).
