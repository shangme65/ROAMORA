import type { Metadata } from "next";
import AuditDashboard from "../../components/AuditDashboard";

export const metadata: Metadata = {
  title: "Audit and reconciliation | Roamora",
  description: "Review operational audit events and booking exceptions.",
};

export default function AuditPage() {
  return <AuditDashboard />;
}
