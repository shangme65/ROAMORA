"use client";

import { useEffect, useState } from "react";
import type { FlightLocation } from "../types/flights";

function formatLocation(location: FlightLocation) {
  return `${location.detailedName} (${location.code})`;
}

export default function AirportLocationInput({
  id,
  label,
  value,
  selectedLocation,
  onValueChange,
  onSelect,
}: {
  id: string;
  label: string;
  value: string;
  selectedLocation: FlightLocation | null;
  onValueChange: (value: string) => void;
  onSelect: (location: FlightLocation) => void;
}) {
  const [locations, setLocations] = useState<FlightLocation[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (
      value.trim().length < 2 ||
      (selectedLocation && value === formatLocation(selectedLocation))
    ) {
      setLocations([]);
      setIsLoading(false);
      setError("");
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsLoading(true);
      setError("");
      fetch(
        `/api/flights/locations?keyword=${encodeURIComponent(value.trim())}`,
        { signal: controller.signal, cache: "no-store" },
      )
        .then(async (response) => {
          const result = (await response.json()) as {
            locations?: FlightLocation[];
            error?: string;
          };
          if (!response.ok || !result.locations) {
            throw new Error(result.error ?? "Airport search is unavailable.");
          }
          setLocations(result.locations);
        })
        .catch((requestError) => {
          if (
            !(requestError instanceof Error && requestError.name === "AbortError")
          ) {
            setLocations([]);
            setError(
              requestError instanceof Error
                ? requestError.message
                : "Airport search is unavailable.",
            );
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsLoading(false);
        });
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, selectedLocation]);

  return (
    <div className="field location-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder="City or airport"
        autoComplete="off"
        aria-autocomplete="list"
        aria-controls={`${id}-suggestions`}
        aria-expanded={locations.length > 0}
      />
      {isLoading && <span className="location-hint">Searching locations…</span>}
      {error && <span className="location-error" role="status">{error}</span>}
      {locations.length > 0 && (
        <div
          className="location-suggestions"
          id={`${id}-suggestions`}
          role="listbox"
          aria-label={`${label} suggestions`}
        >
          {locations.map((location) => (
            <button
              type="button"
              key={`${location.subtype}-${location.code}`}
              onClick={() => {
                setLocations([]);
                onSelect(location);
              }}
            >
              <strong>{location.detailedName}</strong>
              <span>
                {location.subtype === "CITY" ? "City" : "Airport"} ·{" "}
                {location.code}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
