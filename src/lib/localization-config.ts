export const locales = ["en", "es", "fr", "de", "pt", "ja"] as const;

export type Locale = (typeof locales)[number];

export function isLocale(value: string | undefined): value is Locale {
  return locales.includes(value as Locale);
}
