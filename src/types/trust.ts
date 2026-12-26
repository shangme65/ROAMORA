export type IdentityStatus = "pending" | "verified" | "rejected";

export type IdentityVerification = {
  accountId: string;
  documentType: string;
  countryCode: string;
  documentLastFour: string;
  status: IdentityStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewerNotes?: string;
};

export type FraudDecision = "allow" | "review" | "block";
export type FraudStatus = "pending" | "resolved" | "dismissed";

export type FraudSignal = {
  id: string;
  bookingId?: string;
  accountId?: string;
  score: number;
  level: "low" | "medium" | "high";
  reasons: string[];
  decision: FraudDecision;
  status: FraudStatus;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
  reviewedAt?: string;
};
