"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Admin page failed to load:", error);
  }, [error]);

  return (
    <div
      role="alert"
      className="mx-auto my-16 max-w-md rounded-2xl bg-white p-8 text-center"
      style={{ boxShadow: "var(--a-shadow)" }}
    >
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full" style={{ background: "var(--a-bad-bg)", color: "var(--a-bad)" }}>
        <AlertTriangle size={20} />
      </div>
      <h2 className="mb-2 text-lg font-semibold" style={{ color: "var(--a-ink)" }}>
        This page didn&apos;t load
      </h2>
      <p className="mx-auto mb-6 max-w-sm text-sm leading-relaxed" style={{ color: "var(--a-ink-3)" }}>
        We couldn&apos;t reach the database just now. It&apos;s usually a brief hiccup, so try again.
        {error?.digest ? ` (Ref: ${error.digest})` : ""}
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-semibold text-white transition-colors"
        style={{ background: "var(--a-accent)" }}
      >
        <RotateCcw size={14} />
        Try again
      </button>
    </div>
  );
}
