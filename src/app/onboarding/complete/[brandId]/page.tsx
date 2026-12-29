import '../../../onboarding.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BrandDNAReviewCard, BrandWorkflowRetry } from '@/components/brand/brand-dna-review-card';
import { InvalidDraftErrorState } from '@/components/brand/invalid-draft-error-state';
import { StartAnalysisButton } from '@/components/brand/start-analysis-button';
import { CompletionPresentation } from '@/components/onboarding/completion-presentation';
import { appWorkspaceDependencies, requireResolvedAppWorkspace } from '@/lib/auth/app-shell';
import { loadBrandDetail } from '@/lib/brand/get-brand-detail';
import { isDatabaseUuid } from '@/lib/database-uuid';
import { selectBrandDetailView } from '@/app/app/brands/[brandId]/select-view';
import { AnalysisRefresh } from '@/components/onboarding/analysis-refresh';

// Only read the latest RLS-visible decision after checking the operator's role.
async function pendingWorkflow(
  supabase: NonNullable<Awaited<ReturnType<typeof appWorkspaceDependencies.getServerClient>>>,
  brandId: string,
) {
  const { data, error } = await supabase.from('brand_profile_approvals')
    .select('draft_hash, decision, workflow_run_id')
    .eq('brand_id', brandId)
    .order('profile_version', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error('Unable to check the saved Brand DNA decision');
  if (!data?.workflow_run_id || !data.draft_hash) return null;
  if (data.decision !== 'approved' && data.decision !== 'rejected') return null;
  try {
    const { getMastra } = await import('@/mastra/runtime');
    const workflow = getMastra().getWorkflow('brand-intelligence');
    const run = await workflow.getWorkflowRunById(data.workflow_run_id);
    if (run?.status !== 'suspended') return null;
  } catch {
    // Keep retry available during a runtime outage. Never resume on page load.
  }
  return { draftHash: data.draft_hash, approved: data.decision === 'approved' };
}

export default async function OnboardingCompletionPage({params}: {params: Promise<{brandId:string}>}) {
  const operator = await requireResolvedAppWorkspace(appWorkspaceDependencies);
  const {brandId} = await params;
  if (!isDatabaseUuid(brandId)) notFound();
  const supabase = await appWorkspaceDependencies.getServerClient();
  if (!supabase) throw new Error('Workspace unavailable');
  const result = await loadBrandDetail(supabase, brandId);
  if (result.status === 'not_found') notFound();
  if (result.status !== 'found') throw new Error('Unable to load brand');
  const {detail} = result;
  const {data: membership, error} = await supabase.from('org_members').select('role').eq('org_id',detail.orgId).eq('user_id',operator.id).maybeSingle();
  if (error || !membership) notFound();
  const canDecide = membership.role === 'owner' || membership.role === 'editor';
  const view = selectBrandDetailView(detail);
  const pending = canDecide && !detail.draftHash &&
    (detail.intakeStatus === 'ready' || detail.intakeStatus === 'brand_created')
    ? await pendingWorkflow(supabase, detail.id)
    : null;
  if (pending) {
    return <CompletionPresentation detail={detail} review>
      <BrandWorkflowRetry brandId={detail.id} {...pending}/>
    </CompletionPresentation>;
  }
  const review = view === 'review' || view === 'approved' || view === 'parse_error';
  return <CompletionPresentation detail={detail} review={review}>
      {view === 'review' && detail.draft && detail.draftHash && <BrandDNAReviewCard brandId={detail.id} draft={detail.draft} draftHash={detail.draftHash} draftScores={detail.draftScores} canDecide={canDecide} returnToDashboard/>}
      {view === 'parse_error' && !canDecide && <p>This draft cannot be displayed. Ask an editor or owner to clear it.</p>}
      {view === 'parse_error' && canDecide && detail.draftHash && <InvalidDraftErrorState brandId={detail.id} draftHash={detail.draftHash}/>}
      {view === 'approved' && <p role="status">Your Brand DNA has been approved.</p>}
      {view === 'running' && <><p role="status">Analysis in progress: {detail.intakeStatus.replace(/_/g,' ')}</p><AnalysisRefresh/></>}
      {view === 'no_analysis' && detail.brandUrl && <AnalysisRefresh/>}
      {(view === 'failed' || view === 'no_analysis') && <><p>{view === 'failed' ? 'Analysis did not complete.' : detail.brandUrl ? 'Analysis has not started yet.' : 'A website is required for analysis. Website editing is not available here.'}</p>{canDecide && detail.brandUrl && <StartAnalysisButton brandId={detail.id} label={view === 'failed' ? 'Retry analysis' : 'Start analysis'}/>}</>}
      <Link className="onboarding-completion-link" href={`/app/brands/${detail.id}`}>{view === 'approved' ? 'Continue to Brand Details' : 'Continue to Brand Details without approving'}</Link>
  </CompletionPresentation>;
}
