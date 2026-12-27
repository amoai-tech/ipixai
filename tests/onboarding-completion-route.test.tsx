import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
const m = vi.hoisted(() => ({auth:vi.fn(), client:vi.fn(), load:vi.fn(), membership:vi.fn()}));
vi.mock('next/navigation',()=>({notFound:()=>{throw new Error('NOT_FOUND')},useRouter:()=>({refresh:vi.fn()})}));
vi.mock('@/lib/auth/app-shell',()=>({requireResolvedAppWorkspace:m.auth,appWorkspaceDependencies:{getServerClient:m.client}}));
vi.mock('@/lib/brand/get-brand-detail',()=>({loadBrandDetail:m.load}));
vi.mock('@/components/brand/brand-dna-review-card',()=>({BrandDNAReviewCard:({canDecide,draftHash}:{canDecide:boolean,draftHash:string})=><div>review:{String(canDecide)}:{draftHash}</div>}));
vi.mock('@/components/brand/invalid-draft-error-state',()=>({InvalidDraftErrorState:()=>null}));
vi.mock('@/components/brand/start-analysis-button',()=>({StartAnalysisButton:()=> <button>Start analysis</button>}));
vi.mock('@/components/onboarding/analysis-refresh',()=>({AnalysisRefresh:()=> <button>Refresh status</button>}));
import Page from '@/app/onboarding/complete/[brandId]/page';
const id='44444444-4444-4444-4444-444444444444';
const detail={id,name:'Test brand',orgId:'org-a',brandUrl:'https://example.com',intakeStatus:'draft_ready',draft:{name:'Test brand'},draftHash:'exact-hash',draftScores:[],approvedProfileAt:null};
const run=(brandId=id)=>Page({params:Promise.resolve({brandId})});
beforeEach(()=>{vi.resetAllMocks();m.auth.mockResolvedValue({id:'user-a'});m.client.mockResolvedValue({from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:m.membership})})})})});m.load.mockResolvedValue({status:'found',detail});m.membership.mockResolvedValue({data:{role:'owner'},error:null});});
describe('completion route authorization',()=>{
 it('stops before loading data when authentication fails',async()=>{m.auth.mockRejectedValue(new Error('LOGIN'));await expect(run()).rejects.toThrow('LOGIN');expect(m.load).not.toHaveBeenCalled();});
 it('rejects malformed IDs before querying',async()=>{await expect(run('bad')).rejects.toThrow('NOT_FOUND');expect(m.load).not.toHaveBeenCalled();});
 it('returns not found for an RLS-hidden foreign brand',async()=>{m.load.mockResolvedValue({status:'not_found'});await expect(run()).rejects.toThrow('NOT_FOUND');expect(m.membership).not.toHaveBeenCalled();});
 it('fails closed without membership',async()=>{m.membership.mockResolvedValue({data:null,error:null});await expect(run()).rejects.toThrow('NOT_FOUND');});
 it('fails closed on membership lookup error',async()=>{m.membership.mockResolvedValue({data:{role:'owner'},error:{message:'failure'}});await expect(run()).rejects.toThrow('NOT_FOUND');});
 it('passes exact draft hash and denies viewer decision controls',async()=>{m.membership.mockResolvedValue({data:{role:'viewer'},error:null});expect(renderToStaticMarkup(await run())).toContain('review:false:exact-hash');});
 it('allows owner review of exact draft',async()=>{expect(renderToStaticMarkup(await run())).toContain('review:true:exact-hash');});
});

describe('completion analysis status',()=>{
 it.each([['brand_created','https://example.com',true,'Brand DNA analysis has not started'],['brand_created',null,false,'Brand DNA analysis has not started'],['failed','https://example.com',false,'Brand DNA analysis did not complete'],['crawl_running','https://example.com',true,'Building your Brand DNA profile']])('renders correct refresh and heading for %s (%s)',async(intakeStatus,brandUrl,refresh,heading)=>{
 m.load.mockResolvedValue({status:'found',detail:{...detail,intakeStatus,brandUrl,draft:null,draftHash:null}});
 const html=renderToStaticMarkup(await run());expect(html).toContain(heading);expect(html.includes('Refresh status')).toBe(refresh);
 });
});
