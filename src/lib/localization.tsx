"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { locales, type Locale } from "./localization-config";

export type { Locale } from "./localization-config";
const labels: Record<Locale, string> = { en: "English", es: "Español", fr: "Français", de: "Deutsch", pt: "Português", ja: "日本語" };

const messages = {
  en: { flights: "Flights", stays: "Stays", trip: "Build a trip", partners: "Partner with us", account: "My account", flightEyebrow: "The world is waiting", flightTitle: "Where will you go next?", flightIntro: "Compare flights and discover the right journey for your plans.", round: "Round trip", oneWay: "One way", multi: "Multi-city", flightSearch: "Search flights", stayEyebrow: "Stay somewhere memorable", stayTitle: "Find a place that feels right.", stayIntro: "Search hotels, apartments, villas, cabins, and homes in one place.", staySearch: "Search stays", searching: "Searching..." },
  es: { flights: "Vuelos", stays: "Alojamientos", trip: "Planifica un viaje", partners: "Colabora con nosotros", account: "Mi cuenta", flightEyebrow: "El mundo te espera", flightTitle: "¿A dónde viajarás ahora?", flightIntro: "Compara vuelos y encuentra el viaje ideal para tus planes.", round: "Ida y vuelta", oneWay: "Solo ida", multi: "Varias ciudades", flightSearch: "Buscar vuelos", stayEyebrow: "Alójate en un lugar inolvidable", stayTitle: "Encuentra el lugar ideal.", stayIntro: "Busca hoteles, apartamentos, villas, cabañas y casas en un solo lugar.", staySearch: "Buscar alojamientos", searching: "Buscando..." },
  fr: { flights: "Vols", stays: "Hébergements", trip: "Créer un voyage", partners: "Devenir partenaire", account: "Mon compte", flightEyebrow: "Le monde vous attend", flightTitle: "Où partirez-vous ensuite ?", flightIntro: "Comparez les vols et trouvez le voyage qui vous convient.", round: "Aller-retour", oneWay: "Aller simple", multi: "Multi-destinations", flightSearch: "Rechercher des vols", stayEyebrow: "Séjournez dans un lieu mémorable", stayTitle: "Trouvez l’endroit idéal.", stayIntro: "Recherchez hôtels, appartements, villas, chalets et maisons au même endroit.", staySearch: "Rechercher un hébergement", searching: "Recherche..." },
  de: { flights: "Flüge", stays: "Unterkünfte", trip: "Reise planen", partners: "Partner werden", account: "Mein Konto", flightEyebrow: "Die Welt wartet", flightTitle: "Wohin geht deine nächste Reise?", flightIntro: "Vergleiche Flüge und finde die passende Reise.", round: "Hin- und Rückflug", oneWay: "Einfacher Flug", multi: "Mehrere Städte", flightSearch: "Flüge suchen", stayEyebrow: "Übernachte an einem besonderen Ort", stayTitle: "Finde den passenden Ort.", stayIntro: "Suche Hotels, Apartments, Villen, Hütten und Häuser an einem Ort.", staySearch: "Unterkünfte suchen", searching: "Suche läuft..." },
  pt: { flights: "Voos", stays: "Hospedagens", trip: "Planejar viagem", partners: "Seja nosso parceiro", account: "Minha conta", flightEyebrow: "O mundo espera por você", flightTitle: "Para onde você vai agora?", flightIntro: "Compare voos e encontre a viagem ideal para seus planos.", round: "Ida e volta", oneWay: "Só ida", multi: "Várias cidades", flightSearch: "Buscar voos", stayEyebrow: "Hospede-se em um lugar especial", stayTitle: "Encontre o lugar ideal.", stayIntro: "Busque hotéis, apartamentos, vilas, chalés e casas em um só lugar.", staySearch: "Buscar hospedagens", searching: "Buscando..." },
  ja: { flights: "航空券", stays: "宿泊施設", trip: "旅行を計画", partners: "パートナーになる", account: "マイアカウント", flightEyebrow: "世界が待っています", flightTitle: "次はどこへ行きますか？", flightIntro: "フライトを比較して、希望に合う旅を見つけましょう。", round: "往復", oneWay: "片道", multi: "複数都市", flightSearch: "フライトを検索", stayEyebrow: "思い出に残る場所に滞在", stayTitle: "ぴったりの場所を見つけましょう。", stayIntro: "ホテル、アパート、ヴィラ、キャビン、一軒家をまとめて検索。", staySearch: "宿泊施設を検索", searching: "検索中..." },
} as const;

const LocaleContext = createContext<{ locale: Locale; setLocale: (locale: Locale) => void }>({ locale: "en", setLocale: () => undefined });

export function LocaleProvider({ locale: initialLocale, children }: { locale: Locale; children: ReactNode }) {
  const [locale, setLocaleState] = useState(initialLocale);
  function setLocale(next: Locale) {
    setLocaleState(next);
    document.cookie = `roamora_locale=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.lang = next;
  }
  return <LocaleContext.Provider value={{ locale, setLocale }}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const { locale, setLocale } = useContext(LocaleContext);
  return { locale, setLocale, text: messages[locale] };
}

export function LanguageSelector() {
  const { locale, setLocale } = useLocale();
  return <label className="language-selector"><span className="sr-only">Language</span><select aria-label="Language" value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>{locales.map((code) => <option key={code} value={code}>{labels[code]}</option>)}</select></label>;
}
