import { useRef, useState } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Tooltip,
  Legend,
  type ChartOptions,
  type TooltipItem,
} from "chart.js";
import { Line, Bar } from "react-chartjs-2";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { format } from "date-fns";
import { DIAS_GRAFICO, type DailyMetric } from "../villacarmen";
import { etiquetaDia, horaChile, hoyChile } from "../lib/fechas";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Filler,
  Tooltip,
  Legend,
);

export interface GraphCardProps {
  title: string;
  chartLabel: string;
  /** Lecturas (nivel, caudal, presión) o valores diarios (totalizador, horómetro). */
  initialData: DailyMetric[];
  type: "nivel" | "caudal" | "horometro" | "totalizador";
  /** Unidad para el tooltip. */
  unidad?: string;
  /** Divide cada valor antes de graficarlo (p. ej. cm → m con 100). */
  divisor?: number;
  /** Opcional: sin máximo la escala es automática. */
  nivelMax?: number;
  nivelAlarma?: number;
  /** Ruta completa para consultar otro día (solo series de lecturas). */
  fetchEndpoint?: string;
  /** Texto bajo el título (por ejemplo, la tendencia). */
  subtitulo?: string;
}

const TINTA = "#1f2933";
const TENUE = "#66727f";
const LINEA = "#e2e7ed";
const AGUA = "#0f7a91";
const ALARMA = "#dc2626";

const minutesToHHMM = (mins: number): string => {
  const hours = Math.floor(mins / 60);
  const minutes = Math.round(mins % 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
};

function GraphCard({
  title,
  chartLabel,
  initialData,
  type,
  unidad = "",
  divisor = 1,
  nivelMax,
  nivelAlarma,
  fetchEndpoint,
  subtitulo,
}: GraphCardProps) {
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [datosFecha, setDatosFecha] = useState<DailyMetric[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const esDiario = type === "horometro" || type === "totalizador";

  // La consulta se lanza al elegir la fecha (no en un efecto). `pedido` evita que
  // una respuesta lenta de una fecha anterior pise la de la fecha actual.
  const pedido = useRef(0);
  const elegirFecha = (date: Date | null) => {
    setSelectedDate(date);
    setError(null);
    const id = ++pedido.current;
    if (!date || !fetchEndpoint) {
      setDatosFecha(null);
      setIsLoading(false);
      return;
    }
    const dia = format(date, "yyyy-MM-dd");
    const url = new URL(fetchEndpoint);
    url.searchParams.set("start", dia);
    url.searchParams.set("end", dia);
    setIsLoading(true);
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<DailyMetric[]>;
      })
      .then((d) => id === pedido.current && setDatosFecha(d))
      .catch(() => id === pedido.current && setError("No se pudieron cargar los datos de ese día."))
      .finally(() => id === pedido.current && setIsLoading(false));
  };

  // Los gráficos diarios muestran solo los últimos DIAS_GRAFICO días, aunque la
  // serie (o la caché) traiga más.
  const fuente = datosFecha ?? initialData;
  const datos = esDiario ? fuente.slice(-DIAS_GRAFICO) : fuente;

  const labels = datos.map((d) => (esDiario ? etiquetaDia(d.time) : horaChile(d.time)));
  // Un día sin datos queda como hueco (null), no como 0
  const values = datos.map((d) => (d.value === null ? null : d.value / divisor));

  const formatear = (v: number) =>
    type === "horometro" ? `${minutesToHHMM(v)} h` : `${v.toFixed(2)} ${unidad}`.trim();

  const datasets = [
    {
      label: chartLabel,
      data: values,
      backgroundColor: esDiario ? "rgba(15, 122, 145, 0.75)" : "rgba(15, 122, 145, 0.12)",
      borderColor: AGUA,
      borderWidth: esDiario ? 0 : 2,
      borderRadius: esDiario ? 4 : 0,
      fill: !esDiario,
      tension: 0.3,
      pointRadius: 0,
      pointHoverRadius: 4,
      spanGaps: false,
    },
    ...(nivelAlarma !== undefined
      ? [
          {
            label: "Nivel de alarma",
            data: Array(values.length).fill(nivelAlarma),
            borderColor: ALARMA,
            backgroundColor: ALARMA,
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointRadius: 0,
            fill: false,
          },
        ]
      : []),
  ];

  const options: ChartOptions<"line" | "bar"> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 300 },
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: nivelAlarma !== undefined, labels: { color: TINTA, boxWidth: 14 } },
      tooltip: {
        callbacks: {
          label: (ctx: TooltipItem<"line" | "bar">) => {
            const v = ctx.raw as number | null;
            if (v === null) return `${ctx.dataset.label}: sin datos`;
            return `${ctx.dataset.label}: ${formatear(v)}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: TENUE, maxRotation: 0, autoSkipPadding: 24 },
      },
      y: {
        beginAtZero: true,
        max: nivelMax,
        grid: { color: LINEA },
        ticks: {
          color: TENUE,
          stepSize: type === "horometro" ? 180 : undefined,
          callback: (value) => (type === "horometro" ? minutesToHHMM(Number(value)) : value),
        },
      },
    },
  };

  const sinDatos = datos.length === 0 || values.every((v) => v === null);

  return (
    <div className="card vc-card grafico">
      <div className="grafico__head">
        <div>
          <h3 className="grafico__titulo">{title}</h3>
          {subtitulo && <span className="grafico__subtitulo">{subtitulo}</span>}
        </div>
        {!esDiario && fetchEndpoint && (
          <DatePicker
            selected={selectedDate}
            onChange={elegirFecha}
            dateFormat="yyyy-MM-dd"
            maxDate={new Date(`${hoyChile()}T12:00:00`)}
            className="form-control form-control-sm grafico__fecha"
            placeholderText="Hoy"
            isClearable
            aria-label={`Consultar otro día de ${title}`}
          />
        )}
      </div>
      <div className="grafico__lienzo">
        {isLoading && <div className="grafico__overlay">Cargando…</div>}
        {!isLoading && (error || sinDatos) && (
          <div className="grafico__overlay">{error ?? "Sin datos para el período."}</div>
        )}
        {esDiario ? (
          <Bar data={{ labels, datasets }} options={options as ChartOptions<"bar">} />
        ) : (
          <Line data={{ labels, datasets }} options={options as ChartOptions<"line">} />
        )}
      </div>
    </div>
  );
}

export default GraphCard;
