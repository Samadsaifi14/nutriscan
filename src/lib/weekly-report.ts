// Weekly report builder — shared by the Monday cron email and the in-app
// preview (/weekly-report). Pure function: same input, same HTML.
export interface WeeklyReportData {
  firstName: string
  totalCalories: number; avgDaily: number
  totalProtein: number; totalCarbs: number; totalFat: number
  daysLogged: number; totalMeals: number; totalScans?: number
  bmi?: number | null; bmr?: number | null; dailyCalorieGoal?: number | null
  worstProducts: { product_name: string; health_score: number | null }[]
  bestProducts?: { product_name: string; health_score: number | null }[]
  unsubscribeWeeklyUrl: string; unsubscribeAllUrl: string; baseUrl: string
  sample?: boolean
}
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))

export function summariseWeek(logs: { calories?: number|null; protein_g?: number|null; carbs_g?: number|null; fat_g?: number|null; logged_at: string }[]) {
  const sum = (k: 'calories'|'protein_g'|'carbs_g'|'fat_g') => Math.round(logs.reduce((s,l)=>s+(l[k]||0),0))
  const totalCalories = sum('calories')
  return {
    totalCalories, avgDaily: Math.round(totalCalories/7),
    totalProtein: sum('protein_g'), totalCarbs: sum('carbs_g'), totalFat: sum('fat_g'),
    daysLogged: new Set(logs.map(l=>l.logged_at.split('T')[0])).size,
    totalMeals: logs.length,
  }
}

export function buildWeeklyReportHtml(d: WeeklyReportData): string {
  const goal = d.dailyCalorieGoal || 2000
  const status = d.avgDaily === 0
    ? { label:'No meals logged yet', color:'#4a7a96', advice:'Scan or log a few meals this week and your next report will have real numbers.' }
    : d.avgDaily < goal*0.75
    ? { label:'Below your goal', color:'#4a7a96', advice:`You averaged ${d.avgDaily} kcal/day against a goal of ${goal}. Eating a little more can help keep energy steady.` }
    : d.avgDaily > goal*1.15
    ? { label:'Above your goal', color:'#c2503f', advice:`You averaged ${d.avgDaily} kcal/day against a goal of ${goal}. Smaller portions of packaged snacks are an easy first step.` }
    : { label:'On track', color:'#4d8a5a', advice:`You averaged ${d.avgDaily} kcal/day, close to your goal of ${goal}. Nicely done.` }
  const macros = d.totalProtein + d.totalCarbs + d.totalFat
  const macroRow = (label:string,value:number,color:string)=>{
    const pct = macros>0?Math.round(value/macros*100):0
    return `<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between"><span>${label}</span><strong style="color:${color}">${value}g · ${pct}%</strong></div><div style="height:8px;background:#eef2e8;border-radius:4px"><div style="height:100%;width:${pct}%;background:${color};border-radius:4px"></div></div></div>`
  }
  const productList = (title:string, items:WeeklyReportData['worstProducts'], bg:string, border:string) =>
    items.length ? `<h3>${title}</h3>${items.map(p=>`<div style="padding:12px 14px;background:${bg};border:1px solid ${border};border-radius:12px;margin-bottom:8px"><strong>${esc(p.product_name||'Product')}</strong> — health score ${p.health_score ?? '—'}/10</div>`).join('')}` : ''
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NutriScan Weekly Report</title></head>
<body style="margin:0;background:#f7f5ee;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;color:#22392e">
<div style="max-width:600px;margin:0 auto;padding:32px 16px">
<div style="text-align:center;margin-bottom:24px"><h1 style="margin:0">🌿 NutriScan</h1><p style="color:#5c6f63">Your weekly nutrition report${d.sample?' · <strong>sample with example numbers</strong>':''}</p></div>
<div style="background:#fff;border:1px solid #e2e7da;border-radius:24px;padding:32px">
<h2 style="margin-top:0">Hey ${esc(d.firstName)} 👋</h2>
<div style="padding:16px 20px;border-radius:14px;background:${status.color}14;border:1px solid ${status.color}40;margin-bottom:24px"><strong style="color:${status.color}">${status.label}</strong><p style="margin:6px 0 0;color:#5c6f63">${status.advice}</p></div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:24px">
${[['Total calories',d.totalCalories.toLocaleString()+' kcal'],['Daily average',d.avgDaily.toLocaleString()+' kcal'],['Days logged',d.daysLogged+'/7'],['Meals logged',String(d.totalMeals)],['Products scanned',String(d.totalScans??0)],['Daily goal',goal.toLocaleString()+' kcal']].map(([l,v])=>`<div style="padding:16px;background:#f7f9f3;border:1px solid #e7ebdf;border-radius:14px;text-align:center"><div style="font-size:22px;font-weight:800">${v}</div><div style="font-size:12px;color:#5c6f63">${l}</div></div>`).join('')}
</div>
${d.bmi||d.bmr?`<p style="color:#5c6f63">Your profile estimates: ${d.bmi?`BMI <strong>${d.bmi}</strong>`:''}${d.bmi&&d.bmr?' · ':''}${d.bmr?`BMR <strong>${d.bmr} kcal/day</strong> (Mifflin-St Jeor)`:''}. Estimates for guidance, not medical advice.</p>`:''}
<h3>Weekly macros</h3>
${macroRow('Protein',d.totalProtein,'#4d8a5a')}${macroRow('Carbohydrates',d.totalCarbs,'#c96f4a')}${macroRow('Fat',d.totalFat,'#b97d2a')}
${productList('⚠️ Watch out for these', d.worstProducts, '#fdf1ee', '#f0d4cc')}
${productList('✅ Your better choices', d.bestProducts||[], '#eef6ef', '#cfe3d2')}
<p style="color:#5c6f63">Small swaps — roasted chana, makhana, fresh fruit instead of packaged snacks — add up over weeks.</p>
<div style="text-align:center;margin-top:24px"><a href="${d.baseUrl}/scan" style="display:inline-block;padding:14px 32px;background:#4d8a5a;color:#fff;text-decoration:none;border-radius:999px;font-weight:700">Scan this week's food</a></div>
</div>
<p style="text-align:center;font-size:12px;color:#829184;margin-top:20px">NutriScan · Scan. Understand. Choose better.<br>
<a href="${d.unsubscribeWeeklyUrl}" style="color:#829184">Unsubscribe from weekly reports</a> · <a href="${d.unsubscribeAllUrl}" style="color:#829184">Unsubscribe from all emails</a></p>
</div></body></html>`
}

export const SAMPLE_WEEKLY_REPORT: WeeklyReportData = {
  firstName: 'Samad', totalCalories: 12460, avgDaily: 1780,
  totalProtein: 420, totalCarbs: 1540, totalFat: 410,
  daysLogged: 6, totalMeals: 17, totalScans: 23,
  bmi: 22.9, bmr: 1640, dailyCalorieGoal: 2100,
  worstProducts: [{ product_name: 'Example instant noodles', health_score: 2.5 }, { product_name: 'Example cola drink', health_score: 1.8 }],
  bestProducts: [{ product_name: 'Example roasted chana', health_score: 8.4 }],
  unsubscribeWeeklyUrl: '#', unsubscribeAllUrl: '#', baseUrl: 'https://nutriscan-theta.vercel.app',
  sample: true,
}
