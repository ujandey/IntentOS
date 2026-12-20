import { useState } from "react";

export function Entry({ onSubmit }: { onSubmit: (name: string) => void }) {
  const [value, setValue] = useState("");
  const trimmed = value.trim();
  return (
    <main className="entry">
      <form
        className="entry-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed) onSubmit(trimmed.slice(0, 40));
        }}
      >
        <p className="kicker entry-kicker">Voice to spec, for coding agents</p>
        <h1 className="entry-title">intentos</h1>
        <p className="entry-sub">Say what you want built. Get a prompt your coding agent can act on, and see what it understood.</p>
        <label htmlFor="name" className="label">Your name</label>
        <input
          id="name"
          className="input"
          autoFocus
          autoComplete="nickname"
          maxLength={40}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Nickname on this device"
        />
        <button className="btn primary big" type="submit" disabled={!trimmed}>
          Start
        </button>
      </form>
    </main>
  );
}

