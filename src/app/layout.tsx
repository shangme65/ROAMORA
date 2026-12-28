import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { LocaleProvider } from "../lib/localization";
import { isLocale } from "../lib/localization-config";
import "./globals.css";

export const metadata: Metadata = {
  title: "Roamora | Flights & stays",
  description:
    "Roamora helps travelers search and compare flights and stays.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const localeCookie = (await cookies()).get("roamora_locale")?.value;
  const locale = isLocale(localeCookie) ? localeCookie : "en";
  return (
    <html lang={locale}>
      <body><LocaleProvider locale={locale}>{children}</LocaleProvider></body>
    </html>
  );
}
