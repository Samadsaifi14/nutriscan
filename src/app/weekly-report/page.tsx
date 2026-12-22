'use client'
import { useEffect, useState } from 'react'
import { PageShell } from '@/components/PageShell'

export default function WeeklyReportPage() {
  const [state, setState] = useState<{ html?: string; sample?: boolean; email?: boolean; error?: string }>({})
  useEffect(() => {
    fetch('/api/weekly-report').then(r => r.json())
      .then(d => d.success
        ? setState({ html: d.html, sample: d.sample, email: d.email_configured })
        : setState({ error: d.error || 'Could not load your report' }))
      .catch(() => setState({ error: 'Could not load your report' }))
  }, [])
  return (
    <PageShell title="Weekly report" showBack>
      <p className="text-sm text-sand" style={{ marginBottom: 12 }}>
        This is exactly what your Monday report email looks like.
        {state.sample ? ' You have no logs this week yet, so this preview uses clearly-labelled example numbers.' : ''}
        {state.email === false ? ' Email sending switches on once the maintainer sets the email provider key — your report still generates here every week.' : ''}
      </p>
      {state.error && <p className="text-sm" style={{ color: 'var(--rust)' }}>{state.error}</p>}
      {state.html && (
        <iframe title="Weekly report preview" srcDoc={state.html}
          style={{ width: '100%', height: '75dvh', border: '1px solid var(--card-border)', borderRadius: 20, background: '#fff' }} />
      )}
    </PageShell>
  )
}
