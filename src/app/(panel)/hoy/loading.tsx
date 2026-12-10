import { EsqueletoCabecera, EsqueletoLinea, EsqueletoTarjeta } from "@/componentes/Esqueleto";

/* Misma silueta que «Hoy»: título, Pendiente/Resumen, la barra de hechas
 * y las tarjetas de la bandeja. */
export default function CargandoHoy() {
  return (
    <>
      <EsqueletoCabecera />
      <EsqueletoTarjeta alto={46} className="!mb-4" />
      <div className="mb-3">
        <EsqueletoLinea ancho="100%" alto={8} />
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <EsqueletoTarjeta key={i} alto={66} className="!mb-2" />
      ))}
    </>
  );
}
