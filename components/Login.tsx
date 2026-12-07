"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <div className="min-h-dvh grid place-items-center p-6">
      <div className="panel border line rounded-2xl p-8 w-full max-w-sm">
        <h1 className="text-2xl font-semibold">Pendientes</h1>
        <p className="muted text-sm mt-1 mb-6">Sacarte todo de la cabeza.</p>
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
              autoFocus
            />
            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? "Enviando…" : "Entrar con link por email"}
            </button>
            {error && <p className="text-sm" style={{ color: "var(--high)" }}>{error}</p>}
          </form>
        )}
      </div>
    </div>
  );
}
