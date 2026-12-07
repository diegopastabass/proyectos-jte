import { useState } from "react";
import lgoJte from "../assets/logoJte.png";
import logoCarmen from "../assets/logoCarmen.png";
import { RETRASO_MIN, SIN_DATOS_MIN, SITIO } from "../villacarmen";
import { fechaHoraChile } from "../lib/fechas";

interface NavbarProps {
  /** ISO del último dato recibido. */
  text?: string;
  /** Hora de la última actualización (ms); la página la renueva en cada ciclo. */
  ahora: number;
  children?: React.ReactNode;
}

function Navbar({ text, ahora, children }: NavbarProps) {
  const [isFullScreen, setIsFullScreen] = useState(false);

  let formattedDate = "Desconocida";
  let freshnessClass = "";
  if (text) {
    const minutos = Math.floor((ahora - new Date(text).getTime()) / 60000);
    // Siempre en hora de Chile, aunque el navegador esté en otra zona
    formattedDate = fechaHoraChile(text);
    freshnessClass =
      minutos <= RETRASO_MIN
        ? "bg-success text-white"
        : minutos <= SIN_DATOS_MIN
          ? "bg-warning text-dark"
          : "bg-danger text-white";
  }

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => setIsFullScreen(true))
        .catch((err) => console.error(`No se pudo activar pantalla completa: ${err.message}`));
    } else {
      document
        .exitFullscreen()
        .then(() => setIsFullScreen(false))
        .catch((err) => console.error(`No se pudo salir de pantalla completa: ${err.message}`));
    }
  };

  return (
    <nav
      className="navbar navbar-expand-lg navbar-light bg-light rounded shadow-sm mt-2 mx-auto px-3"
      style={{ width: "98%", maxWidth: "100%" }}
    >
      <div className="container-fluid d-flex flex-wrap align-items-center justify-content-between gap-2">
        <a className="navbar-brand d-flex align-items-center gap-2 mb-0" href="/villacarmen/">
          <img src={lgoJte} alt="JTE Analytics" width={50} height={34} />
          <img src={logoCarmen} alt="" height={64} className="vc-logo" />
          <span className="h5 mb-0 text-wrap">{SITIO}</span>
        </a>
        <div className="d-flex flex-column align-items-center flex-grow-1 order-2 order-lg-0">
          <span className={`badge rounded-pill ${freshnessClass}`} title="Último dato recibido (hora Chile)">
            {formattedDate}
          </span>
        </div>
      </div>
      <div className="ms-auto d-flex gap-2 m-2">
        {children}
        <button
          className="btn btn-outline-secondary d-none d-md-inline-block"
          onClick={toggleFullScreen}
          title={isFullScreen ? "Salir de pantalla completa" : "Pantalla completa"}
          aria-label={isFullScreen ? "Salir de pantalla completa" : "Pantalla completa"}
        >
          <i className={`bi ${isFullScreen ? "bi-fullscreen-exit" : "bi-fullscreen"}`}></i>
        </button>
      </div>
    </nav>
  );
}

export default Navbar;
