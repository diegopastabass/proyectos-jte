// Exportador a Excel (F1 del catálogo, referencia Undurraga) adaptado a las
// rutas de api-hornillas. El libro se arma en el navegador con exceljs, que se
// carga recién al exportar.
import { useState } from "react";
import { Alert, Button, ButtonGroup, Col, Form, Row, Spinner } from "react-bootstrap";
import { LINEAS, ORDEN_LINEAS, PSI_POR_BAR, SITIO, apiUrl, type DailyMetric, type LineaId } from "../hornillas";
import { diaChile, horaChile, hoyChile, listarDias, sumarDias } from "../lib/fechas";

type TipoReporte = "diario" | "hora" | "caudal" | "horometro" | "presion" | "nivel";
type Reporte = "todo" | `${LineaId}_${TipoReporte}`;

const TIPOS: Record<TipoReporte, string> = {
  diario: "Consumo diario",
  hora: "Consumo por hora",
  caudal: "Caudal (lecturas)",
  horometro: "Horómetro diario",
  presion: "Presión (lecturas)",
  nivel: "Nivel del estanque (lecturas)",
};

/** Las series de lecturas crudas (cada 5 min) se limitan para no colgar el navegador. */
const LECTURAS_MAX_DIAS = 92;
const TIPOS_LECTURAS: TipoReporte[] = ["caudal", "presion", "nivel"];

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

const lecturas = (datos: DailyMetric[], divisor = 1): Fila[] =>
  datos.map((p) => [diaChile(p.time), horaChile(p.time), p.value / divisor]);

/** Nombre de hoja: Excel admite 31 caracteres y no acepta []:*?/\ */
const nombreHoja = (texto: string) => texto.replace(/[[\]:*?/\\]/g, "").slice(0, 31);

async function hojaDe(linea: LineaId, tipo: TipoReporte, start: string, end: string): Promise<Hoja> {
  const l = LINEAS[linea];
  const rango = { start, end };
  const titulo = `${l.nombre} · ${TIPOS[tipo]}`;
  switch (tipo) {
    case "diario": {
      const datos = await getSerie(l.totalizador, rango);
      return {
        nombre: nombreHoja(`Diario ${l.corto}`),
        titulo,
        columnas: ["Fecha", "Consumo (m³)"],
        filas: datos.map((p) => [p.time, p.value]),
        anchos: [12, 14],
      };
    }
    case "hora": {
      const datos = await getSerie("consumo_hora", { ...rango, linea });
      return {
        nombre: nombreHoja(`Hora ${l.corto}`),
        titulo: `${titulo} (totalizador)`,
        columnas: ["Fecha", "Hora", "Consumo (m³)"],
        filas: lecturas(datos),
        anchos: [12, 8, 14],
      };
    }
    case "horometro": {
      const datos = await getSerie(l.horometro, rango);
      return {
        nombre: nombreHoja(`Horómetro ${l.corto}`),
        titulo: `${titulo} (según caudal)`,
        columnas: ["Fecha", "Horas de operación"],
        filas: datos.map((p) => [p.time, p.value === null ? null : Math.round((p.value / 60) * 100) / 100]),
        anchos: [12, 18],
      };
    }
    case "caudal": {
      const datos = await getSerie(l.caudal, rango);
      return {
        nombre: nombreHoja(`Caudal ${l.corto}`),
        titulo,
        columnas: ["Fecha", "Hora", "Caudal (l/s)"],
        filas: lecturas(datos),
        anchos: [12, 8, 14],
      };
    }
    case "presion": {
      if (!l.presion) throw new Error(`${l.nombre} no tiene presión.`);
      const datos = await getSerie(l.presion, rango);
      return {
        nombre: nombreHoja(`Presión ${l.corto}`),
        titulo,
        columnas: ["Fecha", "Hora", "Presión (bar)"],
        filas: lecturas(datos, PSI_POR_BAR),
        anchos: [12, 8, 14],
      };
    }
    case "nivel": {
      if (!l.nivel) throw new Error(`${l.nombre} no tiene nivel.`);
      const datos = await getSerie(l.nivel, rango);
      return {
        nombre: nombreHoja(`Nivel ${l.corto}`),
        titulo,
        columnas: ["Fecha", "Hora", "Nivel (m)"],
        filas: lecturas(datos),
        anchos: [12, 8, 12],
      };
    }
  }
}

/** Consumo diario de las tres líneas lado a lado (sin cálculos entre ellas) y horómetro del pozo. */
async function hojaResumen(start: string, end: string): Promise<Hoja> {
  const rango = { start, end };
  const [series, horometro] = await Promise.all([
    Promise.all(ORDEN_LINEAS.map((id) => getSerie(LINEAS[id].totalizador, rango))),
    getSerie(LINEAS.pozo.horometro, rango),
  ]);
  const mapas = series.map((serie) => new Map(serie.map((p) => [p.time, p.value])));
  const horas = new Map(horometro.map((p) => [p.time, p.value === null ? null : Math.round((p.value / 60) * 100) / 100]));
  return {
    nombre: "Resumen diario",
    titulo: "Consumo diario por línea",
    columnas: [
      "Fecha",
      ...ORDEN_LINEAS.map((id) => `${id === "pozo" ? "Producción pozo" : `Salida ${LINEAS[id].nombre}`} (m³)`),
      "Horas de operación pozo",
    ],
    filas: listarDias(start, end).map((d) => [d, ...mapas.map((m) => m.get(d) ?? null), horas.get(d) ?? null]),
    anchos: [12, ...ORDEN_LINEAS.map(() => 26), 22],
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

/** El pozo no tiene presión ni nivel. */
const tiposDe = (id: LineaId): TipoReporte[] =>
  (Object.keys(TIPOS) as TipoReporte[]).filter((t) => {
    if (t === "presion") return !!LINEAS[id].presion;
    if (t === "nivel") return !!LINEAS[id].nivel;
    return true;
  });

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
    const tipo = reporte === "todo" ? null : (reporte.split("_")[1] as TipoReporte);
    const incluyeLecturas = tipo === null || TIPOS_LECTURAS.includes(tipo);
    if (incluyeLecturas && listarDias(startDate, endDate).length > LECTURAS_MAX_DIAS) {
      setMensaje({
        tipo: "danger",
        texto: `Las lecturas (caudal, presión, nivel) se exportan hasta ${LECTURAS_MAX_DIAS} días. Para rangos mayores elige un consumo diario u horómetro.`,
      });
      return;
    }

    setMensaje(null);
    setLoading(true);
    try {
      let hojas: Hoja[];
      if (reporte === "todo") {
        hojas = [
          await hojaResumen(startDate, endDate),
          ...(await Promise.all([
            ...ORDEN_LINEAS.map((id) => hojaDe(id, "hora", startDate, endDate)),
            ...ORDEN_LINEAS.map((id) => hojaDe(id, "caudal", startDate, endDate)),
            hojaDe("est1", "nivel", startDate, endDate),
            hojaDe("est2", "nivel", startDate, endDate),
            hojaDe("est1", "presion", startDate, endDate),
            hojaDe("est2", "presion", startDate, endDate),
          ])),
        ];
      } else {
        const [linea, t] = reporte.split("_") as [LineaId, TipoReporte];
        hojas = [await hojaDe(linea, t, startDate, endDate)];
      }

      const conDatos = (h: Hoja) => h.filas.some((f) => f.slice(1).some((v) => typeof v === "number"));
      if (!hojas.some(conDatos)) {
        setMensaje({ tipo: "info", texto: "No hay datos para el rango seleccionado." });
        return;
      }
      await descargarLibro(hojas, startDate, endDate, `hornillas_${reporte}_${startDate}_${endDate}.xlsx`);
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
          <option value="todo">Todo (resumen diario, consumo por hora y lecturas)</option>
          {ORDEN_LINEAS.map((id) => (
            <optgroup key={id} label={id === "pozo" ? "Pozo" : `Salida ${LINEAS[id].nombre}`}>
              {tiposDe(id).map((tipo) => (
                <option key={tipo} value={`${id}_${tipo}`}>
                  {LINEAS[id].nombre} · {TIPOS[tipo]}
                </option>
              ))}
            </optgroup>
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
        Días en hora de Chile. Las lecturas de caudal, presión y nivel se exportan
        hasta {LECTURAS_MAX_DIAS} días.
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
