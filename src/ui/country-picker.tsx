// R6 (18 Dec 2026): the searchable country list, written fresh (Start a porch, Manage → Country, the
// public page). Type a few letters, tap the country; Enter takes the first match.

import { useId, useState } from "react";
import { findCountries } from "@/lib/porch/countries";

export function CountryPicker({ value, onChange, label = "Country" }: { value: string; onChange: (country: string) => void; label?: string }) {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const id = useId();
  const matches = findCountries(typed);

  if (value && !open) {
    return (
      <div className="pp-field">
        <span className="ui-label">{label}</span>
        <span className="ui-field ui-country-chosen">
          <span className="ui-country-name">{value}</span>
          <button
            type="button"
            className="pp-link"
            onClick={() => {
              setTyped("");
              setOpen(true);
            }}
          >
            Change
          </button>
        </span>
      </div>
    );
  }

  return (
    <div className="pp-field">
      <label className="ui-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="ui-field"
        value={typed}
        placeholder="Type a few letters, e.g. Ugan"
        autoComplete="off"
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls={`${id}-list`}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && matches[0]) {
            event.preventDefault();
            onChange(matches[0]);
            setOpen(false);
          }
        }}
      />
      {typed.trim() ? (
        <div id={`${id}-list`} role="listbox" className="ui-card ui-country-list">
          {matches.length ? (
            matches.map((country) => (
              <button
                key={country}
                type="button"
                role="option"
                aria-selected={country === value}
                className="ui-country-option"
                onClick={() => {
                  onChange(country);
                  setOpen(false);
                }}
              >
                {country}
              </button>
            ))
          ) : (
            <p className="pp-quiet ui-country-none">No country by that name.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
