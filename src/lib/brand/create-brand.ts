import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { validateUrl } from "@/lib/onboarding/validate-url";
import { isDatabaseUuid } from "@/lib/database-uuid";
import { listMembershipOrgIdsFromServerClient, resolveRuntimeTenant } from "@/lib/auth/runtime-org";

export async function createBrand(client: SupabaseClient<Database>, userId: string, input: { id: string; name: string; website: string; expectedOrgId: string }) {
  const name = input.name.trim();
  const website = input.website.trim();
  if (!name || name.length > 200) return { ok: false as const, message: "Enter a brand name of 1–200 characters." };
  if (website.length > 2048) return { ok: false as const, message: "Website must be at most 2048 characters." };
  const urlError = validateUrl(website);
  if (urlError) return { ok: false as const, message: urlError };
  if (!isDatabaseUuid(input.id)) return { ok: false as const, message: "Invalid request. Reload the form and try again." };
  const tenant = await resolveRuntimeTenant({ listOrgIds: () => listMembershipOrgIdsFromServerClient(client, userId) });
  if (tenant.status !== "ok") return { ok: false as const, message: "Organization access required." };
  if (tenant.orgId !== input.expectedOrgId) return { ok: false as const, message: "Your organization changed. Reopen Create Brand and try again." };
  const permission = await client.rpc("is_org_editor_or_above", { p_org_id: tenant.orgId });
  if (permission.error || permission.data !== true) return { ok: false as const, message: "Brand creation requires editor or owner access." };
  const row = { id: input.id, name, brand_url: website || null, org_id: tenant.orgId, user_id: userId };
  const { error } = await client.from("brands").insert(row);
  if (error) {
    if (error.code === "23505") {
      const query = client.from("brands").select("id").eq("id", row.id)
        .eq("org_id", row.org_id).eq("user_id", row.user_id).eq("name", row.name);
      const existing = await (website ? query.eq("brand_url", website) : query.is("brand_url", null)).maybeSingle();
      if (!existing.error && existing.data) return { ok: true as const, id: row.id };
    }
    return { ok: false as const, message: "Could not create brand. Please retry." };
  }
  return { ok: true as const, id: row.id };
}
