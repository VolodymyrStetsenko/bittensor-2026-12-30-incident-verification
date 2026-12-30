/** Replay is the default. Live mode re-queries public endpoints and does not rewrite the snapshot. */
export function readMode() {
  const mode = process.env.MODE || "replay";
  if (mode !== "replay" && mode !== "live") {
    throw new Error(`MODE must be replay or live, got ${mode}`);
  }
  return {
    mode,
    live: mode === "live",
    offline: mode === "replay" || process.env.OFFLINE === "1",
  };
}
