import { EsqueletoCabecera, EsqueletoTarjeta } from "@/componentes/Esqueleto";

/* Cualquier pantalla del panel mientras llegan sus datos: al tocar un
 * botón cambia al momento en vez de quedarse congelada en la anterior. */
export default function CargandoPanel() {
  return (
    <>
      <EsqueletoCabecera />
      <EsqueletoTarjeta alto={120} />
      <EsqueletoTarjeta alto={84} />
      <EsqueletoTarjeta alto={84} />
      <EsqueletoTarjeta alto={84} />
    </>
  );
}
