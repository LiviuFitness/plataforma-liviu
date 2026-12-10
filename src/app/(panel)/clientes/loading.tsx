import { EsqueletoCabecera, EsqueletoTarjeta } from "@/componentes/Esqueleto";

/* Lista de clientes: buscador y filas */
export default function CargandoClientes() {
  return (
    <>
      <EsqueletoCabecera />
      <EsqueletoTarjeta alto={46} className="!mb-3" />
      <EsqueletoTarjeta alto={420} />
    </>
  );
}
