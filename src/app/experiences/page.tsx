import type { Metadata } from "next";
import ExperiencesTransportGuide from "../../components/ExperiencesTransportGuide";

export const metadata: Metadata = {
  title: "Lisbon experiences and transport | Roamora",
  description: "Explore official Lisbon experience, transit, and train information.",
};

export default function ExperiencesPage() {
  return <ExperiencesTransportGuide />;
}
