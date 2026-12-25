import type { Metadata } from "next";
import AuthPanel from "../../components/AuthPanel";

export const metadata: Metadata = {
  title: "Traveler account | Roamora",
  description: "Sign in or create a Roamora traveler account.",
};

export default function LoginPage() {
  return <AuthPanel />;
}
