import { useEffect, useState } from "react";
import Navbar from "../components/Navbar";
import GraphCard from "../components/GraphCard";
import ScadaDiagram from "../components/ScadaDiagram";
import ExportModal from "../components/ExportModal";
import { fetchApi, fetchWithCache, limpiarCacheAntigua } from "../components/fetchWithcache";
import Loading from "./Loading";
import ErrorPage from "./Error";
import lgoJte from "../assets/logoJte.png";
import "../index.css";
import "../carmen.css";
import {
  DIAS_GRAFICO,
  DIV,
  ESTANQUES,
  ORDEN_ESTANQUES,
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
  type EstanqueId,
  type Tendencia,
} from "../carmen";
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
    <div className={`card carmen-card kpi${alarma ? " kpi--alarma" : ""}`}>
      <span className="carmen-label">{label}</span>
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

/** Estado de un tablero a partir de las señales 0/1 del snapshot. */
function Tablero({ titulo, data, grupo }: { titulo: string; data: Datos; grupo: "POZO" | "SENTINA" }) {
  const bomba = leer(data, grupo, "bomba");
  const auto = leer(data, grupo, "automatico");
  const falla = leer(data, grupo, "falla");
  const texto = (v: number | null, si: string, no: string) => (v === null ? "--" : v === 1 ? si : no);
  return (
    <div className="card carmen-card comunicacion">
      <h3 className="carmen-card__title">{titulo}</h3>
      <Estado label="Modo" texto={texto(auto, "Automático", "Apagado")} tono={auto === 1 ? "ok" : undefined} />
      <Estado label="Bomba" texto={texto(bomba, "Encendida", "Apagada")} tono={bomba === 1 ? "ok" : undefined} />
      {grupo === "POZO" && (
        <Estado label="Falla térmica" texto={texto(falla, "Con falla", "Sin falla")} tono={falla === 1 ? "falla" : undefined} />
      )}
    </div>
  );
}

const textoTendencia = (t: Datos["estanques"][EstanqueId]["tiempo_vaciado"]) => {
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
        ...Object.fromEntries(
          ORDEN_ESTANQUES.flatMap((id) => [
            [`nivel_${id}`, fetchApi<DailyMetric[]>(ESTANQUES[id].endpoint, dia)],
            [`horometro_${id}`, fetchWithCache(ESTANQUES[id].horometro, hoy)],
          ]),
        ),
        presion: fetchApi("presion", dia),
        freatico: fetchApi("freatico", dia),
        solar: fetchApi("solar", dia),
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
  if (!data?.estanques) return <ErrorPage />;

  const { equipos, estanques } = data;
  const hoy = hoyChile();

  const ultimaLectura = equipos.reduce<string>(
    (ultima, e) => (e.time && e.time > ultima ? e.time : ultima),
    "",
  );

  const tanques = ORDEN_ESTANQUES.map((id) => {
    const info = estanques[id];
    return {
      id,
      ...ESTANQUES[id],
      ...info,
      pct: ((info.nivel ?? 0) / info.nivel_maximo) * 100,
      bajo: info.nivel !== null && info.nivel < info.nivel_alerta,
    };
  });

  const comunicacion = equipos.map((e) => ({
    ...e,
    estado: estadoComunicacion(e.time, ahora),
    minutos: minutosDesde(e.time, ahora),
  }));
  const sinDatos = comunicacion.filter((e) => e.estado === "sin_datos");
  const fallaPozo = leer(data, "POZO", "falla") === 1;

  const presion = leer(data, "SENTINA", "AI23", DIV.presion);
  const freatico = leer(data, "POZO", "freatico", DIV.freatico);
  const solar = leer(data, "SENTINA", "solar", DIV.solar);

  return (
    <div className="carmen-page">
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

      <main className="carmen-main">
        {(tanques.some((t) => t.bajo) || sinDatos.length > 0 || fallaPozo) && (
          <section className="carmen-alertas" role="alert">
            {tanques
              .filter((t) => t.bajo)
              .map((t) => (
                <div className="carmen-alerta" key={t.id}>
                  <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
                  <span>
                    <strong>Nivel crítico en {t.nombre}:</strong> {t.nivel?.toFixed(2)} m, bajo el
                    umbral de {t.nivel_alerta.toFixed(1)} m.
                  </span>
                </div>
              ))}
            {fallaPozo && (
              <div className="carmen-alerta">
                <i className="bi bi-lightning-charge-fill" aria-hidden="true" />
                <span>
                  <strong>Falla térmica en el tablero del pozo.</strong>
                </span>
              </div>
            )}
            {sinDatos.map((e) => (
              <div className="carmen-alerta" key={e.id}>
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

        <section className="carmen-kpis" aria-label="Indicadores principales">
          {tanques.map((t) => (
            <Kpi
              key={t.id}
              label={t.nombre}
              value={t.nivel === null ? "--" : t.nivel.toFixed(2)}
              unit={t.volumen_m3 === null ? "m" : `m / ${formatNumero(t.volumen_m3)} m³`}
              progreso={t.pct}
              detalle={`${Math.round(t.pct)} % · ${
                t.tiempo_vaciado.tendencia === "vaciado"
                  ? `vacío en ${sinSegundos(t.tiempo_vaciado.formatted)}`
                  : textoTendencia(t.tiempo_vaciado)
              }`}
              alarma={t.bajo}
            />
          ))}
          {tanques.map((t) => {
            const minutos = valorDeHoy(series[`horometro_${t.id}`], hoy);
            return (
              <Kpi
                key={`h-${t.id}`}
                label={`${t.bomba} hoy`}
                value={minutos === null ? "--" : formatMinutes(minutos)}
                detalle={leer(data, t.grupo, "bomba") === 1 ? "En marcha" : "Detenida"}
              />
            );
          })}
          <Kpi
            label="Presión impulsión"
            value={presion === null ? "--" : presion.toFixed(2)}
            unit="bar"
          />
          <Kpi
            label="Freático pozo"
            value={freatico === null ? "--" : freatico.toFixed(2)}
            unit="m"
            detalle={`Panel solar sentina ${solar === null ? "--" : solar.toFixed(2)} V`}
          />
        </section>

        <section className="carmen-proceso">
          <div className="card carmen-card carmen-scada d-none d-lg-block">
            <ScadaDiagram
              data={data}
              horometro={{ pozo: series.horometro_pozo, cerro: series.horometro_cerro }}
            />
          </div>

          <aside className="carmen-lateral" aria-label="Tableros y comunicación">
            <Tablero titulo="Tablero pozo" data={data} grupo="POZO" />
            <Tablero titulo="Tablero sentina" data={data} grupo="SENTINA" />
            <div className="card carmen-card comunicacion">
              <h3 className="carmen-card__title">Comunicación</h3>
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
                Se avisa por WhatsApp si un equipo pasa más de {SIN_DATOS_MIN} min sin datos.
              </p>
            </div>
          </aside>
        </section>

        <h2 className="carmen-seccion">Estanques</h2>
        <section className="carmen-grid-2">
          {tanques.map((t) => (
            <GraphCard
              key={t.id}
              title={`Nivel ${t.nombre}`}
              subtitulo={textoTendencia(t.tiempo_vaciado)}
              chartLabel="Nivel (m)"
              unidad="m"
              divisor={t.divisor}
              initialData={series[`nivel_${t.id}`] ?? []}
              type="nivel"
              fetchEndpoint={apiUrl(t.endpoint)}
              nivelMax={Math.max(t.nivel_maximo, Math.ceil(t.nivel ?? 0))}
              nivelAlarma={t.nivel_alerta}
            />
          ))}
          {tanques.map((t) => (
            <GraphCard
              key={`h-${t.id}`}
              title={`Horómetro diario ${t.bomba.toLowerCase()}`}
              subtitulo={`Últimos ${DIAS_GRAFICO} días`}
              chartLabel="Horas de operación"
              initialData={series[`horometro_${t.id}`] ?? []}
              type="horometro"
            />
          ))}
        </section>

        <h2 className="carmen-seccion">Pozo e impulsión</h2>
        <section className="carmen-grid-3">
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
            title="Presión impulsión"
            chartLabel="Presión (bar)"
            unidad="bar"
            divisor={DIV.presion}
            initialData={series.presion ?? []}
            type="caudal"
            fetchEndpoint={apiUrl("presion")}
          />
          <GraphCard
            title="Panel solar sentina"
            chartLabel="Tensión (V)"
            unidad="V"
            divisor={DIV.solar}
            initialData={series.solar ?? []}
            type="caudal"
            fetchEndpoint={apiUrl("solar")}
          />
        </section>
      </main>

      <footer className="carmen-footer">
        <p className="text-body-secondary mb-0">&copy; {new Date().getFullYear()} JTE Analytics.</p>
        <img src={lgoJte} alt="JTE Analytics" width={40} height={24} />
      </footer>

      <ExportModal show={isOpenExport} onClose={() => setIsOpenExport(false)} />
    </div>
  );
}

export default Home;
