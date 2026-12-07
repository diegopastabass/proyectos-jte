# Marca JTE Analytics

Guía de uso del logo, el color, la tipografía y el movimiento, con los archivos listos para usar. Para ver todo junto, abre [`index.html`](index.html) en el navegador.

```
marca/
├── index.html                 tablero visual con todos los recursos
├── logo/                      maestros SVG y variantes (png/ con 256 y 1024 px)
├── animado/                   logos animados: SVG con CSS, Lottie, GIF y MP4
├── web/                       favicon, íconos de app y manifiesto
├── piezas/                    imagen para compartir (OG) y afiche "Trazado vivo"
├── fuentes/                   Manrope y Geist Mono (licencia OFL)
└── skill/jte-marca/           skill para que un agente aplique esta guía
```

## 1. Logo

El logo es una palabra JTE cortada por canales finos, como las pistas de un circuito impreso. Dos canales terminan en un nodo circular, uno en la J y otro en la T. Los canales separan el logo en 8 piezas.

| Archivo | Uso |
|---------|-----|
| `logo/jte-logo.svg` | Maestro a color. Uso principal |
| `logo/jte-logo-black.svg`, `jte-logo-white.svg` | Una tinta: negro para impresión, blanco sobre fondos oscuros o verdes |
| `logo/jte-logo-mono-16201a.svg` | Una tinta en el color tinta de la marca |
| `logo/jte-logo-square.svg`, `jte-logo-app-icon.svg` | Avatar y redes sociales; ícono de app (blanco sobre verde) |
| `logo/jte-j-chica.svg` | Solo la J con su nodo. Alternativa opcional para tamaños muy chicos; el favicon usa el logo completo |
| `logo/jte-logo-piezas.svg`, `piezas.json` | Las 8 piezas con nombre (`j-cuna`, `j-cuerpo`, `t-barra`, `t-franja`, `t-fuste`, `e-cuerpo`, `e-brazo-sup`, `e-brazo-medio`), para animar |

**Construcción.** `viewBox` de 685 × 377 (el tamaño del PNG original). Los dos nodos son círculos de radio 19 con centros en (173,64; 317,85) y (413,56; 36,28).

**Origen.** Se vectorizó desde `logoJte.png` con potrace a partir de una ampliación suavizada, y los nodos se rehicieron como círculos exactos. Contra el PNG difiere en menos de 1 píxel. Si existe el archivo vectorial original del diseñador, ese manda.

**Área de resguardo.** Deja libre alrededor del logo al menos el diámetro de un nodo (38 unidades, cerca del 10 % del alto del logo).

**Tamaño mínimo.** Logo completo: 24 px de alto en pantalla y 10 mm impreso. El favicon usa igual el logo completo, por decisión de marca.

### Usos incorrectos

- Cambiar el verde o usar dos colores en el logo.
- Rellenar los canales o los nodos, o cambiar su grosor.
- Agregar sombras, degradados, contornos o efectos.
- Estirar, rotar o inclinar el logo.
- Separar las piezas fuera de una animación.
- Ponerlo sobre fondos con poco contraste o sobre fotos con mucho detalle. Sobre verde u oscuro, usa la versión blanca.

## 2. Color

| Nombre | HEX | RGB | Uso |
|--------|-----|-----|-----|
| **Verde JTE** | `#008522` | 0 · 133 · 34 | Logo, botones, rellenos y acentos |
| Verde texto | `#00691B` | 0 · 105 · 27 | Texto verde de menos de 24 px sobre fondos claros |
| Verde suave | `#E2F1E5` | 226 · 241 · 229 | Fondo de etiquetas y pastillas |
| Tinta | `#16201A` | 22 · 32 · 26 | Texto principal |
| Papel | `#F4F1EA` | 244 · 241 · 234 | Fondo general |
| Blanco | `#FFFFFF` | 255 · 255 · 255 | Tarjetas y superficies |
| Agua | `#4FA3D9` | 79 · 163 · 217 | Solo ilustración (agua, flujo). Nunca para texto |

Colores de estado, solo en paneles y diagramas SCADA para indicar estado, nunca como decoración: en marcha `#22C55E`, falla `#F59E0B`, alarma `#DC2626`.

**Contraste (WCAG).** Blanco sobre Verde JTE: 4,8:1 (sirve para botones y texto). Verde JTE sobre Papel: 4,2:1, solo para texto grande o elementos gráficos; para texto chico usa Verde texto (5,9:1).

**Impresión.** El CMYK aproximado del Verde JTE es 100 · 0 · 74 · 48. El Pantone equivalente está por confirmar con la imprenta, con una prueba física.

## 3. Tipografía

- **Manrope** para todo: títulos, texto e interfaz. Pesos de 400 a 600; no uses 800 ni itálicas.
- **Geist Mono** solo para cifras, etiquetas técnicas y coordenadas.
- Archivos en `fuentes/` (licencia SIL OFL 1.1, permite uso comercial). En web se cargan desde `@fontsource`.
- Escala de la landing: la de Tailwind (12, 14, 16, 18, 20, 24, 30, 36, 48 y 60 px).

## 4. Movimiento

La idea: **un circuito que se arma y se energiza**. Las piezas encajan con precisión, sin rebotes, y un pulso recorre las pistas hasta los nodos.

- Curva única: `cubic-bezier(0.22, 1, 0.36, 1)`. Entradas de 500 a 750 ms; cambios de color u opacidad de al menos 200 ms.
- Solo se anima `transform` y `opacity`.
- Todo respeta `prefers-reduced-motion`: el logo aparece quieto.

| Archivo (`animado/`) | Tipo | Cuándo usarlo |
|----------------------|------|---------------|
| `jte-pulso.svg` / `-blanco` | Bucle de 3,6 s | **Logo animado principal.** Barra de navegación y pie de la landing, firmas, pantallas en espera |
| `jte-carga.svg` / `-blanco` | Bucle de 2,4 s | **Estados de carga.** Precarga de la landing y del portal, página 404 |
| `jte-ensamble.svg` / `-blanco` | Una vez, 1,5 s | Entrada: en la landing el logo se arma y luego pasa al pulso |
| `jte-trazo.svg` | Una vez, 2,3 s | Cortinas y presentaciones técnicas |
| `lottie/jte-ensamble.json`, `.gif`, `.mp4` | Una vez | Apps, redes sociales, video. El JSON funciona con lottie-web y en apps móviles |

Los SVG animados funcionan solos en `<img>`, como fondo CSS o incrustados. Para regenerarlos: `python3 animado/generar.py`. En la landing, el componente `LogoJte` (`jte-dashboard/src/landing/marca/`) hace el ensamble al cargar y después el pulso en bucle (periodo de 6 s en la barra, para que no distraiga, y 3,6 s en el pie).

## 5. Web

`web/` tiene el set completo: `favicon.ico` (16, 32 y 48 px), `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `maskable-512.png` y `site.webmanifest`, más `head-snippet.html` con las etiquetas para el `<head>`. El favicon es el logo completo en verde sobre transparente; desde 180 px, el logo completo en blanco sobre verde. Ya están copiados en `jte-dashboard/public/`.

## 6. Piezas gráficas

Siguen la filosofía [`piezas/filosofia-trazado-vivo.md`](piezas/filosofia-trazado-vivo.md): una red de pistas de circuito dibujada como un levantamiento técnico, con un solo hilo azul que la recorre.

- `piezas/og-image.png`: 1200 × 630, la imagen que aparece al compartir la landing.
- `piezas/afiche-trazado-vivo.pdf` y `.png`: afiche A3 vertical.
- Fondo de la landing: la misma red, generada en el navegador (`jte-dashboard/src/landing/marca/red.ts` y `FondoTrazado.tsx`), muy tenue y densa en los márgenes; con mouse, un foco deja ver la red con más tinta.

Se regeneran con `python3 piezas/generar_piezas.py` (necesita Chromium). La red es determinista: con la misma semilla sale igual.

## 7. Pendiente

- Pantone del Verde JTE, con prueba de impresión.
- Revisión de marca registrada antes de usos comerciales grandes (no se hizo ninguna búsqueda).
- Si aparece el vector original del logo, reemplazar `logo/jte-logo.svg` y volver a exportar las variantes (`export_variants.py` de la skill logo-design).
