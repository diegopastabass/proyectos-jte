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
import "../hornillas.css";
import {
  DIAS_GRAFICO,
  LINEAS,
  ORDEN_LINEAS,
  SIN_DATOS_MIN,
  apiUrl,
  estadoComunicacion,
  formatDuracion,
  formatNumero,
  minutosDesde,
  todayInChile,
  valorDeHoy,
  type DailyMetric,
  type Datos,
  type EstadoComunicacion,
  type EstanqueId,
  type LineaId,
  type Tendencia,
  PSI_POR_BAR,
  psiABar,
} from "../hornillas";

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

const ESTANQUES: { id: EstanqueId; sensor: string; endpoint: string }[] = [
  { id: "est_1", sensor: "nivel_1", endpoint: "nivel" },
  { id: "est_2", sensor: "nivel_2", endpoint: "nivel2" },
];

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
    <div className={`card hornillas-card kpi${alarma ? " kpi--alarma" : ""}`}>
      <span className="hornillas-label">{label}</span>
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

const textoTendencia = (t: Datos["estanques"][EstanqueId]["tiempo_vaciado"]) => {
  const base = TEXTO_TENDENCIA[t.tendencia];
  if (t.pendiente_m_h === null) return base;
  const cm = Math.round(t.pendiente_m_h * 100);
  return `${base} (${cm > 0 ? "+" : ""}${cm} cm/h)`;
};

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
      const hoy = todayInChile();
      const dia = { start: hoy, end: hoy };

      const pedidos: Record<string, Promise<DailyMetric[]>> = {
        nivel_1: fetchApi("nivel", dia),
        nivel_2: fetchApi("nivel2", dia),
        ...Object.fromEntries(
          ORDEN_LINEAS.flatMap((id) => {
            const l = LINEAS[id];
            return [
              [`caudal_${id}`, fetchApi<DailyMetric[]>(l.caudal, dia)],
              [`consumo_${id}`, fetchWithCache(l.totalizador, hoy)],
              ...(l.presion ? [[`presion_${id}`, fetchApi<DailyMetric[]>(l.presion, dia)]] : []),
            ];
          }),
        ),
        horometro_pozo: fetchWithCache(LINEAS.pozo.horometro, hoy),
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
  if (!data) return <ErrorPage />;

  const { snapshot, equipos, estanques } = data;
  const hoy = todayInChile();
  const valor = (clave?: string) => (clave ? (snapshot[clave]?.value ?? null) : null);

  const ultimaLectura = equipos.reduce<string>(
    (ultima, e) => (e.time && e.time > ultima ? e.time : ultima),
    "",
  );

  const tanques = ESTANQUES.map((e) => {
    const info = estanques[e.id];
    const nivel = valor(e.sensor) ?? 0;
    return {
      ...e,
      ...info,
      nivel,
      pct: (nivel / info.nivel_maximo) * 100,
      bajo: snapshot[e.sensor] !== undefined && nivel < info.nivel_alerta,
    };
  });

  const comunicacion = equipos.map((e) => ({
    ...e,
    estado: estadoComunicacion(e.time, ahora),
    minutos: minutosDesde(e.time, ahora),
  }));
  const sinDatos = comunicacion.filter((e) => e.estado === "sin_datos");

  const consumo: Partial<Record<LineaId, DailyMetric[]>> = Object.fromEntries(
    ORDEN_LINEAS.map((id) => [id, series[`consumo_${id}`]]),
  );
  const consumoHoy = (id: LineaId) => valorDeHoy(consumo[id], hoy);
  const caudalPozo = valor("caudal_pozo") ?? 0;

  return (
    <div className="hornillas-page">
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

      <main className="hornillas-main">
        {(tanques.some((t) => t.bajo) || sinDatos.length > 0) && (
          <section className="hornillas-alertas" role="alert">
            {tanques
              .filter((t) => t.bajo)
              .map((t) => (
                <div className="hornillas-alerta" key={t.id}>
                  <i className="bi bi-exclamation-triangle-fill" aria-hidden="true" />
                  <span>
                    <strong>Nivel crítico en {t.nombre}:</strong> {t.nivel.toFixed(2)} m, bajo el
                    umbral de {t.nivel_alerta.toFixed(1)} m.
                  </span>
                </div>
              ))}
            {sinDatos.map((e) => (
              <div className="hornillas-alerta" key={e.id}>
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

        <section className="hornillas-kpis" aria-label="Indicadores principales">
          {tanques.map((t) => (
            <Kpi
              key={t.id}
              label={t.nombre}
              value={t.nivel.toFixed(2)}
              unit={t.volumen_m3 === null ? "m" : `m / ${formatNumero(t.volumen_m3)} m³`}
              progreso={t.pct}
              detalle={`${Math.round(t.pct)} % · ${
                t.tiempo_vaciado.tendencia === "vaciado"
                  ? `vacío en ${t.tiempo_vaciado.formatted.replace(/ \d+ s$/, "")}`
                  : textoTendencia(t.tiempo_vaciado)
              }`}
              alarma={t.bajo}
            />
          ))}
          <Kpi
            label="Caudal pozo"
            value={caudalPozo.toFixed(1)}
            unit="l/s"
            detalle={caudalPozo > 0 ? "Bomba en marcha" : "Bomba detenida"}
          />
          <Kpi
            label="Producción pozo hoy"
            value={consumoHoy("pozo") === null ? "--" : formatNumero(consumoHoy("pozo")!)}
            unit="m³"
            detalle={`Freático ${valor("freatico")?.toFixed(2) ?? "--"} m`}
          />
          {(["est1", "est2"] as const).map((id) => {
            const l = LINEAS[id];
            const hoyM3 = consumoHoy(id);
            return (
              <Kpi
                key={id}
                label={`Salida ${l.nombre}`}
                value={(valor(l.snap.caudal) ?? 0).toFixed(1)}
                unit="l/s"
                detalle={`${psiABar(valor(l.snap.presion) ?? 0).toFixed(2)} bar · hoy ${
                  hoyM3 === null ? "--" : formatNumero(hoyM3)
                } m³`}
              />
            );
          })}
        </section>

        <section className="hornillas-proceso">
          <div className="card hornillas-card hornillas-scada d-none d-lg-block">
            <ScadaDiagram
              data={data}
              consumo={consumo}
              horometro={{ pozo: series.horometro_pozo }}
            />
          </div>

          <aside className="card hornillas-card comunicacion" aria-label="Comunicación y vaciado">
            <h2 className="hornillas-card__title">Comunicación</h2>
            <ul className="comunicacion__lista">
              {comunicacion.map((e) => (
                <li key={e.id}>
                  <span className={`comunicacion__punto comunicacion__punto--${e.estado}`} aria-hidden="true" />
                  <div className="comunicacion__equipo">
                    <strong>{e.nombre}</strong>
                    <code>{e.equipo}</code>
                  </div>
                  <div className="comunicacion__estado">
                    <span>{TEXTO_COMUNICACION[e.estado]}</span>
                    <small>{e.minutos === null ? "—" : `hace ${formatDuracion(Math.max(0, e.minutos))}`}</small>
                  </div>
                </li>
              ))}
            </ul>

            <h2 className="hornillas-card__title mt-3">Tiempo de vaciado</h2>
            <ul className="comunicacion__lista">
              {tanques.map((t) => (
                <li key={t.id}>
                  <div className="comunicacion__equipo">
                    <strong>{t.nombre}</strong>
                    <small className="text-body-secondary">{textoTendencia(t.tiempo_vaciado)}</small>
                  </div>
                  <div className="comunicacion__estado">
                    <span>
                      {t.tiempo_vaciado.tendencia === "vaciado"
                        ? t.tiempo_vaciado.formatted.replace(/ \d+ s$/, "")
                        : "—"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="comunicacion__nota">
              La tendencia se estima con los niveles de los últimos{" "}
              {tanques[0].tiempo_vaciado.ventana_min} min (pendiente robusta, una lectura
              atípica no la cambia). Se avisa por WhatsApp si el equipo pasa más de{" "}
              {SIN_DATOS_MIN} min sin datos.
            </p>
          </aside>
        </section>

        <h2 className="hornillas-seccion">Estanques</h2>
        <section className="hornillas-grid-2">
          {tanques.map((t) => (
            <GraphCard
              key={t.id}
              title={`Nivel ${t.nombre}`}
              subtitulo={textoTendencia(t.tiempo_vaciado)}
              chartLabel="Nivel (m)"
              unidad="m"
              initialData={series[t.sensor] ?? []}
              type="nivel"
              fetchEndpoint={apiUrl(t.endpoint)}
              nivelMax={Math.max(t.nivel_maximo, Math.ceil(t.nivel))}
              nivelAlarma={t.nivel_alerta}
            />
          ))}
        </section>

        <h2 className="hornillas-seccion">Caudales y presiones</h2>
        <section className="hornillas-grid-3">
          {ORDEN_LINEAS.map((id) => (
            <GraphCard
              key={id}
              title={id === "pozo" ? "Caudal pozo" : `Caudal salida ${LINEAS[id].nombre}`}
              chartLabel="Caudal (l/s)"
              unidad="l/s"
              initialData={series[`caudal_${id}`] ?? []}
              type="caudal"
              fetchEndpoint={apiUrl(LINEAS[id].caudal)}
            />
          ))}
          <GraphCard
            title="Horómetro diario pozo"
            subtitulo={`Últimos ${DIAS_GRAFICO} días`}
            chartLabel="Horas de operación"
            initialData={series.horometro_pozo ?? []}
            type="horometro"
          />
          {(["est1", "est2"] as const).map((id) => (
            <GraphCard
              key={id}
              title={`Presión salida ${LINEAS[id].nombre}`}
              chartLabel="Presión (bar)"
              unidad="bar"
              divisor={PSI_POR_BAR}
              initialData={series[`presion_${id}`] ?? []}
              type="caudal"
              fetchEndpoint={apiUrl(LINEAS[id].presion!)}
            />
          ))}
        </section>

        <h2 className="hornillas-seccion">Consumo diario</h2>
        <section className="hornillas-grid-3">
          {ORDEN_LINEAS.map((id) => (
            <GraphCard
              key={id}
              title={id === "pozo" ? "Producción pozo" : `Salida ${LINEAS[id].nombre}`}
              subtitulo={`Últimos ${DIAS_GRAFICO} días · según totalizador`}
              chartLabel="Consumo (m³)"
              unidad="m³"
              initialData={consumo[id] ?? []}
              type="totalizador"
            />
          ))}
        </section>
      </main>

      <footer className="hornillas-footer">
        <p className="text-body-secondary mb-0">&copy; {new Date().getFullYear()} JTE Analytics.</p>
        <img src={lgoJte} alt="JTE Analytics" width={40} height={24} />
      </footer>

      <ExportModal show={isOpenExport} onClose={() => setIsOpenExport(false)} />
    </div>
  );
}

export default Home;
