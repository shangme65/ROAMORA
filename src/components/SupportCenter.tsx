"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import type {
  SupportCategory,
  SupportTicket,
  SupportTicketSummary,
} from "../types/support";
import { supportCategories } from "../lib/supportValidation";

type BookingOption = {
  id: string;
  stayName: string;
  checkIn: string;
};

type SupportCenterProps = {
  bookings: BookingOption[];
};

type SupportHours = { configured: boolean; timezone?: string; days?: number[]; opensAt?: string; closesAt?: string; isOpen?: boolean };

const categoryLabels: Record<SupportCategory, string> = {
  booking: "Booking",
  payment: "Payment",
  cancellation: "Cancellation",
  refund: "Refund",
  property: "Property",
  other: "Other",
};

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatStatus(value: string) {
  return value.replaceAll("_", " ");
}

export default function SupportCenter({ bookings }: SupportCenterProps) {
  const [tickets, setTickets] = useState<SupportTicketSummary[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket>();
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [supportHours, setSupportHours] = useState<SupportHours>();

  useEffect(() => {
    fetch("/api/support/hours", { cache: "no-store" })
      .then((response) => response.json())
      .then((result: SupportHours) => setSupportHours(result))
      .catch(() => setSupportHours({ configured: false }));
    fetch("/api/support/tickets")
      .then(async (response) => {
        const result = (await response.json()) as {
          tickets?: SupportTicketSummary[];
          error?: string;
        };
        if (!response.ok) throw new Error(result.error);
        setTickets(result.tickets ?? []);
      })
      .catch((loadError: unknown) => {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Support requests could not be loaded.",
        );
      })
      .finally(() => setIsLoading(false));
  }, []);

  async function openTicket(ticketId: string) {
    setError("");
    try {
      const response = await fetch(`/api/support/tickets/${ticketId}`);
      const result = (await response.json()) as {
        ticket?: SupportTicket;
        error?: string;
      };
      if (!response.ok || !result.ticket) {
        throw new Error(result.error ?? "Support request could not be loaded.");
      }
      setSelectedTicket(result.ticket);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Support requests could not be loaded.",
      );
    }
  }

  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      const response = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: formData.get("category"),
          subject: formData.get("subject"),
          bookingId: formData.get("bookingId") || undefined,
          message: formData.get("message"),
        }),
      });
      const result = (await response.json()) as {
        ticket?: SupportTicket;
        error?: string;
      };
      if (!response.ok || !result.ticket) {
        throw new Error(result.error ?? "Your support request could not be sent.");
      }
      const ticket = result.ticket;
      setTickets((current) => [
        ticket,
        ...current.filter((item) => item.id !== ticket.id),
      ]);
      setSelectedTicket(ticket);
      form.reset();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "The support service is unavailable.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTicket) return;
    setError("");
    setIsSubmitting(true);
    try {
      const response = await fetch(
        `/api/support/tickets/${selectedTicket.id}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: reply }),
        },
      );
      const result = (await response.json()) as {
        ticket?: SupportTicket;
        error?: string;
      };
      if (!response.ok || !result.ticket) {
        throw new Error(result.error ?? "Your reply could not be sent.");
      }
      const ticket = result.ticket;
      setSelectedTicket(ticket);
      setTickets((current) =>
        current.map((item) => (item.id === ticket.id ? ticket : item)),
      );
      setReply("");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "The support service is unavailable.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="account-section support-center">
      <div className="account-section-heading">
        <div>
          <p className="eyebrow">We’re here to help</p>
          <h2>Customer support</h2>
        </div>
        <Link className="support-staff-link" href="/support">
          Staff sign in
        </Link>
      </div>
      <p className="support-hours" role="status">
        {supportHours?.configured
          ? `Staffed hours: days ${supportHours.days?.join(", ")} · ${supportHours.opensAt}–${supportHours.closesAt} (${supportHours.timezone}). ${supportHours.isOpen ? "Support is currently open." : "Support is currently closed; you can still submit a request."}`
          : "Support requests are available anytime. Staffed response hours have not been published yet."}
      </p>

      <form className="support-new-form" onSubmit={createTicket}>
        <h3>Start a support request</h3>
        <div className="support-form-grid">
          <label>
            <span>Topic</span>
            <select name="category" defaultValue="booking" required>
              {supportCategories.map((category) => (
                <option value={category} key={category}>
                  {categoryLabels[category]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Related booking (optional)</span>
            <select name="bookingId" defaultValue="">
              <option value="">Not related to a booking</option>
              {bookings.map((booking) => (
                <option value={booking.id} key={booking.id}>
                  {booking.stayName} · {booking.checkIn}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <span>Subject</span>
          <input
            name="subject"
            minLength={5}
            maxLength={120}
            placeholder="What can we help with?"
            required
          />
        </label>
        <label>
          <span>Describe the issue</span>
          <textarea
            name="message"
            maxLength={4000}
            rows={4}
            placeholder="Include the details our support team should know."
            required
          />
        </label>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Sending..." : "Send support request"}
        </button>
      </form>

      {error && (
        <p className="support-error" role="alert">
          {error}
        </p>
      )}

      <div className="support-workspace">
        <section className="support-ticket-list" aria-label="Your support requests">
          <h3>Your requests</h3>
          {isLoading ? (
            <p>Loading support requests...</p>
          ) : tickets.length ? (
            tickets.map((ticket) => (
              <button
                className={`support-ticket-option${selectedTicket?.id === ticket.id ? " is-selected" : ""}`}
                type="button"
                key={ticket.id}
                onClick={() => openTicket(ticket.id)}
              >
                <span className="support-ticket-option-heading">
                  <strong>{ticket.subject}</strong>
                  <span className={`support-status status-${ticket.status}`}>
                    {formatStatus(ticket.status)}
                  </span>
                </span>
                <span>{categoryLabels[ticket.category]}</span>
                <span>{ticket.latestMessage?.body ?? "No messages yet."}</span>
              </button>
            ))
          ) : (
            <p>You haven’t contacted support yet.</p>
          )}
        </section>

        <section className="support-thread" aria-label="Support conversation">
          {selectedTicket ? (
            <>
              <div className="support-thread-heading">
                <div>
                  <p>{categoryLabels[selectedTicket.category]}</p>
                  <h3>{selectedTicket.subject}</h3>
                </div>
                <span
                  className={`support-status status-${selectedTicket.status}`}
                >
                  {formatStatus(selectedTicket.status)}
                </span>
              </div>
              {selectedTicket.bookingId && (
                <p className="support-booking-reference">
                  Booking reference: {selectedTicket.bookingId}
                </p>
              )}
              <div className="support-messages">
                {selectedTicket.messages.map((message) => (
                  <article
                    className={`support-message message-${message.authorType}`}
                    key={message.id}
                  >
                    <div>
                      <strong>{message.authorName}</strong>
                      <time dateTime={message.createdAt}>
                        {formatTimestamp(message.createdAt)}
                      </time>
                    </div>
                    <p>{message.body}</p>
                  </article>
                ))}
              </div>
              {selectedTicket.status === "resolved" ||
              selectedTicket.status === "closed" ? (
                <p className="support-closed-note">
                  This request is closed. Start a new request if you need more
                  help.
                </p>
              ) : (
                <form className="support-reply-form" onSubmit={sendReply}>
                  <label>
                    <span>Reply to support</span>
                    <textarea
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      maxLength={4000}
                      rows={3}
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={isSubmitting || !reply.trim()}
                  >
                    {isSubmitting ? "Sending..." : "Send reply"}
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="support-thread-empty">
              <h3>Choose a request</h3>
              <p>Select a support request to view its conversation.</p>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
