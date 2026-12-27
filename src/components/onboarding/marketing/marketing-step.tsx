import type { Ref } from "react";
import { Button } from "@/components/ui/button";
import { StepIndicator } from "../step-indicator";
import { MarketingScreen } from "./marketing-screen";

type Props = {
  screen: number;
  busy: boolean;
  submitting: boolean;
  error: string | null;
  headingRef: Ref<HTMLDivElement>;
  onBack: () => void;
  onContinue: () => void;
};

export function MarketingStep({ screen, busy, submitting, error, headingRef, onBack, onContinue }: Props) {
  return (
    <div className="onboarding mx-auto grid w-full max-w-[var(--onboarding-card-width)] gap-6" aria-busy={busy} data-onboarding-screen={screen}>
      <StepIndicator screen={submitting ? 12 : screen} />
      <div ref={headingRef} key={screen}><MarketingScreen screen={screen}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="mt-6 flex gap-3">
        {screen !== 1 && <Button variant="outline" disabled={busy} onClick={onBack}>Back</Button>}
        <Button className="onboarding-cta flex-1" disabled={busy} onClick={onContinue}>
          {submitting ? "Creating…" : screen === 11 ? "Create Brand" : "Continue"}
        </Button>
      </div>
      </MarketingScreen></div>
    </div>
  );
}
