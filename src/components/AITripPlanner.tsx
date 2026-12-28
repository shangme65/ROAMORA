"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

const interestOptions = ["Food", "History", "Art", "Nature", "Architecture", "Museums", "Nightlife", "Family activities"];

export default function AITripPlanner() {
  const [plan, setPlan] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPlan("");
    setError("");
    setIsLoading(true);
    try {
      const response = await fetch("/api/trips/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          destination: data.get("destination"),
          days: Number(data.get("days")),
          budget: data.get("budget"),
          pace: data.get("pace"),
          interests: data.getAll("interests"),
        }),
      });
      const result = await response.json();
      if (!response.ok || typeof result.plan !== "string") throw new Error(result.error ?? "The plan could not be created.");
      setPlan(result.plan);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The planner is temporarily unavailable.");
    } finally {
      setIsLoading(false);
    }
  }

  return <main className="ai-planner-page">
    <section className="ai-planner-intro"><p className="eyebrow">Personalized trip planning</p><h1>Build a draft itinerary</h1><p>Share your destination and preferences for an AI-generated day-by-day starting point. Check current opening hours, prices, and transport with the venue or operator before you go.</p></section>
    <div className="ai-planner-layout">
      <form className="ai-planner-form" onSubmit={(event) => void submit(event)}>
        <label>Destination<input name="destination" minLength={2} maxLength={80} placeholder="Lisbon, Portugal" required /></label>
        <label>Trip length<select name="days" defaultValue="3">{Array.from({ length: 10 }, (_, index) => <option value={index + 1} key={index + 1}>{index + 1} day{index === 0 ? "" : "s"}</option>)}</select></label>
        <label>Budget<select name="budget" defaultValue="moderate"><option value="budget">Budget-conscious</option><option value="moderate">Moderate</option><option value="premium">Premium</option></select></label>
        <label>Pace<select name="pace" defaultValue="balanced"><option value="relaxed">Relaxed</option><option value="balanced">Balanced</option><option value="active">Active</option></select></label>
        <fieldset><legend>Interests</legend>{interestOptions.map((interest) => <label className="ai-interest" key={interest}><input type="checkbox" name="interests" value={interest} />{interest}</label>)}</fieldset>
        <p className="ai-planner-disclosure">Your destination and preferences are sent to OpenAI to generate the itinerary. Roamora does not send your account details.</p>
        <button type="submit" disabled={isLoading}>{isLoading ? "Creating your plan…" : "Create itinerary"}</button>
        {error && <p role="alert">{error}</p>}
      </form>
      <section className="ai-plan-result" aria-live="polite"><h2>Your itinerary</h2>{plan ? <pre>{plan}</pre> : <p>Your generated plan will appear here.</p>}</section>
    </div>
    <p className="ai-planner-note">AI-generated suggestions may be incomplete or out of date. This planner does not book flights, stays, or activities. <Link href="/experiences">Browse local experiences and transport guidance</Link>.</p>
  </main>;
}
