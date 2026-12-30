/**
 * Google Gemini configuration for Baby Name AI.
 * The API key lives only in the Cloud Function secret `GEMINI_API_KEY`.
 * The app calls `generateAi` with the signed-in user's Firebase token.
 */
export const GEMINI_PROXY_URL =
  'https://asia-south1-baby-name-finder-dd77d.cloudfunctions.net/generateAi';

// Compatibility hint for the backend-owned low-cost model.
export const GEMINI_LEGACY_MODEL = 'gemini-3.5-flash-lite';

export const isGeminiConfigured = () => GEMINI_PROXY_URL.length > 0;
