import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { validateUrl } from "@/lib/onboarding/validate-url";
import { listMembershipOrgIdsFromServerClient, resolveRuntimeTenant } from "@/lib/auth/runtime-org";

export async function createBrand(client: SupabaseClient<Database>, userId: string, input: { name: string; website: string; expectedOrgId: string }) {
  const name = input.name.trim();
  const website = input.website.trim();
  if (!name || name.length > 120) return { ok: false as const, message: "Enter a brand name of 1–120 characters." };
  if (website.length > 2048) return { ok: false as const, message: "Website must be at most 2048 characters." };
  const urlError = validateUrl(website);
  if (urlError) return { ok: false as const, message: urlError };
  const tenant = await resolveRuntimeTenant({ listOrgIds: () => listMembershipOrgIdsFromServerClient(client, userId) });
  if (tenant.status !== "ok") return { ok: false as const, message: "Organization access required." };
  if (tenant.orgId !== input.expectedOrgId) return { ok: false as const, message: "Your organization changed. Reopen Create Brand and try again." };
  const permission = await client.rpc("is_org_editor_or_above", { p_org_id: tenant.orgId });
  if (permission.error || permission.data !== true) return { ok: false as const, message: "Brand creation requires editor or owner access." };
  const row = { name, brand_url: website || null, org_id: tenant.orgId, user_id: userId };
  const { data, error } = await client.from("brands").insert(row).select("id").single();
  if (error || !data) return { ok: false as const, message: "Could not confirm brand creation. Check Brands before submitting again." };
  return { ok: true as const, id: data.id };
}
