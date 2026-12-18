"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

function friendlyError(message: string, status?: number): string {
  if (status === 429 || /rate limit|too many/i.test(message)) {
    return "Se pidieron demasiados links por email en poco tiempo. Esperá un rato o entrá con Google.";
  }
  if (/signups? not allowed|not allowed for this instance/i.test(message)) {
    return "Esa cuenta no está habilitada en esta app.";
  }
  return message;
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Errores que vuelven en la URL después de un login con Google.
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1) || window.location.search);
    const desc = params.get("error_description");
    if (desc) setError(friendlyError(desc.replace(/\+/g, " ")));
  }, []);

  async function google() {
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setBusy(false);
      setError(friendlyError(error.message, error.status));
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: false },
    });
    setBusy(false);
    if (error) setError(friendlyError(error.message, error.status));
    else setSent(true);
  }

  return (
    <div className="min-h-dvh grid place-items-center p-6">
      <div className="panel border line rounded-2xl p-8 w-full max-w-sm">
        <h1 className="text-2xl font-semibold">Pendientes</h1>
        <p className="muted text-sm mt-1 mb-6">Sacarte todo de la cabeza.</p>

        <button className="btn w-full flex items-center justify-center gap-2" onClick={google} disabled={busy}>
          <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
          </svg>
          Continuar con Google
        </button>

        <div className="flex items-center gap-3 my-5 text-xs muted">
          <span className="flex-1 border-t line" /> o <span className="flex-1 border-t line" />
        </div>

        {sent ? (
          <p className="text-sm">
            Te mandé un link a <strong>{email}</strong>. Abrilo desde este mismo dispositivo para entrar.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <input
              className="field"
              type="email"
              required
              placeholder="tu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? "Un momento…" : "Entrar con link por email"}
            </button>
          </form>
        )}
        {error && <p className="text-sm mt-3" style={{ color: "var(--high)" }}>{error}</p>}
      </div>
    </div>
  );
}
