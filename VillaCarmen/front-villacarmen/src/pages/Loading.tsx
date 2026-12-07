import lgoJte from "../assets/logoJte.png";
import logoCarmen from "../assets/logoCarmen.png";
import "../villacarmen.css";

const Loading = () => (
  <div className="d-flex flex-column justify-content-center align-items-center gap-3 vh-100">
    <img src={logoCarmen} alt="" height={160} className="vc-logo" />
    <div className="spinner-border text-primary" role="status">
      <span className="visually-hidden">Cargando...</span>
    </div>
    <p className="fs-5 fw-semibold mb-0">Cargando...</p>
    <img src={lgoJte} alt="JTE Analytics" width={45} height={30} />
  </div>
);

export default Loading;
