"use client";

import Link from "next/link";
import { useState } from "react";
import type { Tier } from "@/lib/billing/plans";

export function BillingButton({ tier, portal = false, children, className = "btn btn-solid" }: {
  tier?: Exclude<Tier, "free">; portal?: boolean; children: React.ReactNode; className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api/billing/${portal ? "portal" : "checkout"}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tier }),
      });
      const data = await res.json();
      if (data.login) {
        window.location.assign(`/login?next=${encodeURIComponent(`/billing${tier ? `?plan=${tier}` : ""}`)}`);
        return;
      }
      if (!res.ok || !data.url) throw new Error(data.error ?? "Please try again later.");
      window.location.assign(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again later."); setBusy(false);
    }
  }
  return <div><button className={className} onClick={start} disabled={busy}>{busy ? "Opening billing…" : children}</button>{error && <p role="alert" className="auth-error">{error}</p>}</div>;
}

export function Upgrade({ feature, pro = false }: { feature: string; pro?: boolean }) {
  return <div className="glass" style={{ padding: "1.5rem", marginBlock: "1rem" }}>
    <p>{feature} is included with {pro ? "Pro" : "Plus and Pro"}.</p>
    <Link className="btn btn-solid" href={`/billing?plan=${pro ? "pro" : "plus"}`}>View plans</Link>
  </div>;
}
