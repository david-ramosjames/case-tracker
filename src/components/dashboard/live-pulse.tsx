"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

// Only subscribe to a counter. Suggestions and case access are evaluated server-side.
export function LivePulse({ paused = false, onChange }: { paused?: boolean; onChange?: () => void }) {
  const callback = useRef(onChange);
  useEffect(() => { callback.current = onChange; }, [onChange]);
  const router = useRouter();
  useEffect(() => {
    if (paused) return;
    const client = createSupabaseBrowserClient();
    let active = true;
    let version: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function notice(next: number) {
      if (!active || !Number.isFinite(next) || (version != null && next <= version)) return;
      const initial = version == null;
      version = next;
      if (initial || document.hidden) return;
      clearTimeout(timer);
      timer = setTimeout(() => callback.current ? callback.current() : router.refresh(), 800);
    }
    async function check() {
      if (document.hidden) return;
      const { data } = await client.from("case_pulse_version").select("version").single();
      if (data) notice(Number(data.version));
    }
    const channel = client.channel("case-suggestions")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "case_pulse_version" },
        ({ new: row }) => { if (!document.hidden) notice(Number(row.version)); })
      .subscribe(status => { if (status === "SUBSCRIBED") void check(); });
    void check();
    const interval = window.setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      window.clearInterval(interval);
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      void client.removeChannel(channel);
    };
  }, [router, paused]);
  return null;
}
