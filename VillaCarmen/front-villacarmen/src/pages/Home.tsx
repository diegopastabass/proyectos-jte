import { useEffect, useState } from "react";
import Navbar from "../components/Navbar";
import GraphCard from "../components/GraphCard";
import ScadaDiagram from "../components/ScadaDiagram";
import ExportModal from "../components/ExportModal";
import { fetchApi, fetchWithCache, limpiarCacheAntigua } from "../components/fetchWithcache";
import Loading from "./Loading";
import ErrorPage from "./Error";
import logoJte from "../assets/logoJte.png";
import "../index.css";
import "../villacarmen.css";
import {
  DIAS_GRAFICO,
  DIV,
  SIN_DATOS_MIN,
  apiUrl,
  estadoComunicacion,
  formatDuracion,
  formatMinutes,
  formatNumero,
  leer,
  minutosDesde,
  valorDeHoy,
  type DailyMetric,
  type Datos,
  type EstadoComunicacion,
  type Tendencia,
  type TiempoVaciado,
} from "../villacarmen";
import { hoyChile } from "../lib/fechas";

// Cada serie se pide por separado: si una falla, el resto se actualiza y se
// conserva el último valor bueno de la que falló.
type Series = Record<string, DailyMetric[]>;

const REFRESCO_MS = 60000;

const TEXTO_COMUNICACION: Record<EstadoComunicacion, string> = {
  ok: "En línea",
  retrasado: "Retrasado",
  sin_datos: "Sin datos",
};

const TEXTO_TENDENCIA: Record<Tendencia, string> = {
  vaciado: "Vaciando",
  llenado: "Llenando",
  estable: "Estable",
  sin_datos: "Sin tendencia",
};

interface KpiProps {
  label: string;
  value: string;
  unit?: string;
  detalle?: string;
  alarma?: boolean;
  /** Barra de llenado, de 0 a 100. */
  progreso?: number;
}

function Kpi({ label, value, unit, detalle, alarma, progreso }: KpiProps) {
  return (
    <div className={`card vc-card kpi${alarma ? " kpi--alarma" : ""}`}>
      <span className="vc-label">{label}</span>
      <strong className="kpi__valor">
        {value}
        {unit && <small> {unit}</small>}
      </strong>
      {progreso !== undefined && (
        <div className="kpi__barra">
          <div style={{ transform: `scaleX(${Math.min(1, Math.max(0, progreso / 100))})` }} />
        </div>
      )}
      {detalle && <span className="kpi__detalle">{detalle}</span>}
    </div>
  );
}

function Estado({ label, texto, tono }: { label: string; texto: string; tono?: "ok" | "falla" }) {
  return (
    <div className="tablero">
      <span>{label}</span>
      <span className={`tablero__estado${tono ? ` tablero__estado--${tono}` : ""}`}>{texto}</span>
    </div>
  );
}

/** Estado del tablero a partir de las señales 0/1 del snapshot. */
function Tablero({ data }: { data: Datos }) {
  const bomba = leer(data, "bomba");
  const auto = leer(data, "automatico");
  const falla = leer(data, "falla");
  const texto = (v: number | null, si: string, no: string) => (v === null ? "--" : v === 1 ? si : no);
  return (
    <div className="card vc-card comunicacion">
      <h3 className="vc-card__title">Tablero pozo</h3>
      <Estado label="Modo" texto={texto(auto, "Automático", "Apagado")} tono={auto === 1 ? "ok" : undefined} />
      <Estado label="Bomba" texto={texto(bomba, "Encendida", "Apagada")} tono={bomba === 1 ? "ok" : undefined} />
      <Estado label="Falla térmica" texto={texto(falla, "Con falla", "Sin falla")} tono={falla === 1 ? "falla" : undefined} />
    </div>
  );
}

const textoTendencia = (t: TiempoVaciado) => {
  const base = TEXTO_TENDENCIA[t.tendencia];
  if (t.pendiente_m_h === null) return base;
  const cm = Math.round(t.pendiente_m_h * 100);
  return `${base} (${cm > 0 ? "+" : ""}${cm} cm/h)`;
};

const sinSegundos = (texto: string) => texto.replace(/ \d+ s$/, "");

function Home() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<Datos | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());
  const [series, setSeries] = useState<Series>({});
  const [isOpenExport, setIsOpenExport] = useState(false);

  useEffect(() => {
    limpiarCacheAntigua();

    const fetchData = async () => {
      // Se calcula en cada ciclo: la pantalla puede quedar abierta pasada la medianoche
      const hoy = hoyChile();
      const dia = { start: hoy, end: hoy };

      const pedidos: Record<string, Promise<DailyMetric[]>> = {
        nivel: fetchApi("nivel", dia),
        caudal: fetchApi("caudal", dia),
        freatico: fetchApi("freatico", dia),
        solar: fetchApi("solar", dia),
        horometro: fetchWithCache("horometro", hoy),
        totalizador: fetchWithCache("totalizador", hoy),
      };

      const [snapshot, resultados] = await Promise.all([
        fetchApi<Datos>("snapshot").then(
          (valor) => ({ valor }),
          (error: unknown) => ({ error }),
        ),
        Promise.allSettled(Object.values(pedidos)),
      ]);

      if ("valor" in snapshot) setData(snapshot.valor);
      else console.error("Error al cargar snapshot:", snapshot.error);

      const claves = Object.keys(pedidos);
      setSeries((prev) => {
        const siguiente = { ...prev };
        resultados.forEach((r, i) => {
          if (r.status === "fulfilled") siguiente[claves[i]] = r.value;
          else console.error(`Error al cargar ${claves[i]}:`, r.reason);
        });
        return siguiente;
      });
      setAhora(Date.now());
      setLoading(false);
    };

    fetchData();
    const intervalId = setInterval(fetchData, REFRESCO_MS);
    return () => clearInterval(intervalId);
  }, []);

  if (loading) return <Loading />;
  if (!data?.estanque) return <ErrorPage />;

  const { equipos, estanque } = data;
  const hoy = hoyChile();

  const ultimaLectura = equipos.reduce<string>(
    (ultima, e) => (e.time && e.time > ultima ? e.time : ultima),
    "",
  );

  const pct = ((estanque.nivel ?? 0) / estanque.nivel_maximo) * 100;
  const bajo = estanque.nivel !== null && estanque.nivel < estanque.nivel_alerta;
  const t = estanque.tiempo_vaciado;

  const comunicacion = equipos.map((e) => ({
    ...e,
    estado: estadoComunicacion(e.time, ahora),
    minutos: minutosDesde(e.time, ahora),
  }));
  const sinDatos = comunicacion.filter((e) => e.estado === "sin_datos");
  const falla = leer(data, "falla") === 1;

  const caudal = leer(data, "caudal", DIV.caudal);
  const freatico = leer(data, "freatico", DIV.freatico);
  const solar = leer(data, "solar", DIV.solar);
  const horometroHoy = valorDeHoy(series.horometro, hoy);
  const consumoHoy = valorDeHoy(series.totalizador, hoy);
  const totalizador = leer(data, "totalizador");

  return (
    <div className="vc-page">
      <Navbar text={ultimaLectura} ahora={ahora}>
        <button
          className="btn btn-outline-primary"
          aria-label="Exportar a Excel"
          title="Exportar a Excel"
          onClick={() => setIsOpenExport(true)}
        >
          <i className="bi bi-file-earmark-spreadsheet" aria-hidden="true" />
        </button>
      </Navbar>

      <main className="vc-main">
        {(bajo || sinDatos.length > 0 || falla) && (
          <section className="vc-alertas" role="alert">
            {bajo && (
              <div className="vc-alerta">
                <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
                <span>
                  <strong>Nivel crítico en {estanque.nombre}:</strong> {estanque.nivel?.toFixed(2)} m, bajo el
                  umbral de {estanque.nivel_alerta.toFixed(1)} m.
                </span>
              </div>
            )}
            {falla && (
              <div className="vc-alerta">
                <i className="bi bi-lightning-charge-fill" aria-hidden="true" />
                <span>
                  <strong>Falla térmica en el tablero del pozo.</strong>
                </span>
              </div>
            )}
            {sinDatos.map((e) => (
              <div className="vc-alerta" key={e.id}>
                <i className="bi bi-wifi-off" aria-hidden="true" />
                <span>
                  <strong>{e.nombre} sin datos</strong>
                  {e.minutos === null
                    ? ": no hay registros."
                    : ` hace ${formatDuracion(e.minutos)}. Los valores mostrados pueden estar desactualizados.`}
                </span>
              </div>
            ))}
          </section>
        )}

        <section className="vc-kpis" aria-label="Indicadores principales">
          <Kpi
            label={estanque.nombre}
            value={estanque.nivel === null ? "--" : estanque.nivel.toFixed(2)}
            unit={estanque.volumen_m3 === null ? "m" : `m / ${formatNumero(estanque.volumen_m3)} m³`}
            progreso={pct}
            detalle={`${Math.round(pct)} % · ${
              t.tendencia === "vaciado" ? `vacío en ${sinSegundos(t.formatted)}` : textoTendencia(t)
            }`}
            alarma={bajo}
          />
          <Kpi
            label="Bomba hoy"
            value={horometroHoy === null ? "--" : formatMinutes(horometroHoy)}
            detalle={leer(data, "bomba") === 1 ? "En marcha" : "Detenida"}
          />
          <Kpi
            label="Consumo hoy"
            value={consumoHoy === null ? "--" : formatNumero(consumoHoy, 0)}
            unit="m³"
            detalle={`Totalizador ${totalizador === null ? "--" : formatNumero(totalizador, 0)} m³`}
          />
          <Kpi label="Caudal" value={caudal === null ? "--" : caudal.toFixed(2)} unit="l/s" />
          <Kpi
            label="Freático pozo"
            value={freatico === null ? "--" : freatico.toFixed(2)}
            unit="m"
            detalle={`Panel solar ${solar === null ? "--" : solar.toFixed(2)} V`}
          />
        </section>

        <section className="vc-proceso">
          <div className="card vc-card vc-scada d-none d-lg-block">
            <ScadaDiagram data={data} horometro={series.horometro} totalizador={series.totalizador} />
          </div>

          <aside className="vc-lateral" aria-label="Tablero y comunicación">
            <Tablero data={data} />
            <div className="card vc-card comunicacion">
              <h3 className="vc-card__title">Comunicación</h3>
              <ul className="comunicacion__lista">
                {comunicacion.map((e) => (
                  <li key={e.id}>
                    <span className={`comunicacion__punto comunicacion__punto--${e.estado}`} aria-hidden="true" />
                    <div className="comunicacion__equipo">
                      <strong>{e.nombre}</strong>
                    </div>
                    <div className="comunicacion__estado">
                      <span>{TEXTO_COMUNICACION[e.estado]}</span>
                      <small>{e.minutos === null ? "—" : `hace ${formatDuracion(Math.max(0, e.minutos))}`}</small>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="comunicacion__nota">
                Se avisa por WhatsApp si el equipo pasa más de {SIN_DATOS_MIN} min sin datos.
              </p>
            </div>
          </aside>
        </section>

        <h2 className="vc-seccion">Estanque y pozo</h2>
        <section className="vc-grid-2">
          <GraphCard
            title={`Nivel ${estanque.nombre}`}
            subtitulo={textoTendencia(t)}
            chartLabel="Nivel (m)"
            unidad="m"
            divisor={DIV.nivel}
            initialData={series.nivel ?? []}
            type="nivel"
            fetchEndpoint={apiUrl("nivel")}
            nivelMax={Math.max(estanque.nivel_maximo, Math.ceil(estanque.nivel ?? 0))}
            nivelAlarma={estanque.nivel_alerta}
          />
          <GraphCard
            title="Caudal impulsión"
            chartLabel="Caudal (l/s)"
            unidad="l/s"
            divisor={DIV.caudal}
            initialData={series.caudal ?? []}
            type="caudal"
            fetchEndpoint={apiUrl("caudal")}
          />
          <GraphCard
            title="Horómetro diario bomba"
            subtitulo={`Últimos ${DIAS_GRAFICO} días`}
            chartLabel="Horas de operación"
            initialData={series.horometro ?? []}
            type="horometro"
          />
          <GraphCard
            title="Consumo diario (totalizador)"
            subtitulo={`Últimos ${DIAS_GRAFICO} días`}
            chartLabel="Consumo (m³)"
            unidad="m³"
            initialData={series.totalizador ?? []}
            type="totalizador"
          />
          <GraphCard
            title="Nivel freático"
            chartLabel="Freático (m)"
            unidad="m"
            divisor={DIV.freatico}
            initialData={series.freatico ?? []}
            type="caudal"
            fetchEndpoint={apiUrl("freatico")}
          />
          <GraphCard
            title="Panel solar"
            chartLabel="Tensión (V)"
            unidad="V"
            divisor={DIV.solar}
            initialData={series.solar ?? []}
            type="caudal"
            fetchEndpoint={apiUrl("solar")}
          />
        </section>
      </main>

      <footer className="vc-footer">
        <p className="text-body-secondary mb-0">&copy; {new Date().getFullYear()} JTE Analytics.</p>
        <img src={logoJte} alt="JTE Analytics" width={40} height={24} />
      </footer>

      <ExportModal show={isOpenExport} onClose={() => setIsOpenExport(false)} />
    </div>
  );
}

export default Home;
