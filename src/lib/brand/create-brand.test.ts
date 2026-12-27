import { describe, expect, it, vi } from "vitest";
import { createBrand } from "./create-brand";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
const org = "11111111-1111-4111-8111-111111111111";
const user = "22222222-2222-4222-8222-222222222222";
const brandId = "33333333-3333-4333-8333-333333333333";
const input = { name: "Maaji", website: "", expectedOrgId: org };
function fixture(allowed = true, memberships = [org], fail = false) {
  const single = vi.fn().mockResolvedValue({ data: fail ? null : { id: brandId }, error: fail ? { code: "23505" } : null });
  const insert = vi.fn().mockReturnValue({ select: () => ({ single }) });
  const rpc = vi.fn().mockResolvedValue({ data: allowed, error: null });
  const from = vi.fn((table: string) => table === "org_members" ? { select: () => ({ eq: async () => ({ data: memberships.map(org_id => ({ org_id })), error: null }) }) } : { insert });
  return { client: { from, rpc } as unknown as SupabaseClient<Database>, insert, rpc };
}
describe("createBrand", () => {
  it.each(["", "   "])("rejects blank name %s", async name => {
    const f = fixture(); expect((await createBrand(f.client,user,{...input,name})).ok).toBe(false); expect(f.insert).not.toHaveBeenCalled();
  });
  it("rejects unsafe URL", async () => {
    const f = fixture(); expect((await createBrand(f.client,user,{...input,website:"javascript:alert(1)"})).ok).toBe(false);
  });
  it.each([
    [{ name: "" }, "Enter a brand name of 1–120 characters."],
    [{ name: "a".repeat(121) }, "Enter a brand name of 1–120 characters."],
    [{ website: "ftp://example.com" }, "Enter a valid URL starting with http:// or https://"],
    [{ website: "a".repeat(2049) }, "Website must be at most 2048 characters."],
  ])("returns specific validation error", async (patch, message) => {
    const f = fixture();
    expect(await createBrand(f.client,user,{...input,...patch})).toEqual({ok:false,message});
    expect(f.insert).not.toHaveBeenCalled();
  });
  it("uses trusted organization and user", async () => {
    const f = fixture(); expect((await createBrand(f.client,user,input)).ok).toBe(true);
    expect(f.insert).toHaveBeenCalledWith({name:input.name,brand_url:null,org_id:org,user_id:user});
    expect(f.rpc).toHaveBeenCalledWith("is_org_editor_or_above",{p_org_id:org});
  });
  it("rejects a stale organization after membership reassignment", async () => {
    const f = fixture(true, ["44444444-4444-4444-8444-444444444444"]);
    expect(await createBrand(f.client,user,input)).toEqual({ok:false,message:"Your organization changed. Reopen Create Brand and try again."});
    expect(f.rpc).not.toHaveBeenCalled();
    expect(f.insert).not.toHaveBeenCalled();
  });
  it("denies viewer", async () => {
    const f = fixture(false); expect((await createBrand(f.client,user,input)).ok).toBe(false); expect(f.insert).not.toHaveBeenCalled();
  });
  it.each([{memberships: []}, {memberships: [org,"44444444-4444-4444-8444-444444444444"]}])("denies unresolved membership", async ({memberships}) => {
    const f = fixture(true,memberships); expect((await createBrand(f.client,user,input)).ok).toBe(false); expect(f.insert).not.toHaveBeenCalled();
  });
  it("does not retry or recover a failed insert", async () => {
    const f = fixture(true, [org], true);
    expect(await createBrand(f.client,user,input)).toEqual({ok:false,message:"Could not confirm brand creation. Check Brands before submitting again."});
    expect(f.insert).toHaveBeenCalledTimes(1);
  });
});
