"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import type {
  SupportStatus,
  SupportTicket,
  SupportTicketSummary,
} from "../types/support";
import { isSupportStatus, supportStatuses } from "../lib/supportValidation";

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ");
}

export default function SupportQueueDashboard() {
  const [staffKey, setStaffKey] = useState("");
  const [tickets, setTickets] = useState<SupportTicketSummary[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket>();
  const [selectedStatus, setSelectedStatus] = useState<SupportStatus>("open");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  async function loadQueue() {
    setError("");
    setIsLoading(true);
    try {
      const response = await fetch("/api/support/queue", {
        headers: { "x-support-key": staffKey },
      });
      const result = (await response.json()) as {
        tickets?: SupportTicketSummary[];
        error?: string;
      };
      if (!response.ok) throw new Error(result.error);
      setTickets(result.tickets ?? []);
    } catch (loadError) {
      setTickets([]);
      setSelectedTicket(undefined);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "The support queue could not be loaded.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function openTicket(ticketId: string) {
    setError("");
    try {
      const response = await fetch(`/api/support/queue/${ticketId}`, {
        headers: { "x-support-key": staffKey },
      });
      const result = (await response.json()) as {
        ticket?: SupportTicket;
        error?: string;
      };
      if (!response.ok || !result.ticket) {
        throw new Error(result.error ?? "Support request could not be loaded.");
      }
      setSelectedTicket(result.ticket);
      setSelectedStatus(result.ticket.status);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Support request could not be loaded.",
      );
    }
  }

  async function saveUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTicket) return;
    setError("");
    setIsSaving(true);
    try {
      const response = await fetch(
        `/api/support/queue/${selectedTicket.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-support-key": staffKey,
          },
          body: JSON.stringify({
            status: selectedStatus,
            message: reply.trim() || undefined,
          }),
        },
      );
      const result = (await response.json()) as {
        ticket?: SupportTicket;
        error?: string;
      };
      if (!response.ok || !result.ticket) {
        throw new Error(result.error ?? "The support request could not be updated.");
      }
      const ticket = result.ticket;
      setSelectedTicket(ticket);
      setSelectedStatus(ticket.status);
      setReply("");
      setTickets((current) =>
        current.map((item) => (item.id === ticket.id ? ticket : item)),
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "The support service is unavailable.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Roamora home">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <nav aria-label="Support navigation">
          <Link href="/stays">Stays</Link>
          <Link href="/moderation">Review moderation</Link>
          <Link href="/inventory/manage">Stay inventory</Link>
          <Link href="/partners/review">Partner applications</Link>
          <span>Support queue</span>
        </nav>
        <span className="secure-label">Staff access</span>
      </header>

      <main className="support-page">
        <section className="support-page-heading">
          <p className="eyebrow">Traveler care</p>
          <h1>Support queue</h1>
          <p>Review traveler requests, reply, and keep each case up to date.</p>
        </section>

        <form
          className="support-key-panel"
          onSubmit={(event) => {
            event.preventDefault();
            void loadQueue();
          }}
        >
          <label>
            <span>Support staff key</span>
            <input
              type="password"
              value={staffKey}
              onChange={(event) => setStaffKey(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <button type="submit" disabled={isLoading}>
            {isLoading ? "Loading..." : "Load support queue"}
          </button>
        </form>
        {error && (
          <p className="support-error" role="alert">
            {error}
          </p>
        )}

        <div className="support-queue-layout">
          <section className="support-queue-list" aria-label="Support requests">
            <h2>Requests</h2>
            {tickets.length ? (
              tickets.map((ticket) => (
                <button
                  type="button"
                  className={`support-ticket-option${selectedTicket?.id === ticket.id ? " is-selected" : ""}`}
                  key={ticket.id}
                  onClick={() => openTicket(ticket.id)}
                >
                  <span className="support-ticket-option-heading">
                    <strong>{ticket.subject}</strong>
                    <span className={`support-status status-${ticket.status}`}>
                      {formatLabel(ticket.status)}
                    </span>
                  </span>
                  <span>
                    {ticket.customerName} · {ticket.customerEmail}
                  </span>
                  <span>{ticket.latestMessage?.body ?? "No messages"}</span>
                </button>
              ))
            ) : (
              <p>
                {isLoading
                  ? "Loading requests..."
                    : "Load the queue to see traveler support requests."}
              </p>
            )}
          </section>

          <section className="support-thread support-staff-thread">
            {selectedTicket ? (
              <>
                <div className="support-thread-heading">
                  <div>
                    <p>
                      {selectedTicket.customerName} ·{" "}
                      {selectedTicket.customerEmail}
                    </p>
                    <h2>{selectedTicket.subject}</h2>
                  </div>
                  <span
                    className={`support-status status-${selectedTicket.status}`}
                  >
                    {formatLabel(selectedTicket.status)}
                  </span>
                </div>
                <p className="support-booking-reference">
                  {formatLabel(selectedTicket.category)}
                  {selectedTicket.bookingId
                    ? ` · Booking ${selectedTicket.bookingId}`
                    : " · No booking attached"}
                </p>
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
                <form className="support-reply-form" onSubmit={saveUpdate}>
                  <label>
                    <span>Request status</span>
                    <select
                      value={selectedStatus}
                      onChange={(event) => {
                        if (isSupportStatus(event.target.value)) {
                          setSelectedStatus(event.target.value);
                        }
                      }}
                    >
                      {supportStatuses.map((status) => (
                        <option value={status} key={status}>
                          {formatLabel(status)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Reply to traveler (optional)</span>
                    <textarea
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      maxLength={4000}
                      rows={4}
                    />
                  </label>
                  <button type="submit" disabled={isSaving}>
                    {isSaving ? "Saving..." : "Save status and reply"}
                  </button>
                </form>
              </>
            ) : (
              <div className="support-thread-empty">
                <h2>Select a request</h2>
                <p>Choose a traveler request to review its conversation.</p>
              </div>
            )}
          </section>
        </div>
      </main>

      <footer>
        <Link className="brand footer-brand" href="/">
          <span className="brand-mark">R</span>
          <span>ROAMORA</span>
        </Link>
        <p>Travel well. Travel with confidence.</p>
        <p>© 2026 Roamora</p>
      </footer>
    </>
  );
}
