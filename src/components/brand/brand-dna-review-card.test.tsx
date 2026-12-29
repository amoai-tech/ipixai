// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

/**
 * IPI-1093 · BRAND-INTEL-001 — proves the actual consequential wiring: a
 * click on Approve/Reject calls the server action with the exact
 * `approved` boolean and the exact `draftHash` prop, unmodified. Neither
 * tests/get-brand-detail.test.ts nor tests/select-view.test.ts nor
 * tests/brand-detail-actions.test.ts cover this — they prove the state
 * selection is correct and the server action's own logic is correct, but
 * not that this component actually wires a click to the right call with
 * the right arguments. A swapped `approved: true`/`false` in the button
 * handlers would be a real HITL-safety bug that none of those would catch.
 */

const mocks = vi.hoisted(() => ({
  decideBrandDraft: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("@/app/app/brands/[brandId]/actions", () => ({
  decideBrandDraft: mocks.decideBrandDraft,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, replace: mocks.replace }),
}));

// StatusChip pulls in a CSS Module; PostCSS isn't configured for this test
// runner's Vite pipeline (same workaround status-chip.test.tsx uses).
vi.mock("@/components/ui/status-chip.module.css", () => ({
  default: new Proxy({}, { get: (_, key) => String(key) }),
}));

import { BrandDNAReviewCard, BrandWorkflowRetry } from "./brand-dna-review-card";
import type { BrandProfile } from "@/lib/brand/brand-profile-contract";

const DRAFT = {
  schemaVersion: 2,
  name: "Acme",
  tagline: { value: "T", evidence: [{ sourceUrl: "https://acme.co", quote: "q" }] },
  category: { value: "C", evidence: [{ sourceUrl: "https://acme.co", quote: "q" }] },
  targetAudience: { value: "A", evidence: [{ sourceUrl: "https://acme.co", quote: "q" }] },
  visualIdentity: { colors: ["#fff"], mood: "m" },
  sourceUrl: "https://acme.co",
  scores: { visual: 80, audience: 70, consistency: 60, commerce_readiness: 50 },
} as unknown as BrandProfile;

const BRAND_ID = "11111111-1111-1111-1111-111111111111";
const DRAFT_HASH = "exact-reviewed-hash-H1";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.decideBrandDraft.mockResolvedValue({ ok: true, approved: true, message: "Draft approved." });
});

afterEach(() => cleanup());

describe("BrandDNAReviewCard", () => {
  it("opens dashboard only after successful onboarding approval", async () => {
    render(<BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide returnToDashboard />);
    fireEvent.click(screen.getByRole("button", { name: /approve/i }));
    await vi.waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/app"));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
  it("does not navigate after failed onboarding approval", async () => {
    mocks.decideBrandDraft.mockResolvedValue({ok:false, message:"Approval failed"});
    render(<BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide returnToDashboard />);
    fireEvent.click(screen.getByRole("button", {name:/approve/i}));
    await screen.findByText("Approval failed");
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
  it("refreshes instead of navigating when approval recovers a recorded rejection", async () => {
    mocks.decideBrandDraft.mockResolvedValue({ok:true, approved:false, message:"Rejected"});
    render(<BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide returnToDashboard />);
    fireEvent.click(screen.getByRole("button", {name:/approve/i}));
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it("preserves recovery status and retries the recorded decision before navigating", async () => {
    mocks.decideBrandDraft.mockResolvedValueOnce({ok:true, approved:true, recoveryRequired:true, message:"Workflow needs retry"});
    render(<BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide returnToDashboard />);
    fireEvent.click(screen.getByRole("button", {name:/approve/i}));
    await screen.findByText("Workflow needs retry");
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", {name:/retry workflow update/i}));
    await vi.waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/app"));
    expect(mocks.decideBrandDraft).toHaveBeenLastCalledWith(BRAND_ID,DRAFT_HASH,true);
  });
  it("keeps onboarding rejection on the current page", async () => {
    mocks.decideBrandDraft.mockResolvedValue({ok:true, approved:false, message:"Rejected"});
    render(<BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide returnToDashboard />);
    fireEvent.click(screen.getByRole("button", { name: /reject/i }));
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("CRITICAL: renders no Regenerate/start-analysis action — the workflow's claim guard rejects a new run while intake_status='draft_ready' (the status this card is shown for), so a one-click regenerate here would always silently fail", () => {
    render(
      <BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide />,
    );
    expect(screen.queryByRole("button", { name: /regenerate/i })).toBeNull();
  });

  it("Approve calls decideBrandDraft with approved:true and the exact unmodified draftHash prop", async () => {
    render(
      <BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide />,
    );

    fireEvent.click(screen.getByRole("button", { name: /approve/i }));

    await vi.waitFor(() => {
      expect(mocks.decideBrandDraft).toHaveBeenCalledTimes(1);
    });
    expect(mocks.decideBrandDraft).toHaveBeenCalledWith(BRAND_ID, DRAFT_HASH, true);
  });

  it("CRITICAL: Reject calls decideBrandDraft with approved:false, not true — a swapped boolean here would silently approve what the operator meant to reject", async () => {
    render(
      <BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide />,
    );

    fireEvent.click(screen.getByRole("button", { name: /reject/i }));

    await vi.waitFor(() => {
      expect(mocks.decideBrandDraft).toHaveBeenCalledTimes(1);
    });
    expect(mocks.decideBrandDraft).toHaveBeenCalledWith(BRAND_ID, DRAFT_HASH, false);
  });

  it.each([true, false])("retries only the saved decision after reload (%s)", async (approved) => {
    mocks.decideBrandDraft.mockResolvedValue({ ok: true, approved, message: "Updated" });
    render(<BrandWorkflowRetry brandId={BRAND_ID} draftHash={DRAFT_HASH} approved={approved} />);
    expect(mocks.decideBrandDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retry workflow update" }));
    await screen.findByText("Updated");
    expect(mocks.decideBrandDraft).toHaveBeenCalledWith(BRAND_ID, DRAFT_HASH, approved);
    expect(mocks.replace).toHaveBeenCalledTimes(approved ? 1 : 0);
    expect(mocks.refresh).toHaveBeenCalledTimes(approved ? 0 : 1);
  });

  it("displays the exact draftHash it was given, never a recomputed one — no client-side hashing of draft content occurs", async () => {
    render(
      <BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide />,
    );

    // The card truncates for display but the value must be a literal
    // substring of the exact prop, not a derived/recomputed digest.
    expect(screen.getByText(new RegExp(DRAFT_HASH.slice(0, 16)))).toBeDefined();
  });

  it("on a fail-closed decision (e.g. STALE_DRAFT), does NOT refresh the page — the card stays in place so the operator sees why", async () => {
    mocks.decideBrandDraft.mockResolvedValue({
      ok: false,
      approved: true,
      message: "Draft changed since review — please re-review before deciding.",
    });

    render(
      <BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide />,
    );
    fireEvent.click(screen.getByRole("button", { name: /approve/i }));

    await screen.findByText(/re-review before deciding/i);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("on a committed decision (ok:true), refreshes the page to re-read durable truth", async () => {
    render(
      <BrandDNAReviewCard brandId={BRAND_ID} draft={DRAFT} draftHash={DRAFT_HASH} draftScores={[]} canDecide />,
    );
    fireEvent.click(screen.getByRole("button", { name: /approve/i }));

    await vi.waitFor(() => {
      expect(mocks.refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("bot finding (Kilo): canDecide=false disables Approve/Reject and never calls decideBrandDraft even on click — the RPC's editor/owner check is the real boundary, this just avoids a misleading enabled control for a viewer", () => {
    render(
      <BrandDNAReviewCard
        brandId={BRAND_ID}
        draft={DRAFT}
        draftHash={DRAFT_HASH}
        draftScores={[]}
        canDecide={false}
      />,
    );

    const approve = screen.getByRole("button", { name: /approve/i }) as HTMLButtonElement;
    const reject = screen.getByRole("button", { name: /reject/i }) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    expect(reject.disabled).toBe(true);

    fireEvent.click(approve);
    fireEvent.click(reject);
    expect(mocks.decideBrandDraft).not.toHaveBeenCalled();
    expect(screen.getByText(/only editors and owners can approve or reject/i)).toBeDefined();
  });
});
