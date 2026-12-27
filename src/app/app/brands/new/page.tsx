import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { appWorkspaceDependencies, requireResolvedAppWorkspace } from "@/lib/auth/app-shell";
import { resolveRuntimeTenant } from "@/lib/auth/runtime-org";
import { createBrandAction } from "./actions";
import { BrandForm } from "./brand-form";

export default async function NewBrandPage() {
  const operator = await requireResolvedAppWorkspace();
  const client = await appWorkspaceDependencies.getServerClient();
  const tenant = await resolveRuntimeTenant({ listOrgIds: () => appWorkspaceDependencies.listOrgIds(operator.id) });
  if (!client || tenant.status !== "ok") redirect("/app/brands");
  const permission = await client.rpc("is_org_editor_or_above", { p_org_id: tenant.orgId });
  if (permission.error || permission.data !== true) redirect("/app/brands");
  return <div className="grid gap-4 p-8"><h1 className="text-2xl font-semibold">Create Brand</h1><p>Add a brand to your organization.</p><BrandForm requestId={randomUUID()} createAction={createBrandAction.bind(null, tenant.orgId)} /></div>;
}
