import Link from "next/link";

const reviewPoints = [
  { title: "Medical care and emergency transport", description: "Confirm destination coverage, emergency assistance, evacuation or repatriation, limits, deductibles, and pre-existing condition rules." },
  { title: "Cancellation and trip interruption", description: "Check covered reasons, when coverage starts, documentation requirements, and how the policy coordinates with airline and property cancellation terms." },
  { title: "Delays and missed connections", description: "Review minimum delay periods, eligible expenses, connection rules, and what receipts or carrier notices you must keep." },
  { title: "Baggage and personal items", description: "Check per-item limits, exclusions, required proof, and how claims work if a carrier is also responsible." },
];

export default function TravelProtectionGuide() {
  return <main className="protection-page">
    <section className="protection-intro">
      <p className="eyebrow">Plan with confidence</p>
      <h1>Travel protection checklist</h1>
      <p>Before buying a policy, compare its terms with your itinerary and the cancellation rules for each booking. Coverage, exclusions, and eligibility depend on the insurer and your circumstances.</p>
    </section>
    <section className="protection-grid" aria-label="Travel protection topics">
      {reviewPoints.map((item) => <article className="protection-card" key={item.title}><h2>{item.title}</h2><p>{item.description}</p></article>)}
    </section>
    <section className="protection-official">
      <h2>Official health coverage information for Europe</h2>
      <p>If you’re eligible for a European Health Insurance Card (EHIC), read what it covers and its limits. The card is not a substitute for travel insurance and does not cover costs such as repatriation or lost property.</p>
      <a href="https://employment-social-affairs.ec.europa.eu/policies-and-activities/moving-working-europe/eu-social-security-coordination/european-health-insurance-card_en" target="_blank" rel="noreferrer">European Commission · EHIC information ↗</a>
    </section>
    <p className="protection-note">Roamora does not sell or underwrite insurance and cannot determine whether a policy covers your trip. Read the policy wording and contact the insurer for coverage questions. This guide is informational and does not replace policy terms.</p>
    <p><Link href="/travel-documents">Review travel document guidance</Link> · <Link href="/account">Open your account</Link></p>
  </main>;
}
