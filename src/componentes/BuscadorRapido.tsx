"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, FileText, Search, User } from "lucide-react";
import { crearClienteNavegador } from "@/lib/supabase/cliente";

/**
 * Buscador rápido del panel (Ctrl+K o ⌘K, o la lupa de arriba).
 * Escribes «marta dieta» o «pablo meso» y vas directo a esa carpeta;
 * «revisión», «tabla» o «plantillas» abren esa pantalla. Sin ratón:
 * flechas para elegir, Intro para ir, Esc para cerrar.
 */

interface Cliente {
  id: string;
  nombre: string;
}

interface Resultado {
  clave: string;
  titulo: string;
  detalle: string;
  href: string;
  tipo: "cliente" | "pantalla";
}

const sinTildes = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();

const PANTALLAS: { titulo: string; href: string; palabras: string }[] = [
  { titulo: "Hoy", href: "/hoy", palabras: "hoy inicio pendiente bandeja" },
  { titulo: "Revisión del sábado", href: "/revision", palabras: "revision revisiones sabado ronda borradores" },
  { titulo: "Cuestionarios de la semana", href: "/revision?vista=cuestionarios", palabras: "cuestionarios cuestionario formulario revision respuestas recordatorio enviados" },
  { titulo: "Clientes", href: "/clientes", palabras: "clientes carpetas lista" },
  { titulo: "Tabla de clientes", href: "/clientes/tabla", palabras: "tabla excel ingresos cobros pagos cuotas" },
  { titulo: "Plantillas", href: "/plantillas", palabras: "plantillas plantilla mesociclo dieta" },
  { titulo: "Ejercicios", href: "/ejercicios", palabras: "ejercicios biblioteca videos" },
  { titulo: "Alimentos", href: "/alimentos", palabras: "alimentos comida catalogo" },
  { titulo: "Estadísticas", href: "/estadisticas", palabras: "estadisticas negocio numeros ingresos" },
  { titulo: "Leads", href: "/leads", palabras: "leads interesados contactos" },
  { titulo: "Testimonios", href: "/testimonios", palabras: "testimonios opiniones resenas estrellas valoraciones" },
  { titulo: "Invitaciones", href: "/invitaciones", palabras: "invitaciones invitar alta acceso" },
  { titulo: "Guías", href: "/guias", palabras: "guias documentos pdf" },
  { titulo: "Ajustes", href: "/ajustes", palabras: "ajustes configuracion mensajes guardados" },
];

/* Lo que va detrás del nombre: a qué carpeta de su ficha */
const CARPETAS: { vista: string; titulo: string; palabras: string[] }[] = [
  { vista: "entreno", titulo: "Entreno", palabras: ["meso", "mesociclo", "entreno", "rutina", "micro", "semana"] },
  { vista: "dieta", titulo: "Dieta", palabras: ["dieta", "kcal", "comida", "macros"] },
  { vista: "progreso", titulo: "Peso y progreso", palabras: ["peso", "progreso", "fotos", "medidas"] },
  { vista: "chat", titulo: "Chat", palabras: ["chat", "mensaje", "escribir", "whatsapp"] },
  { vista: "historial", titulo: "Historial", palabras: ["historial", "linea", "pagos", "cobros"] },
];

export default function BuscadorRapido() {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [clientes, setClientes] = useState<Cliente[] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  /* Al abrir, siempre en blanco */
  function alternar(abrir?: boolean) {
    setAbierto((a) => {
      const nuevo = abrir ?? !a;
      if (nuevo && !a) {
        setQ("");
        setSel(0);
      }
      return nuevo;
    });
  }

  /* Ctrl+K / ⌘K en cualquier pantalla del panel */
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        alternar();
      } else if (e.key === "Escape") setAbierto(false);
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  /* Los clientes se cargan la primera vez que se abre */
  useEffect(() => {
    if (!abierto) return;
    const t = setTimeout(() => input.current?.focus(), 0);
    if (clientes) return () => clearTimeout(t);
    void crearClienteNavegador()
      .from("profiles")
      .select("id, nombre")
      .eq("rol", "cliente")
      .order("nombre")
      .then(({ data }) => setClientes((data ?? []) as Cliente[]));
    return () => clearTimeout(t);
  }, [abierto, clientes]);

  const resultados = useMemo<Resultado[]>(() => {
    const texto = sinTildes(q);
    const palabras = texto.split(/\s+/).filter(Boolean);
    if (palabras.length === 0) {
      return PANTALLAS.slice(0, 6).map((p) => ({ clave: p.href, titulo: p.titulo, detalle: "Pantalla", href: p.href, tipo: "pantalla" }));
    }
    const carpeta = CARPETAS.find((c) => palabras.some((p) => c.palabras.some((x) => x.startsWith(p) && p.length >= 3)));
    const delNombre = palabras.filter((p) => !carpeta || !carpeta.palabras.some((x) => x.startsWith(p) && p.length >= 3));

    const deClientes: Resultado[] = [];
    if (delNombre.length > 0) {
      for (const c of clientes ?? []) {
        const partes = sinTildes(c.nombre).split(/\s+/);
        if (!delNombre.every((p) => partes.some((x) => x.startsWith(p)))) continue;
        deClientes.push({
          clave: `c:${c.id}`,
          titulo: c.nombre,
          detalle: carpeta ? carpeta.titulo : "Su ficha",
          href: carpeta ? `/clientes/${c.id}?vista=${carpeta.vista}` : `/clientes/${c.id}`,
          tipo: "cliente",
        });
      }
    }
    const dePantallas: Resultado[] = PANTALLAS.filter((p) =>
      palabras.every((w) => sinTildes(`${p.titulo} ${p.palabras}`).split(/\s+/).some((x) => x.startsWith(w)))
    ).map((p) => ({ clave: p.href, titulo: p.titulo, detalle: "Pantalla", href: p.href, tipo: "pantalla" }));
    return [...deClientes.slice(0, 8), ...dePantallas].slice(0, 10);
  }, [q, clientes]);

  function ir(r: Resultado | undefined) {
    if (!r) return;
    setAbierto(false);
    router.push(r.href);
  }

  return (
    <>
      <button
        className="ghost !px-2 flex items-center gap-1.5 text-atenuado"
        onClick={() => alternar(true)}
        aria-label="Buscar (Ctrl+K)"
        title="Buscar (Ctrl+K)"
      >
        <Search size={17} />
        <span className="hidden md:inline text-[11px] border border-borde-2 rounded-[6px] px-1.5 py-0.5">Ctrl K</span>
      </button>

      {abierto && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px] flex items-start justify-center pt-[12vh] px-4" onClick={() => setAbierto(false)}>
          <div
            className="w-full max-w-[520px] bg-[#0E1215] border border-borde rounded-[16px] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Buscador rápido"
          >
            <div className="flex items-center gap-2 px-4 border-b border-borde">
              <Search size={17} className="text-atenuado shrink-0" />
              <input
                ref={input}
                className="flex-1 bg-transparent outline-0 py-3.5 text-[15px]"
                placeholder="marta dieta, pablo meso, revisión…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSel(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSel((s) => Math.min(s + 1, resultados.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSel((s) => Math.max(s - 1, 0));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    ir(resultados[sel]);
                  }
                }}
              />
            </div>
            <div className="max-h-[50vh] overflow-y-auto py-1.5">
              {resultados.length === 0 ? (
                <div className="px-4 py-4 text-atenuado text-[13.5px]">{clientes === null ? "Cargando…" : "Nada con ese nombre."}</div>
              ) : (
                resultados.map((r, i) => (
                  <button
                    key={r.clave}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left cursor-pointer ${i === sel ? "bg-acento/10" : ""}`}
                    onMouseEnter={() => setSel(i)}
                    onClick={() => ir(r)}
                  >
                    {r.tipo === "cliente" ? <User size={16} className="text-acento shrink-0" /> : <FileText size={16} className="text-atenuado shrink-0" />}
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-semibold leading-tight break-words">{r.titulo}</span>
                      <span className="block text-atenuado text-[12px]">{r.detalle}</span>
                    </span>
                    {i === sel && <CornerDownLeft size={14} className="text-atenuado shrink-0" />}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
