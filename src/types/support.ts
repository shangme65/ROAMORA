export type SupportCategory =
  | "booking"
  | "payment"
  | "cancellation"
  | "refund"
  | "property"
  | "other";

export type SupportStatus =
  | "open"
  | "in_progress"
  | "waiting_on_traveler"
  | "resolved"
  | "closed";

export type SupportMessage = {
  id: string;
  authorType: "traveler" | "staff";
  authorName: string;
  body: string;
  createdAt: string;
};

export type SupportTicketSummary = {
  id: string;
  bookingId?: string;
  category: SupportCategory;
  subject: string;
  status: SupportStatus;
  createdAt: string;
  updatedAt: string;
  latestMessage?: {
    body: string;
    authorType: SupportMessage["authorType"];
    createdAt: string;
  };
  customerName?: string;
  customerEmail?: string;
};

export type SupportTicket = SupportTicketSummary & {
  messages: SupportMessage[];
};
