# jte-dashboard

Sitio de entrada de JTE Analytics. Un solo build de Vite genera dos páginas:

| Ruta | Archivo | Qué es |
|------|---------|--------|
| `/` | `index.html` → `src/landing/` | Landing pública para clientes potenciales |
| `/clientes/` | `clientes/index.html` → `src/clientes/` | Portal interno con el acceso a cada dashboard (lo que antes estaba en `/`) |

Como son dos `index.html` reales, `/clientes/` funciona en cualquier servidor estático sin reglas de reescritura. Se publica el contenido de `dist/` completo.

```bash
npm install
npm run dev      # http://localhost:5173/ y http://localhost:5173/clientes/
npm run build    # dist/
```

## Antes de publicar

- **Correo de contacto:** `CONTACTO.email` en `src/landing/content.ts` está como `{{correo_contacto}}`. Mientras no se complete, el formulario muestra un error y no envía. Opcionalmente, `CONTACTO.whatsapp` agrega un enlace a WhatsApp.
- **Cifras:** las de `CIFRAS` salen del inventario de `CATALOGO_FEATURES.md` §12 (diciembre 2026). Revísalas cuando cambie.
- No hay testimonios ni logos de clientes: agrégalos solo con autorización del cliente.
- **Imagen para compartir:** `og:image` apunta a `/og-image.png` con ruta relativa. Algunas redes exigen URL absoluta: cámbiala por la del dominio definitivo.

## Landing

Todo el texto está en `src/landing/content.ts`. Los tipos de proyecto que se muestran (`TIPOS`) son:

| Tipo | Clientes de referencia en el repo |
|------|-----------------------------------|
| Pozos y reporte DGA | Auquinco, California, Carracedo, Encinos |
| APR y SSR | Balsas, Tambo, Cuevas, Cumpeo, Zuñiga, Ranguil y la mayoría |
| Tableros eléctricos y bombas | Ranguil (panel completo), Balsas (básico) |
| Riego, viñas e invernaderos | Zagal, Montes, Undurraga, Viveros |
| Gestión en terreno | Mantenimiento, Mediciones, CheckListVehiculos, Cotizaciones |
| Conciliación bancaria | ConciliacionBancaria |

Los nombres de clientes no aparecen en la página.

### Recorrido isométrico (`src/landing/world/`)

Inspirado en la skill *scroll-world*: al bajar, una cámara vuela de isla en isla, una por tipo de proyecto, y la tarjeta de la izquierda (abajo en móvil) cambia con cada parada. En vez de video generado con IA, el mundo es SVG dibujado en código, así que no hay costo de generación y pesa poco.

- `iso.tsx`: primitivas isométricas (`Box`, `Cylinder`, `GableRoof`, `House`, `Tree`, `Pipe`, `Island`, `Callout`) y la paleta.
- `scenes.tsx`: una función por escena, en coordenadas locales (isla de -6 a 6).
- `World.tsx`: ubica las islas en la grilla (`GRID`), define las paradas y mueve la cámara según el scroll (con pausa en cada parada y un leve alejamiento entre islas).

Para agregar un tipo: súmalo a `TIPOS` y a `SceneId` en `content.ts`, dibuja su escena en `scenes.tsx` y dale una posición en `GRID` y `ORDEN` (`World.tsx`). La altura de la sección crece sola (una pantalla por parada).

Detalles a cuidar:

- En SVG, una animación CSS con `transform` pisa el atributo `transform` del mismo elemento. Las animaciones van en un `<g>` interior, nunca en el que posiciona.
- Con `prefers-reduced-motion` la cámara salta de parada en parada y se detienen las animaciones.
- Las animaciones del mundo se pausan cuando la sección no está en pantalla.

### Diagramas SCADA (`src/landing/scada/`)

Los estanques del hero y de la tarjeta "Diagrama del proceso en vivo" usan los componentes de la skill *scada-css-diagrams* (`Tank`, `Pipe`, `Pump`, `Instruments` y `scada.css`, copiados sin cambios), los mismos de los dashboards de clientes. `Diagramas.tsx` arma dos escenarios (760 × 420 y 1200 × 600) escalados al ancho con `ResizeObserver`, y `useCicloEstanque` simula un ciclo de vaciado y llenado que cruza la alarma de nivel bajo; en el hero eso dispara el aviso de WhatsApp. Los valores son ilustrativos y la tarjeta lo dice. La simulación se pausa fuera de pantalla y con movimiento reducido.

### Marca

El logo de la barra y del pie es el componente `src/landing/marca/LogoJte.tsx` (SVG en línea con las 8 piezas del logo: ensamble al cargar y luego el pulso en bucle). Mientras carga el JavaScript se ve el logo "Carga" (precarga en `index.html` y `clientes/index.html`, visible solo si tarda más de 300 ms).

El fondo de toda la página es la red "Trazado vivo" (`FondoTrazado.tsx` y `red.ts`): dos canvas dibujados una sola vez, densos en los márgenes y casi vacíos en la columna de contenido. Con mouse, un foco de 260 px de radio deja ver la red con más tinta; se mueve solo con `transform`, sin redibujar. Los recursos de marca, la guía, los favicons y la imagen OG salen de `jte/marca/` (ver su `README.md`); `public/` tiene una copia de los íconos web, `og-image.png` y `logo-jte-carga.svg` (usado en la 404).

### Sistema visual

Sigue la skill *landing-page-design*: Manrope como única tipografía (Geist Mono solo en cifras), estilos de texto con nombre (`heading-1`, `body-6`, `caption-3`…) en la escala de Tailwind, espaciado en tokens (`--s-*`), fondos planos, iconos Phosphor y la curva `cubic-bezier(0.22, 1, 0.36, 1)` en todas las transiciones. El Verde JTE (`#008522`) se reserva para los CTA y los acentos; el texto verde chico usa `#00691B` para cumplir contraste.
