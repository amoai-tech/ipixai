"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { createBrandAction } from "./actions";

export function BrandForm({ createAction }: { createAction: (previous: { message: string }, form: FormData) => ReturnType<typeof createBrandAction> }) {
  const [state, action, pending] = useActionState(createAction, { message: "" });
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  return <form action={action} className="grid max-w-lg gap-4">
    <label className="grid gap-2">Brand name<input className="rounded border p-2" name="name" value={name} onChange={event => setName(event.target.value)} required maxLength={120} aria-describedby={state.message ? "brand-error" : undefined} /></label>
    <label className="grid gap-2">Website (optional)<input className="rounded border p-2" name="website" value={website} onChange={event => setWebsite(event.target.value)} type="url" maxLength={2048} aria-describedby={state.message ? "brand-error" : undefined} placeholder="https://example.com" /></label>
    {state.message && <p id="brand-error" role="alert">{state.message}</p>}
    <div className="flex items-center gap-4"><Link href="/app/brands">Cancel</Link><Button disabled={pending} type="submit">{pending ? "Creating…" : "Create Brand"}</Button></div>
  </form>;
}
