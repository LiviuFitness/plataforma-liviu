import Link from "next/link";

/** Las vistas de Revisiones: los bloques del sábado, el resumen por cliente y los cuestionarios. */
export default function PestanasRevision({ activa }: { activa: "bloques" | "clientes" | "cuestionarios" }) {
  const pestanas: [typeof activa, string, string][] = [
    ["bloques", "Tareas del sábado", "/revision"],
    ["clientes", "Por cliente", "/revision?vista=clientes"],
    ["cuestionarios", "Cuestionarios", "/revision?vista=cuestionarios"],
  ];
  return (
    <nav className="tabs-texto mb-4">
      {pestanas.map(([k, t, href]) => (
        <Link key={k} href={href} className={k === activa ? "tab-texto tab-texto-activa" : "tab-texto"}>
          {t}
        </Link>
      ))}
    </nav>
  );
}
