// The browser always uses /api (the Vite dev proxy or the deploy's proxy rule). Server-side
// code has no origin, so it reaches the API through the internal URL (PRD 2.6).
export function serverApiUrl(): string {
  const url = process.env.API_INTERNAL_URL;
  if (url) return url;
  // No quiet fallback outside dev: a deploy without the var must fail loudly.
  if (import.meta.env.DEV) return "http://localhost:8787/api";
  throw new Error("API_INTERNAL_URL is not set (the server-side URL of the API, ending in /api)");
}
