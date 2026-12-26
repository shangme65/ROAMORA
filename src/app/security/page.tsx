import type { Metadata } from "next";
import SecurityDashboard from "../../components/SecurityDashboard";

export const metadata: Metadata = {
  title: "Identity and fraud review | Roamora",
  description: "Review identity verification requests and fraud signals.",
};

export default function SecurityPage() {
  return <SecurityDashboard />;
}
