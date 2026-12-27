import { createTool } from "@mastra/core/tools";
import { MASTRA_AUTH_TOKEN_KEY, type RequestContext } from "@mastra/core/request-context";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { z } from "zod";
import { requestToken } from "@/lib/request-token";
import { getPublicSupabaseConfig } from "@/lib/supabase/env";
import {
  createTrustedWorkflowRequestContext,
  readAuthenticatedWorkflowUser,
} from "@/mastra/workflow-identity";

/**
 * IPI-1093 · BRAND-INTEL-001 — operator tools for the brand-intelligence
 * workflow. Adapted from Lumina's brand-intelligence-tools.ts, reimplemented
 * on the current iPix stack:
 *
 * - startBrandAnalysis: starts the brand-intelligence workflow (crawl →
 *   extraction → draft → operator review) with an authenticated
 *   RequestContext built from the verified session JWT (IPI-1326). The
 *   workflow's validateBrand step performs the real authorization (org
 *   editor/owner or brand owner) from that context — never a browser- or
 *   model-supplied actor.
 * - approveDraft: the operator's approve/reject decision. Uses a
 *   user-scoped Supabase client (the session JWT) so the
 *   approve/reject_brand_intelligence_draft SECURITY DEFINER RPCs see the
 *   real auth.uid() and enforce org editor/owner + exact draft-hash binding.
 *   Only on RPC success does it resume the workflow at saveDraftAndWait.
 *
 * The access token is request-scoped via the requestToken AsyncLocalStorage,
 * populated in the CopilotKit route. Tools never accept a token or actorId
 * from the model.
 *
 * Exact-artifact rule (IPI-1093 review fix): `draftHash` is an opaque
 * optimistic-concurrency token the UI captured when it rendered the draft
 * the operator is reviewing (via get_brand_draft_hash at render time). This
 * tool must NEVER recompute the hash itself and submit that instead — doing
 * so would silently approve whatever draft is live at click time, not the
 * one the operator saw. The RPC is the authority: it recomputes the current
 * server-side hash and compares it to the caller-supplied token, returning
 * STALE_DRAFT on any mismatch.
 */

const APPROVAL_MESSAGES: Record<string, string> = {
  STALE_DRAFT: "Draft changed since review — please re-review before deciding.",
  FORBIDDEN: "You do not have permission to approve this brand's draft.",
  UNAUTHENTICATED: "Not authenticated — please sign in and try again.",
  NO_DRAFT: "No draft is waiting for review.",
  ALREADY_APPROVED: "This draft was already approved.",
  ALREADY_REJECTED: "This draft was already rejected.",
  INVALID_DRAFT: "Draft is invalid — please re-run the analysis.",
  NOT_FOUND: "Brand not found.",
  DECISION_FINALIZED: "This exact draft already has a final decision that cannot be reversed — run a new analysis for a fresh draft.",
};

function requireAccessToken(requestContext?: RequestContext): string {
  const contextToken = requestContext?.get(MASTRA_AUTH_TOKEN_KEY);
  const token =
    (typeof contextToken === "string" ? contextToken : undefined) ||
    requestToken.getStore();
  if (!token) {
    throw new Error("Access token not available in request context");
  }
  return token;
}

function requireSupabaseConfig() {
  const config = getPublicSupabaseConfig();
  if (!config?.url || !config.publishableKey) {
    throw new Error("Supabase configuration unavailable");
  }
  return config;
}

/**
 * Keep a background promise alive past the response on Vercel via Next's
 * after(). Outside a Next request scope (the standalone Mastra server, unit
 * tests) after() throws, and the promise simply runs detached as before.
 */
function keepAlive(task: Promise<unknown>): void {
  const settled = task
    .then((result: unknown) => {
      // run.start() usually reports a failed run by resolving, not rejecting.
      if (
        result !== null &&
        typeof result === "object" &&
        (result as { status?: unknown }).status === "failed"
      ) {
        console.error(
          "[brand-intelligence] workflow run failed",
          (result as { error?: unknown }).error ?? result,
        );
      }
    })
    .catch((error: unknown) => {
      console.error("[brand-intelligence] workflow run failed", error);
    });
  try {
    after(() => settled);
  } catch {
    void settled;
  }
}

export const StartBrandAnalysisInputSchema = z.object({
  brandId: z.string().uuid(),
});
export const StartBrandAnalysisOutputSchema = z.object({
  runId: z.string(),
  message: z.string(),
});

export const startBrandAnalysis = createTool({
  id: "startBrandAnalysis",
  description:
    "Start a full brand-intelligence analysis for a brand: crawl its website, extract a brand DNA profile draft, and leave it for operator review. Returns the workflow run id. The operator must be an editor/owner of the brand's organization (or the brand owner).",
  inputSchema: StartBrandAnalysisInputSchema,
  outputSchema: StartBrandAnalysisOutputSchema,
  // Explicit return type breaks a circular type-inference chain: this file's
  // tool types feed agents/index.ts -> mastra/runtime.ts, and the dynamic
  // `import("@/mastra/runtime")` below type-depends on mastra/runtime.ts in
  // turn. Without an annotation here, tsc reports every symbol in the cycle as
  // implicit `any` (TS7022).
  execute: async (
    inputData,
    { requestContext },
  ): Promise<{ runId: string; message: string }> => {
    const accessToken = requireAccessToken(requestContext);
    // IPI-1326: the workflow accepts only an authenticated RequestContext.
    // Reuse Mastra server auth's on the HTTP path; otherwise (server action,
    // in-process Planner) build one from the verified session token.
    const workflowContext = readAuthenticatedWorkflowUser(requestContext)
      ? requestContext
      : await createTrustedWorkflowRequestContext(accessToken);
    const operator = readAuthenticatedWorkflowUser(workflowContext);
    if (!workflowContext || !operator) {
      throw new Error("Could not verify the operator's session and organization");
    }

    const { getMastra } = await import("@/mastra/runtime");
    const workflow = getMastra().getWorkflow("brand-intelligence");
    const run = await workflow.createRun();
    // IPI-1348: startAsync() detaches the run, and Vercel can freeze the
    // function as soon as the response is sent — runs were left "running" at
    // validateBrand/startCrawl for hours. Keep the real start() promise alive
    // with after() until the run reaches its durable waitForCrawl suspend.
    keepAlive(
      run.start({
        inputData: { brandId: inputData.brandId, actorId: operator.userId },
        requestContext: workflowContext,
      }),
    );

    return {
      runId: run.runId,
      message:
        "Brand analysis started. The crawl typically takes 2–5 minutes. A draft will appear on the brand page when ready for your review.",
    };
  },
});

export const ApproveDraftInputSchema = z.object({
  brandId: z.string().uuid(),
  // Opaque optimistic-concurrency token from get_brand_draft_hash, captured
  // by the UI when the operator reviewed the draft. Never recomputed here.
  draftHash: z.string().min(1),
  approved: z.boolean(),
});
export const ApproveDraftOutputSchema = z.object({
  ok: z.boolean(),
  approved: z.boolean(),
  recoveryRequired: z.boolean().optional(),
  message: z.string(),
});

function workflowRecoveryResult(decidedApproved: boolean, detail: string) {
  return {
      ok: true,
      recoveryRequired: true,
      approved: decidedApproved,
      message:
        (decidedApproved ? "Draft approved" : "Draft rejected") +
        ", but the workflow did not finish updating — try again in a moment " +
        `(${detail}).`,
  };
}

async function reconcileApprovalWorkflow(runId: string, decidedApproved: boolean): Promise<z.infer<typeof ApproveDraftOutputSchema>> {
  const { getMastra } = await import("@/mastra/runtime");
  const workflow = getMastra().getWorkflow("brand-intelligence");

  let runState: Awaited<ReturnType<typeof workflow.getWorkflowRunById>>;
  try {
    runState = await workflow.getWorkflowRunById(runId);
  } catch (stateError) {
    return workflowRecoveryResult(
      decidedApproved,
      stateError instanceof Error ? stateError.message : "could not read workflow state",
    );
  }

  if (runState?.status === "suspended") {
    try {
      const run = await workflow.createRun({ runId });
      const resumeResult = await run.resume({
        resumeData: { approved: decidedApproved },
        step: "saveDraftAndWait",
      });
      if (resumeResult.status !== "success") {
        return workflowRecoveryResult(decidedApproved, resumeResult.status);
      }
    } catch (resumeError) {
      return workflowRecoveryResult(decidedApproved, resumeError instanceof Error ? resumeError.message : "resume failed");
    }
  }

  return {
    ok: true,
    approved: decidedApproved,
    message: decidedApproved
      ? "Draft approved. Brand profile will update shortly."
      : "Draft rejected. You can trigger a new analysis when ready.",
  };
}

export const approveDraft = createTool({
  id: "approveDraft",
  description:
    "Approve or reject a brand-intelligence draft. Pass the draftHash the operator's UI captured when it rendered the draft under review — approval promotes exactly that reviewed artifact, never a newer one. Approval replaces the brand's approved profile and DNA scores; rejection clears the draft. If the draft changed since review, the decision fails with STALE_DRAFT rather than silently approving unseen content. The workflow resumes only after the server-side RPC succeeds.",
  inputSchema: ApproveDraftInputSchema,
  outputSchema: ApproveDraftOutputSchema,
  // See startBrandAnalysis above — explicit return type breaks the same
  // circular-inference chain through the dynamic `import("@/mastra/runtime")`.
  execute: async (
    inputData,
    { requestContext },
  ): Promise<{ ok: boolean; approved: boolean; message: string; recoveryRequired?: boolean }> => {
    const { brandId, draftHash, approved } = inputData;
    const accessToken = requireAccessToken(requestContext);
    const config = requireSupabaseConfig();

    const sb = createClient(config.url, config.publishableKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });

    const { data: brand, error: brandError } = await sb
      .from("brands")
      .select("ai_profile_draft")
      .eq("id", brandId)
      .single();
    if (brandError) throw brandError;

    let runId: string;
    // The durable decision this call ends up reconciling against. Normally
    // this is just the caller's `approved` input; the recovery path below
    // can override it with what was actually committed, in case a retry
    // ever raced a differently-flagged call for the same hash.
    let decidedApproved = approved;

    if (!brand?.ai_profile_draft) {
      // reject_brand_intelligence_draft clears ai_profile_draft to NULL on
      // commit — so a normal "no draft ever existed" case and "the reject
      // this exact call is retrying already committed, then resume failed"
      // case look identical from brands alone. Recover from the durable
      // audit row instead of giving up: it's keyed by brand_id + the exact
      // reviewed draft_hash (both already tenant/artifact-scoped — RLS
      // additionally requires org membership), so it can't be spoofed into
      // resuming an unrelated run.
      const { data: priorDecision, error: priorError } = await sb
        .from("brand_profile_approvals")
        .select("decision, workflow_run_id")
        .eq("brand_id", brandId)
        .eq("draft_hash", draftHash)
        .order("decided_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (priorError) throw priorError;
      if (!priorDecision?.workflow_run_id) {
        return { ok: false, approved, message: APPROVAL_MESSAGES.NO_DRAFT };
      }
      runId = priorDecision.workflow_run_id;
      decidedApproved = priorDecision.decision === "approved";
    } else {
      const draftRunId = (brand.ai_profile_draft as Record<string, unknown>)?._workflow_run_id;
      if (typeof draftRunId !== "string" || !draftRunId) {
        throw new Error("Draft is missing its workflow run id");
      }
      runId = draftRunId;

      // Cross-tenant/cross-run guard: _workflow_run_id lives in ai_profile_draft,
      // a column any org member can write via ordinary brands RLS. brand_crawls
      // is service-role-write-only (no authenticated INSERT/UPDATE policy), so
      // a row proving brand_id+workflow_id together is a trustworthy binding —
      // it cannot be forged by writing JSON into the draft column.
      const { data: crawlLink, error: crawlLinkError } = await sb
        .from("brand_crawls")
        .select("id")
        .eq("brand_id", brandId)
        .eq("workflow_id", runId)
        .limit(1)
        .maybeSingle();
      if (crawlLinkError) throw crawlLinkError;
      if (!crawlLink) {
        throw new Error("Draft's workflow run does not belong to this brand");
      }

      const rpcName = approved
        ? "approve_brand_intelligence_draft"
        : "reject_brand_intelligence_draft";
      const { data: result, error: rpcError } = await sb.rpc(rpcName, {
        p_brand_id: brandId,
        p_expected_draft_hash: draftHash,
      });
      if (rpcError) throw rpcError;

      const outcome = (result ?? {}) as { ok?: boolean; code?: string };
      if (!outcome.ok) {
        return {
          ok: false,
          approved,
          message: APPROVAL_MESSAGES[outcome.code ?? ""] ?? "Decision could not be recorded.",
        };
      }
    }

    // State-aware reconciliation, not a blind resume-and-catch. An earlier
    // version gated resume on outcome.code === "APPROVED" | "REJECTED" to
    // avoid double-resuming; that overcorrected — if the RPC commits but that
    // same resume call then fails (network blip, cold start), the *next* call
    // gets ALREADY_APPROVED and — gated — would never attempt resume again,
    // permanently orphaning the suspended run despite the DB decision being
    // durably correct. A later version always attempted resume regardless of
    // code, relying on Mastra's internal resume-claim dedup to make a
    // redundant call safe — correct, but imprecise (can't tell "already
    // resumed" from "genuinely failed" apart in the response).
    //
    // Read the run's actual persisted state first and only resume when it's
    // still suspended:
    //   - suspended: this decision (fresh or replayed after a failed first
    //     resume) needs to actually resume the run — do it.
    //   - anything else (success/failed/tripwire/not found): the run already
    //     advanced past saveDraftAndWait (or never will), so there's nothing
    //     to resume. The DB decision from the RPC is the durable truth either
    //     way.


    return reconcileApprovalWorkflow(runId, decidedApproved);
  },
});

export const brandIntelligenceTools = {
  startBrandAnalysis,
  approveDraft,
};