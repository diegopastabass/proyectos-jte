import Nav from './sections/Nav';
import Hero from './sections/Hero';
import World from './world/World';
import { Cifras, Funciones, Pasos, Preguntas, Problemas, Tagline } from './sections/Bloques';
import { Contacto, CtaMovil, Footer } from './sections/Contacto';

export default function Landing() {
  return (
    <>
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      <Nav />
      <main id="contenido">
        <Hero />
        <World />
        <Problemas />
        <Tagline />
        <Pasos />
        <Funciones />
        <Cifras />
        <Preguntas />
        <Contacto />
      </main>
      <Footer />
      <CtaMovil />
    </>
  );
}
