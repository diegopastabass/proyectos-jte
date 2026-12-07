// Exportador a Excel (F1 del catálogo) adaptado a las rutas de api-carmen. El
// libro se arma en el navegador con exceljs, que se carga recién al exportar.
import { useState } from "react";
import { Alert, Button, ButtonGroup, Col, Form, Row, Spinner } from "react-bootstrap";
import { DIV, ESTANQUES, ORDEN_ESTANQUES, SITIO, apiUrl, type DailyMetric, type EstanqueId } from "../carmen";
import { diaChile, horaChile, hoyChile, listarDias, sumarDias } from "../lib/fechas";

type Reporte =
  | "todo"
  | "resumen"
  | `nivel_${EstanqueId}`
  | "freatico"
  | "presion"
  | "solar";

const NOMBRE: Record<EstanqueId, string> = { pozo: "Estanque Pozo", cerro: "Estanque Cerro" };

/** Series de lecturas: ruta de la API, divisor, columna y nombres. */
const LECTURAS: Record<
  Exclude<Reporte, "todo" | "resumen">,
  { ruta: string; divisor: number; columna: string; hoja: string; titulo: string }
> = {
  nivel_pozo: { ruta: ESTANQUES.pozo.endpoint, divisor: DIV.nivelPozo, columna: "Nivel (m)", hoja: "Nivel Pozo", titulo: "Nivel Estanque Pozo" },
  nivel_cerro: { ruta: ESTANQUES.cerro.endpoint, divisor: DIV.nivelCerro, columna: "Nivel (m)", hoja: "Nivel Cerro", titulo: "Nivel Estanque Cerro" },
  freatico: { ruta: "freatico", divisor: DIV.freatico, columna: "Freático (m)", hoja: "Freático", titulo: "Nivel freático del pozo" },
  presion: { ruta: "presion", divisor: DIV.presion, columna: "Presión (bar)", hoja: "Presión", titulo: "Presión de impulsión" },
  solar: { ruta: "solar", divisor: DIV.solar, columna: "Tensión (V)", hoja: "Solar", titulo: "Panel solar sentina" },
};

type ClaveLectura = keyof typeof LECTURAS;

/** Las lecturas crudas (cada 2-3 min) se limitan para no colgar el navegador. */
const LECTURAS_MAX_DIAS = 92;

type Fila = (string | number | null)[];

interface Hoja {
  nombre: string;
  titulo: string;
  columnas: string[];
  filas: Fila[];
  anchos: number[];
}

async function getSerie(ruta: string, params: Record<string, string>): Promise<DailyMetric[]> {
  const res = await fetch(apiUrl(ruta, params));
  if (!res.ok) throw new Error(`Error ${res.status} al consultar ${ruta}`);
  const datos = (await res.json()) as { time: string; value: number | string | null }[];
  return datos.map((d) => ({ time: d.time, value: d.value === null ? null : Number(d.value) }));
}

const lecturas = (datos: DailyMetric[], divisor: number): Fila[] =>
  datos.map((p) => [diaChile(p.time), horaChile(p.time), p.value === null ? null : p.value / divisor]);

async function hojaLecturas(clave: ClaveLectura, start: string, end: string): Promise<Hoja> {
  const l = LECTURAS[clave];
  const datos = await getSerie(l.ruta, { start, end });
  return {
    nombre: l.hoja,
    titulo: l.titulo,
    columnas: ["Fecha", "Hora", l.columna],
    filas: lecturas(datos, l.divisor),
    anchos: [12, 8, 16],
  };
}

const redondear = (v: number) => Math.round(v * 100) / 100;

/** Por día: horas de operación de cada bomba y nivel mínimo, medio y máximo de cada estanque. */
async function hojaResumen(start: string, end: string, conNiveles: boolean): Promise<Hoja> {
  const rango = { start, end };
  const horometros = await Promise.all(
    ORDEN_ESTANQUES.map((id) => getSerie(ESTANQUES[id].horometro, rango)),
  );
  const horas = horometros.map(
    (serie) => new Map(serie.map((p) => [p.time, p.value === null ? null : redondear(p.value / 60)])),
  );
  const niveles = conNiveles
    ? await Promise.all(
        ORDEN_ESTANQUES.map(async (id) => {
          const porDia = new Map<string, number[]>();
          for (const p of await getSerie(ESTANQUES[id].endpoint, rango)) {
            if (p.value === null) continue;
            const dia = diaChile(p.time);
            const lista = porDia.get(dia) ?? [];
            lista.push(p.value / ESTANQUES[id].divisor);
            porDia.set(dia, lista);
          }
          return porDia;
        }),
      )
    : [];
  const estadisticas = (v: number[] | undefined) =>
    v?.length
      ? [
          redondear(v.reduce((a, b) => Math.min(a, b))),
          redondear(v.reduce((a, b) => a + b, 0) / v.length),
          redondear(v.reduce((a, b) => Math.max(a, b))),
        ]
      : [null, null, null];

  return {
    nombre: "Resumen diario",
    titulo: "Resumen diario",
    columnas: [
      "Fecha",
      "Horas bomba pozo",
      "Horas bomba sentina",
      ...(conNiveles
        ? ORDEN_ESTANQUES.flatMap((id) => [
            `${NOMBRE[id]} mín (m)`,
            `${NOMBRE[id]} medio (m)`,
            `${NOMBRE[id]} máx (m)`,
          ])
        : []),
    ],
    filas: listarDias(start, end).map((d) => [
      d,
      ...horas.map((m) => m.get(d) ?? null),
      ...niveles.flatMap((m) => estadisticas(m.get(d))),
    ]),
    anchos: [12, 20, 20, ...(conNiveles ? Array<number>(6).fill(26) : [])],
  };
}

async function descargarLibro(hojas: Hoja[], start: string, end: string, archivo: string) {
  const { default: ExcelJS } = await import("exceljs");
  const libro = new ExcelJS.Workbook();
  libro.creator = "JTE Analytics";

  for (const hoja of hojas) {
    const ws = libro.addWorksheet(hoja.nombre);
    ws.addRow([hoja.titulo]).font = { bold: true, size: 13 };
    ws.addRow([`${SITIO} · del ${start} al ${end} (hora Chile)`]).font = { italic: true };
    ws.addRow([]);
    ws.addRow(hoja.columnas).font = { bold: true };
    ws.addRows(hoja.filas);
    ws.columns = hoja.anchos.map((width) => ({ width }));
    ws.views = [{ state: "frozen", ySplit: 4 }];
  }

  const buffer = await libro.xlsx.writeBuffer();
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = archivo;
  a.click();
  // Firefox y Safari necesitan la URL viva un momento después del clic
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const ATAJOS: { etiqueta: string; rango: (hoy: string) => [string, string] }[] = [
  { etiqueta: "Hoy", rango: (hoy) => [hoy, hoy] },
  { etiqueta: "7 días", rango: (hoy) => [sumarDias(hoy, -6), hoy] },
  { etiqueta: "Mes actual", rango: (hoy) => [`${hoy.slice(0, 7)}-01`, hoy] },
  {
    etiqueta: "Mes anterior",
    rango: (hoy) => {
      const fin = sumarDias(`${hoy.slice(0, 7)}-01`, -1);
      return [`${fin.slice(0, 7)}-01`, fin];
    },
  },
];

interface ExportToExcelProps {
  onClose?: () => void;
}

export default function ExportToExcel({ onClose }: ExportToExcelProps) {
  const hoy = hoyChile();
  const [reporte, setReporte] = useState<Reporte>("todo");
  const [startDate, setStartDate] = useState(sumarDias(hoy, -6));
  const [endDate, setEndDate] = useState(hoy);
  const [loading, setLoading] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "danger" | "info"; texto: string } | null>(null);

  const handleExport = async () => {
    if (!startDate || !endDate) {
      setMensaje({ tipo: "danger", texto: "Selecciona ambas fechas." });
      return;
    }
    if (startDate > endDate) {
      setMensaje({ tipo: "danger", texto: "La fecha de inicio debe ser anterior o igual a la de fin." });
      return;
    }
    if (endDate > hoy) {
      setMensaje({ tipo: "danger", texto: "Las fechas no pueden ser posteriores a hoy." });
      return;
    }
    const dias = listarDias(startDate, endDate).length;
    if (reporte !== "resumen" && dias > LECTURAS_MAX_DIAS) {
      setMensaje({
        tipo: "danger",
        texto: `Las lecturas se exportan hasta ${LECTURAS_MAX_DIAS} días. Para rangos mayores elige el resumen de horómetros.`,
      });
      return;
    }

    setMensaje(null);
    setLoading(true);
    try {
      let hojas: Hoja[];
      if (reporte === "todo") {
        hojas = [
          await hojaResumen(startDate, endDate, true),
          ...(await Promise.all(
            (Object.keys(LECTURAS) as ClaveLectura[]).map((c) => hojaLecturas(c, startDate, endDate)),
          )),
        ];
      } else if (reporte === "resumen") {
        // Los niveles del resumen salen de lecturas crudas: solo en rangos acotados
        hojas = [await hojaResumen(startDate, endDate, dias <= LECTURAS_MAX_DIAS)];
      } else {
        hojas = [await hojaLecturas(reporte, startDate, endDate)];
      }

      const conDatos = (h: Hoja) => h.filas.some((f) => f.slice(1).some((v) => typeof v === "number"));
      if (!hojas.some(conDatos)) {
        setMensaje({ tipo: "info", texto: "No hay datos para el rango seleccionado." });
        return;
      }
      await descargarLibro(hojas, startDate, endDate, `carmen_${reporte}_${startDate}_${endDate}.xlsx`);
    } catch (error) {
      setMensaje({
        tipo: "danger",
        texto: error instanceof Error ? error.message : "Ocurrió un error al exportar los datos.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Form onSubmit={(e) => e.preventDefault()}>
      <Form.Group className="mb-3" controlId="selectorReporte">
        <Form.Label>Reporte</Form.Label>
        <Form.Select value={reporte} onChange={(e) => setReporte(e.target.value as Reporte)}>
          <option value="todo">Todo (resumen diario y lecturas)</option>
          <option value="resumen">Resumen diario (horómetros y niveles)</option>
          {(Object.keys(LECTURAS) as ClaveLectura[]).map((c) => (
            <option key={c} value={c}>
              {LECTURAS[c].titulo} (lecturas)
            </option>
          ))}
        </Form.Select>
      </Form.Group>

      <ButtonGroup size="sm" className="mb-3 flex-wrap" aria-label="Rangos rápidos">
        {ATAJOS.map(({ etiqueta, rango }) => (
          <Button
            key={etiqueta}
            variant="outline-secondary"
            onClick={() => {
              const [s, e] = rango(hoy);
              setStartDate(s);
              setEndDate(e);
            }}
          >
            {etiqueta}
          </Button>
        ))}
      </ButtonGroup>

      <Row className="mb-3">
        <Col>
          <Form.Label htmlFor="exportInicio">Desde</Form.Label>
          <Form.Control
            id="exportInicio"
            type="date"
            value={startDate}
            max={hoy}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </Col>
        <Col>
          <Form.Label htmlFor="exportFin">Hasta</Form.Label>
          <Form.Control
            id="exportFin"
            type="date"
            value={endDate}
            max={hoy}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </Col>
      </Row>

      <Form.Text className="d-block mb-3">
        Días en hora de Chile. Las lecturas se exportan hasta {LECTURAS_MAX_DIAS} días.
      </Form.Text>

      {mensaje && (
        <Alert variant={mensaje.tipo} className="py-2">
          {mensaje.texto}
        </Alert>
      )}

      <div className="d-flex justify-content-end gap-2 mt-4">
        <Button variant="secondary" onClick={onClose} disabled={loading}>
          Cancelar
        </Button>
        <Button variant="success" onClick={handleExport} disabled={loading}>
          {loading ? (
            <>
              <Spinner animation="border" size="sm" className="me-2" />
              Exportando...
            </>
          ) : (
            "Exportar a Excel"
          )}
        </Button>
      </div>
    </Form>
  );
}
