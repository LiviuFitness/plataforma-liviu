"use client";

import { AlertCircle } from "lucide-react";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { crearClienteNavegador } from "@/lib/supabase/cliente";
import { Logo } from "@/componentes/ui";

export default function PaginaRestablecer({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string }>;
}) {
  const { token_hash } = use(searchParams);
  const router = useRouter();
  /* Enlace nuevo (?token_hash=…): el token no se gasta al abrir la
   * página (vista previa de WhatsApp, escáner del correo, doble toque),
   * solo al pulsar «Crear mi contraseña». */
  const [abierto, setAbierto] = useState(!token_hash);
  const [abriendo, setAbriendo] = useState(false);
  const [cuenta, setCuenta] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [repetida, setRepetida] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  /* El correo de acceso que manda el entrenador desde su panel trae la
   * sesión en el propio enlace (#access_token=…), porque no lo pidió este
   * navegador: se abre aquí antes de pedir la contraseña. El de "He
   * olvidado mi contraseña" llega con ?code= y lo resuelve solo el
   * cliente de Supabase. */
  useEffect(() => {
    const datos = new URLSearchParams(window.location.hash.slice(1));
    const access_token = datos.get("access_token");
    const refresh_token = datos.get("refresh_token");
    if (!access_token || !refresh_token) return;
    crearClienteNavegador()
      .auth.setSession({ access_token, refresh_token })
      .then(({ error: e }) => {
        if (e) setError("El enlace ha caducado. Pídele a tu entrenador que te lo reenvíe.");
        window.history.replaceState(null, "", window.location.pathname);
      });
  }, []);

  async function abrir() {
    if (!token_hash) return;
    setError("");
    setAbriendo(true);
    const supabase = crearClienteNavegador();
    const { error: e } = await supabase.auth.verifyOtp({ type: "recovery", token_hash });
    /* Si ya lo pulsó antes en este móvil (y se equivocó o cerró sin
     * guardar), el enlace está gastado pero su sesión sigue abierta:
     * que pueda poner la contraseña igualmente. */
    let sigueDentro = false;
    if (e) {
      const sesion = (await supabase.auth.getSession()).data.session;
      if (sesion) {
        /* Nunca con la sesión del entrenador abierta en el mismo móvil */
        const { data: yo } = await supabase.from("profiles").select("rol").eq("id", sesion.user.id).maybeSingle();
        sigueDentro = yo?.rol === "cliente";
      }
    }
    setAbriendo(false);
    if (e && !sigueDentro) {
      setError("Este enlace ya se usó o ha caducado. Pídele a tu entrenador uno nuevo.");
      return;
    }
    window.history.replaceState(null, "", window.location.pathname);
    setCuenta((await supabase.auth.getUser()).data.user?.email ?? "");
    setAbierto(true);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (contrasena.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (contrasena !== repetida) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setCargando(true);
    const supabase = crearClienteNavegador();
    const { error } = await supabase.auth.updateUser({ password: contrasena });
    setCargando(false);
    if (error) {
      setError(
        "No se pudo guardar. El enlace puede haber caducado: pide uno nuevo desde «He olvidado mi contraseña»."
      );
      return;
    }
    /* Primera vez dentro: se lo avisa a Liviu (solo una vez por cliente) */
    void fetch("/api/avisos/dentro", { method: "POST", keepalive: true }).catch(() => {});
    router.push("/hoy");
    router.refresh();
  }

  return (
    <div className="max-w-[480px] w-full mx-auto px-[18px] flex flex-col justify-center min-h-screen">
      <div className="text-center mb-8">
        <Logo tamano={80} />
      </div>

      {!abierto ? (
        <div className="tarjeta text-center">
          <div className="titulo-tarjeta">BIENVENIDO A LIVFIT</div>
          <p className="text-texto-2 text-[14.5px] mb-4">
            Ya tienes tu rutina, tu dieta y tu historial dentro. Crea tu contraseña para entrar.
          </p>
          {error && (
            <div className="text-peligro text-[13.5px] mb-3 flex items-start gap-1.5 text-left"><AlertCircle size={14} className="shrink-0 mt-[3px]" /><span className="min-w-0">{error}</span></div>
          )}
          <button className="cta" type="button" onClick={abrir} disabled={abriendo}>
            {abriendo ? "Abriendo…" : "Crear mi contraseña"}
          </button>
        </div>
      ) : (
      <form onSubmit={guardar} className="tarjeta">
        <div className="titulo-tarjeta">NUEVA CONTRASEÑA</div>
        {cuenta && (
          <div className="text-texto-2 text-[13.5px] mb-3 break-words">
            Para tu usuario <b className="text-texto">{cuenta}</b>
          </div>
        )}
        <input
          className="input"
          type="password"
          placeholder="Contraseña nueva (mínimo 8 caracteres)"
          autoComplete="new-password"
          required
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
        />
        <input
          className="input"
          type="password"
          placeholder="Repite la contraseña"
          autoComplete="new-password"
          required
          value={repetida}
          onChange={(e) => setRepetida(e.target.value)}
        />
        {error && (
          <div className="text-peligro text-[13.5px] mb-3 flex items-start gap-1.5"><AlertCircle size={14} className="shrink-0 mt-[3px]" /><span className="min-w-0">{error}</span></div>
        )}
        <button className="cta" type="submit" disabled={cargando}>
          {cargando ? "Guardando…" : "Guardar y entrar"}
        </button>
      </form>
      )}
    </div>
  );
}
