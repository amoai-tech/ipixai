'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Refresh durable server state; elapsed time never implies success. */
export function AnalysisRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, 5000);
    return () => { window.clearInterval(timer); };
  }, [router]);
  return <button type="button" className="mt-4 underline" onClick={() => { router.refresh(); }}>Refresh status</button>;
}
