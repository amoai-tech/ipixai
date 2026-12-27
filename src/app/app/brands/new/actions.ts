"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getVerifiedOperatorFromCookies } from "@/lib/auth/operator-auth";
import { createClient } from "@/lib/supabase/server";
import { createBrand } from "@/lib/brand/create-brand";

export async function createBrandAction(expectedOrgId: string, _previous: { message: string }, form: FormData) {
  const operator = await getVerifiedOperatorFromCookies();
  const client = await createClient();
  if (!operator || !client) return { message: "Please sign in again." };
  const id = form.get("requestId"), name = form.get("name"), website = form.get("website");
  if (typeof id !== "string" || typeof name !== "string" || typeof website !== "string") return { message: "Invalid form." };
  const result = await createBrand(client, operator.id, { id, name, website, expectedOrgId });
  if (!result.ok) return { message: result.message };
  revalidatePath("/app/brands");
  redirect("/app/brands/" + result.id);
}
