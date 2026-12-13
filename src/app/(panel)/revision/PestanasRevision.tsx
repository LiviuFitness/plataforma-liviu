import Link from "next/link";

/** Las dos vistas de Revisiones: los bloques del sábado y el resumen por cliente. */
export default function PestanasRevision({ activa }: { activa: "bloques" | "clientes" }) {
  const pestanas: [typeof activa, string, string][] = [
    ["bloques", "Tareas del sábado", "/revision"],
    ["clientes", "Por cliente", "/revision?vista=clientes"],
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
