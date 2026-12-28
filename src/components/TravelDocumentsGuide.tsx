import Link from "next/link";

const officialGuidance = [
  {
    title: "Check Schengen visa requirements",
    description: "The European Commission explains visa-required and visa-exempt nationalities for short stays. Check your passport nationality and apply through the consulate responsible for your main destination if a visa is needed.",
    href: "https://home-affairs.ec.europa.eu/policies/schengen/schengen-visas/eu-visa-policy_en",
    source: "European Commission · EU visa policy",
  },
  {
    title: "Review passport and entry documents for Portugal",
    description: "Portugal’s official travel guide covers the documents to carry when entering or leaving Portugal, including travel with minors.",
    href: "https://www.gov.pt/guias/viajar-para-portugal",
    source: "gov.pt · Travel to Portugal",
  },
  {
    title: "Check short-stay time in Schengen",
    description: "Use the official calculator to check or plan stays under the 90 days in any 180-day period rule. Visa conditions or residence documents can change how the rule applies.",
    href: "https://home-affairs.ec.europa.eu/policies/schengen/schengen-visas/short-stay-calculator_en",
    source: "European Commission · Short-stay calculator",
  },
  {
    title: "Read how to apply for a Schengen visa",
    description: "Application location and required documents depend on your situation and main destination. Follow the destination country’s consular instructions for the final checklist.",
    href: "https://home-affairs.ec.europa.eu/policies/schengen/schengen-visas/applying-schengen-visa_en",
    source: "European Commission · Applying for a Schengen visa",
  },
];

export default function TravelDocumentsGuide() {
  return <main className="travel-documents-page">
    <section className="travel-documents-intro">
      <p className="eyebrow">Before you travel</p>
      <h1>Visa, entry, and passport information</h1>
      <p>Entry rules depend on your nationality, residence, route, destination, travel dates, and length and purpose of stay. Start with official government guidance, then confirm the latest requirements with the destination’s embassy or consulate and your airline.</p>
    </section>
    <section className="travel-documents-grid" aria-label="Official travel document guidance">
      {officialGuidance.map((item) => <article className="travel-document-card" key={item.href}>
        <p className="eyebrow">Official guidance</p>
        <h2>{item.title}</h2>
        <p>{item.description}</p>
        <a href={item.href} target="_blank" rel="noreferrer">{item.source} ↗</a>
      </article>)}
    </section>
    <p className="travel-documents-note">Roamora does not determine whether you qualify to enter a country. Official authorities make that decision. Check every country where you enter or transit, and recheck before departure because rules can change.</p>
    <Link href="/">Back to flight search</Link>
  </main>;
}
