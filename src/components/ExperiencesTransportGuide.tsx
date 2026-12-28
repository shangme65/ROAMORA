import Link from "next/link";

const sections = [
  {
    title: "Culture and heritage",
    copy: "Find museums, monuments, historic neighborhoods, music, and other Lisbon-area ideas through the official tourism guides.",
    links: [
      { label: "Visit Lisboa · Heritage", href: "https://www.visitlisboa.com/en/p/Heritage" },
      { label: "Visit Portugal · Lisbon ideas", href: "https://www.visitportugal.com/en/destinos/lisboa/73773" },
    ],
  },
  {
    title: "Metro, bus, tram, and lifts",
    copy: "Check official network information, service notices, accessibility details, and ticket guidance before setting out.",
    links: [
      { label: "Lisbon City Council · Public transport", href: "https://www.lisboa.pt/en/themes/mobility/transport-modes/public-transportation" },
      { label: "Metro Lisboa · Passenger information", href: "https://www.metrolisboa.pt/en/" },
    ],
  },
  {
    title: "Trains and day trips",
    copy: "Explore Lisbon urban rail connections and confirm current routes, timetables, accessibility, and fares with the operator.",
    links: [
      { label: "CP · Lisbon urban trains", href: "https://www.cp.pt/info/en/lisbon" },
      { label: "Visit Portugal · Discover Lisbon", href: "https://www.visitportugal.com/en/destinos/lisboa-regiao/73775" },
    ],
  },
];

export default function ExperiencesTransportGuide() {
  return <main className="experiences-page">
    <header className="experiences-heading">
      <p className="eyebrow">Explore beyond your stay</p>
      <h1>Experiences and getting around Lisbon</h1>
      <p>Start with official destination and transport sources for ideas, accessibility information, routes, schedules, and fares.</p>
    </header>
    <section className="experiences-grid" aria-label="Lisbon experiences and transport">
      {sections.map((section) => <article className="experience-card" key={section.title}>
        <h2>{section.title}</h2>
        <p>{section.copy}</p>
        <ul>{section.links.map((link) => <li key={link.href}><a href={link.href} target="_blank" rel="noreferrer">{link.label} ↗</a></li>)}</ul>
      </article>)}
    </section>
    <p className="experience-note">This is a discovery guide. Roamora does not sell experience or ground-transport tickets here, and does not show live availability or prices. Confirm details with the operator before travel.</p>
    <Link href="/stays">Browse stays</Link>
  </main>;
}
