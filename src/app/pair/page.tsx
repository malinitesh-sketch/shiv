"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Smartphone } from "lucide-react";
import { Button, Card } from "@/components/ui";

function PairForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialCode = (searchParams.get("code") || "").toUpperCase();
  const [code, setCode] = useState(initialCode);
  const [deviceName, setDeviceName] = useState("Oppo F29");
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "done">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("loading");
    setError("");
    try {
      const res = await fetch("/api/auth/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "code", code, deviceName }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setStatus("error");
        setError(data.error || "Invalid or expired code");
      } else {
        setStatus("done");
        router.push("/");
      }
    } catch {
      setStatus("error");
      setError("Network error");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-md space-y-4 p-6">
        <div className="flex items-center gap-3">
          <Smartphone className="h-6 w-6 text-[var(--accent)]" />
          <h1 className="text-lg font-bold">Pair Device to SHIV</h1>
        </div>
        <form onSubmit={handlePair} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Device Name
            </label>
            <input
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              className="w-full rounded-xl border bg-transparent px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Pairing Code
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              required
              className="w-full rounded-xl border bg-transparent px-3 py-2 text-center font-mono text-lg tracking-widest uppercase"
            />
          </div>
          {error && <p className="text-xs text-rose-500">{error}</p>}
          <Button type="submit" disabled={status === "loading"} className="w-full">
            {status === "loading" ? "Pairing..." : "Confirm & Pair Device"}
          </Button>
        </form>
      </Card>
    </div>
  );
}

export default function PairPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading pairing...</div>}>
      <PairForm />
    </Suspense>
  );
}
