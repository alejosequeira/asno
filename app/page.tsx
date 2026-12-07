"use client";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import Login from "@/components/Login";
import AppShell from "@/components/AppShell";

export default function Page() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [configError, setConfigError] = useState<string | null>(null);

  useEffect(() => {
    let sb;
    try {
      sb = supabase();
    } catch (e) {
      setConfigError((e as Error).message);
      return;
    }
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (configError) {
    return <div className="p-8 max-w-lg mx-auto text-sm">{configError}</div>;
  }
  if (session === undefined) {
    return <div className="p-8 text-center muted text-sm">Cargando…</div>;
  }
  if (!session) return <Login />;
  return <AppShell userEmail={session.user.email ?? ""} />;
}
