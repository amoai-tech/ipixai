"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { createBrandAction } from "./actions";

export function BrandForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(createBrandAction, { message: "" });
  return <form action={action} className="grid max-w-lg gap-4">
    <input type="hidden" name="requestId" value={requestId} />
    <label className="grid gap-2">Brand name<input className="rounded border p-2" name="name" required maxLength={200} /></label>
    <label className="grid gap-2">Website (optional)<input className="rounded border p-2" name="website" type="url" maxLength={2048} placeholder="https://example.com" /></label>
    {state.message && <p role="alert">{state.message}</p>}
    <div className="flex items-center gap-4"><Link href="/app/brands">Cancel</Link><Button disabled={pending} type="submit">{pending ? "Creating…" : "Create Brand"}</Button></div>
  </form>;
}
