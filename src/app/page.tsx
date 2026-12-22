'use client'

import Link from 'next/link'
import { PageShell } from '@/components/PageShell'
import { ArrowRight, Database, FlaskConical, ScanLine, Shield } from 'lucide-react'
import Logo from '@/components/Logo'
import { Footer } from '@/components/Footer'

const FEATURES = [
  { icon: ScanLine, number: '01', title: 'Scan the pack', desc: 'Use the barcode or photograph the product label.' },
  { icon: FlaskConical, number: '02', title: 'See what matters', desc: 'Nutrition, processing, and ingredient evidence in plain language.' },
  { icon: Shield, number: '03', title: 'Choose better', desc: 'Compare safer alternatives and keep the evidence close.' },
]

export default function Home() {
  return (
    <PageShell variant="no-header">
      <header className="landing-wordmark">
        <span style={{display:'inline-flex',alignItems:'center',gap:10}}><Logo size={44} priority />NutriScan</span>
        <span className="landing-wordmark__meta"><Database size={14} /> Evidence-led food choices</span>
      </header>

      <section className="landing-hero">
        <div className="landing-kicker"><span /> Scan · understand · choose</div>
        <h1 className="text-hero">A clearer read<br />on every label.</h1>
        <p className="landing-copy">Turn a packaged-food label into a fast verdict, evidence you can inspect, and alternatives you can actually buy.</p>
        <Link href="/scan" className="landing-primary">
          <ScanLine size={22} /> Scan a product <ArrowRight size={20} />
        </Link>
        <Link href="/auth/signin" className="landing-secondary">Sign in with Google — save your profile & history</Link>
        <Link href="/results?barcode=3017620422003" className="landing-example"
          aria-label="See the full Nutella result and why it scored 3.2 out of 10">
          <div className="landing-example__score">3.2</div>
          <div style={{flex:1}}>
            <p style={{fontWeight:750}}>Example: Nutella, scored 3.2 / 10</p>
            <p className="text-sand" style={{fontSize:13,marginTop:3}}>56.3 g sugar per 100 g — every point of the score explained, nothing hidden.</p>
            <p className="landing-example__cta">See why 3.2 <ArrowRight size={15} /></p>
          </div>
        </Link>
        <div className="landing-trust" aria-label="Sources and approach">
          <span>FSSAI-aware</span><span>NOVA processing groups</span><span>Open Food Facts data</span><span>Explainable score</span><span>JMI minor project</span>
        </div>
      </section>

      <section className="landing-process" aria-label="How NutriScan works">
        {FEATURES.map((feature) => {
          const Icon = feature.icon
          return (
            <div key={feature.number} className="landing-process__row">
              <span className="landing-process__number">{feature.number}</span>
              <Icon size={24} className="text-clay" />
              <div>
                <h2>{feature.title}</h2>
                <p>{feature.desc}</p>
              </div>
            </div>
          )
        })}
      </section>
      <Footer />
    </PageShell>
  )
}
