import type { Metadata } from "next";
import CorporateTravelRequest from "../../components/CorporateTravelRequest";

export const metadata: Metadata = {
  title: "Corporate travel | Roamora",
  description: "Request corporate flight and stay planning support from Roamora.",
};

export default function CorporatePage() {
  return <CorporateTravelRequest />;
}
