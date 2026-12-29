import type { ReactNode } from 'react';
import type { BrandDetail } from '@/lib/brand/get-brand-detail';
import { OnboardingCard } from './onboarding-card';
import { StepIndicator } from './step-indicator';

const stages = [
  ['crawl_running', 'Reading your website'],
  ['crawl_complete', 'Website crawl complete'],
  ['analysis_running', 'Building Brand DNA'],
  ['scores_complete', 'Preparing scores for review'],
] as const;

export function CompletionPresentation({detail, review, children}: {detail: BrandDetail; review: boolean; children: ReactNode}) {
  const stage = stages.findIndex(([status]) => status === detail.intakeStatus);
  return (
    <main className={`onboarding onboarding-shell onboarding-completion onboarding-completion-${review ? 13 : 12}`} data-onboarding-screen={review ? 13 : 12}>
      <div className="onboarding-brand">FashionOS</div>
      <StepIndicator screen={review ? 13 : 12}/>
      {review ? (
        <OnboardingCard>
          <h1 className="onboarding-payoff-title">{detail.draft ? 'Your Brand DNA is ready' : detail.approvedProfileAt ? 'Your Brand DNA is approved' : 'Review your Brand DNA'}</h1>
          <p className="onboarding-payoff-meta">{detail.name}</p>
          {detail.draft && detail.draftScores.length > 0 && <div className="onboarding-score-list" aria-label="Stored Brand DNA scores">
            {detail.draftScores.map((score, i) => <div className="onboarding-score-row" key={`${score.score_type}-${i}`}>
              <div className="onboarding-score-track" aria-hidden="true"><div style={{width:`${score.score}%`}}/></div>
              <span>{score.score_type.replace(/_/g,' ')}</span><strong>{score.score}</strong>
            </div>)}
          </div>}
          {children}
        </OnboardingCard>
      ) : (
        <section className="onboarding-analysis-panel">
          <h1>{detail.intakeStatus === 'failed' ? 'Brand DNA analysis did not complete' : stage >= 0 ? 'Building your Brand DNA profile' : 'Brand DNA analysis has not started'}</h1>
          {stage >= 0 && <>
            <ol className="onboarding-analysis-stages" aria-label="Analysis stages">
              {stages.map(([status,label],i)=><li key={status} data-state={i<stage?'done':i===stage?'current':'pending'}><span aria-hidden="true">{i<stage?'✓':i===stage?'●':'○'}</span><span>{label}</span></li>)}
            </ol>
            <div className="onboarding-analysis-meter" role="progressbar" aria-label="Analysis in progress"/>
          </>}
          {children}
        </section>
      )}
    </main>
  );
}
