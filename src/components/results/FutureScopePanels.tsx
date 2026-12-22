"use client";

/**
 * Future-scope result panels (HealthOX Ch. 8.3 / deck slide 20):
 * household serving presets, front-of-pack benchmark comparison,
 * allergen cross-reactivity notices and structured ingredient parsing.
 * All logic lives in pure, unit-tested libs; these components only render.
 */
import { useMemo, useState } from "react";
import { AlertTriangle, CircleDot, List, Scale } from "lucide-react";
import { HOUSEHOLD_PRESETS, describePortion, portionNutrition, presetById, type Per100Nutrition } from "@/lib/household-servings";
import { benchmarkAgreement, frontOfPackBenchmark, type TrafficBand } from "@/lib/front-of-pack";
import { allergenNotices } from "@/lib/allergen-cross-reactivity";
import { parseStructuredIngredients } from "@/lib/ingredient-structure";
import { cn } from "@/lib/utils";

const BAND_STYLE: Record<TrafficBand, { bg: string; fg: string; label: string }> = {
  green: { bg: "var(--moss)", fg: "#fff", label: "Green" },
  amber: { bg: "#d99a2b", fg: "#fff", label: "Amber" },
  red: { bg: "var(--rust)", fg: "#fff", label: "Red" },
  unknown: { bg: "var(--surface-2)", fg: "var(--sand)", label: "Not declared" },
};

export function HouseholdServingPanel({ nutrition }: { nutrition: Per100Nutrition }) {
  const [presetId, setPresetId] = useState("katori");
  const portion = useMemo(() => portionNutrition(nutrition, presetById(presetId)), [nutrition, presetId]);
  return (
    <section className="card stack--sm" aria-labelledby="household-serving-title">
      <div className="row" style={{ gap: 8 }}>
        <Scale size={16} className="text-clay" />
        <h3 id="household-serving-title" className="text-sm font-semibold text-cream">Household serving guide</h3>
      </div>
      <p className="text-xs text-sand">Labels speak in per-100 g. Pick the measure you actually use at home:</p>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }} role="group" aria-label="Household measure">
        {HOUSEHOLD_PRESETS.map((preset) => (
          <button
            key={preset.id}
            onClick={() => setPresetId(preset.id)}
            aria-pressed={presetId === preset.id}
            className={cn("chip", presetId === preset.id && "chip--active")}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-cream">{describePortion(portion)}</p>
      <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
        {portion.calories != null && <span className="text-xs text-sand"><strong className="text-cream">{portion.calories}</strong> kcal</span>}
        {portion.sugar != null && <span className="text-xs text-sand"><strong className="text-cream">{portion.sugar} g</strong> sugar</span>}
        {portion.sodium != null && <span className="text-xs text-sand"><strong className="text-cream">{portion.sodium} mg</strong> sodium</span>}
        {portion.saturatedFat != null && <span className="text-xs text-sand"><strong className="text-cream">{portion.saturatedFat} g</strong> saturated fat</span>}
        {portion.protein != null && <span className="text-xs text-sand"><strong className="text-cream">{portion.protein} g</strong> protein</span>}
      </div>
      <p className="text-[10px] text-sand">{portion.preset.hint}. Amounts are scaled from the label’s per-100 g/ml values; a katori or handful varies by home and food, so treat this as an estimate.</p>
    </section>
  );
}

export function FrontOfPackPanel({ nutrition, healthScore }: { nutrition: Per100Nutrition; healthScore?: number }) {
  const items = useMemo(() => frontOfPackBenchmark(nutrition), [nutrition]);
  return (
    <section className="card stack--sm" aria-labelledby="front-of-pack-title">
      <div className="row" style={{ gap: 8 }}>
        <CircleDot size={16} className="text-clay" />
        <h3 id="front-of-pack-title" className="text-sm font-semibold text-cream">Front-of-pack benchmark</h3>
      </div>
      <p className="text-xs text-sand">
        How this product’s sugar, sodium and fats compare with UK FSA-style traffic-light bands (per 100 g, food basis) — the kind of
        front-of-pack labelling FSSAI has proposed for India. This is a benchmark comparison, <strong>not</strong> an official FSSAI,
        FSA or Nutri-Score rating.
      </p>
      <div className="stack--sm">
        {items.map((item) => {
          const style = BAND_STYLE[item.band];
          return (
            <div key={item.nutrient} className="row" style={{ justifyContent: "space-between", gap: 8 }}>
              <div>
                <p className="text-sm text-cream">{item.label}</p>
                <p className="text-[10px] text-sand">{item.thresholds}</p>
              </div>
              <span className="row" style={{ gap: 8 }}>
                <span className="text-mono text-sm text-cream" style={{ whiteSpace: "nowrap" }}>
                  {item.value != null ? `${item.value} ${item.unit}` : "—"}
                </span>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style={{ background: style.bg, color: style.fg }}
                  aria-label={`${item.label}: ${style.label}`}
                >
                  {style.label}
                </span>
              </span>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-sand">{benchmarkAgreement(healthScore, items)}</p>
      <p className="text-[10px] text-sand">Agreement with a benchmark is a sanity check, not expert validation of the HealthOX score.</p>
    </section>
  );
}

export function AllergenNoticesPanel({
  productAllergens,
  ingredientsText,
  profileAllergies,
}: {
  productAllergens?: string[];
  ingredientsText?: string;
  profileAllergies?: string[];
}) {
  const notices = useMemo(
    () => allergenNotices({ productAllergens, ingredientsText, profileAllergies }),
    [productAllergens, ingredientsText, profileAllergies],
  );
  if (!notices.length) return null;
  return (
    <section className="card stack--sm" aria-labelledby="allergen-notices-title">
      <div className="row" style={{ gap: 8 }}>
        <AlertTriangle size={16} className="text-clay" />
        <h3 id="allergen-notices-title" className="text-sm font-semibold text-cream">Allergen cross-reactivity notices</h3>
      </div>
      {notices.map((notice) => (
        <div key={notice.allergen} className="rounded-lg p-3" style={{ background: "var(--clay-bg)", border: "1px solid var(--clay)" }}>
          <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <p className="text-sm font-semibold text-cream">{notice.title}</p>
            <span className="text-[10px] text-sand">
              {notice.source === "product" ? "Declared in this product" : notice.source === "profile" ? "From your profile allergies" : "In this product and your profile"}
              {" · "}{notice.evidence}
            </span>
          </div>
          <p className="text-xs text-sand mt-1">Related: {notice.related.join("; ")}.</p>
          <p className="text-xs text-cream mt-1">{notice.notice}</p>
        </div>
      ))}
      <p className="text-[10px] text-sand">General information only — not medical advice. Always check the pack’s allergen declaration and follow your clinician’s guidance.</p>
    </section>
  );
}

export function StructuredIngredientsPanel({ ingredientsText }: { ingredientsText?: string }) {
  const rows = useMemo(() => parseStructuredIngredients(ingredientsText), [ingredientsText]);
  if (!rows.length) return null;
  return (
    <section className="card stack--sm" aria-labelledby="structured-ingredients-title">
      <div className="row" style={{ gap: 8 }}>
        <List size={16} className="text-clay" />
        <h3 id="structured-ingredients-title" className="text-sm font-semibold text-cream">Structured ingredient list</h3>
      </div>
      <p className="text-xs text-sand">Parsed from the label: declared percentages and INS/E additive codes are pulled out; nothing is estimated when the label doesn’t print an amount.</p>
      <div className="stack--sm">
        {rows.map((row, index) => (
          <div key={`${row.raw}-${index}`} className="row" style={{ justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
            <div>
              <p className="text-sm text-cream" style={{ textTransform: "capitalize" }}>{row.name}</p>
              {row.subIngredients.length > 0 && (
                <p className="text-[10px] text-sand">contains: {row.subIngredients.join(", ")}</p>
              )}
            </div>
            <span className="row" style={{ gap: 4, flexWrap: "wrap", justifyContent: "flex-end" }}>
              {row.percent != null && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold" style={{ background: "var(--surface-2)", color: "var(--cream)" }}>{row.percent}%</span>
              )}
              {row.quantity && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold" style={{ background: "var(--surface-2)", color: "var(--cream)" }}>{row.quantity}</span>
              )}
              {row.additiveCodes.map((code) => (
                <span key={code} className="px-2 py-0.5 rounded-full text-[10px] font-bold" style={{ background: "var(--clay-bg)", color: "var(--clay)", border: "1px solid var(--clay)" }}>{code}</span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
