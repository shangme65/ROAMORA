import type { Metadata } from "next";
import TravelProtectionGuide from "../../components/TravelProtectionGuide";

export const metadata: Metadata = {
  title: "Travel protection checklist | Roamora",
  description: "Review travel insurance topics and official European health coverage information.",
};

export default function TravelProtectionPage() {
  return <TravelProtectionGuide />;
}
