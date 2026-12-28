import type { Metadata } from "next";
import TravelDocumentsGuide from "../../components/TravelDocumentsGuide";

export const metadata: Metadata = {
  title: "Visa and travel documents | Roamora",
  description: "Find official visa, entry, and passport guidance before your trip.",
};

export default function TravelDocumentsPage() {
  return <TravelDocumentsGuide />;
}
