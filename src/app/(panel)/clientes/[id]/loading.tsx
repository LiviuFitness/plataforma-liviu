import { EsqueletoLinea, EsqueletoTarjeta } from "@/componentes/Esqueleto";

/* Ficha: foto y nombre, Mensaje/Chat y las tarjetas del resumen */
export default function CargandoFicha() {
  return (
    <>
      <div className="mb-2">
        <EsqueletoLinea ancho="22%" alto={14} />
      </div>
      <div className="flex items-center gap-3 mb-4">
        <div className="w-[52px] h-[52px] rounded-full bg-borde-2 animate-pulse shrink-0" />
        <div className="flex-1 flex flex-col gap-2">
          <EsqueletoLinea ancho="65%" alto={24} />
          <EsqueletoLinea ancho="45%" alto={13} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 mb-3">
        <EsqueletoTarjeta alto={46} className="!mb-0" />
        <EsqueletoTarjeta alto={46} className="!mb-0" />
      </div>
      <EsqueletoTarjeta alto={150} />
      <EsqueletoTarjeta alto={230} />
    </>
  );
}
