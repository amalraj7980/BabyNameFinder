# Baby Name AI (Gemini)

Gemini-powered Baby Name Assistant for BabyNamesTogether. Reachable from Preferences.

## Overview

- Screen: `src/screens/home/AiAssistant.js`
- Route: `AiAssistant` (Preferences stack in `src/routes/MainTabs.js`)
- Preferences entry: **Baby Name AI**
- Service: `src/services/gemini/babyNameAi.service.js`
- Reply parser: `src/services/gemini/babyNameAiParse.js`
- Client config: `src/config/gemini.js`
- Cloud Function: `functions/src/geminiProxy.ts`

The assistant only answers baby-name questions. Unrelated topics are politely redirected.

## Security

The Gemini API key is **not** stored in the app, `.env`, or Metro bundle.

```text
React Native → Firebase Auth ID token → Cloud Function `generateAi` → Gemini
```

- Secret name: `GEMINI_API_KEY`
- Region: `asia-south1`
- Project: `baby-name-finder-dd77d`
- Unauthenticated requests are rejected with HTTP 401
- Signed-in accounts and anonymous guest sessions both send a Firebase ID token

Use the same authorised Gemini key already configured for CareerMate AI, stored as a Firebase secret in the Baby Name Finder project. Never paste the key into source files, docs, or the client.

## Model selection

The Cloud Function owns model choice, matching CareerMate AI:

1. `GEMINI_PRIMARY_MODEL` default: `gemini-3.5-flash-lite` (low-cost)
2. `GEMINI_FALLBACK_MODEL` default: `gemini-3.8-flash`

Retryable errors (404 / 429 / 5xx) move to the fallback model. Temporary 429 / 503 demand spikes are retried on the same model before falling back. Flash-Lite uses minimal thinking; the fallback uses low thinking so replies stay fast and inexpensive. Suggestion replies keep names that match the requested starting letter and gender.

## Chat architecture

1. User sends a message (or taps a starter prompt).
2. UI appends a `{ id, role: 'user', content, createdAt }` message.
3. `sendBabyNameChatMessage({ messages })` sends conversation turns to `generateAi` with the signed-in user's Firebase token.
4. The function injects the baby-name system instruction and asks Gemini for structured JSON.
5. The app renders intro text, name cards with meaning/origin/pronunciation, a play control for each name, and a follow-up chip. Empty meaning is omitted rather than shown as placeholder text.
6. Session history stays in component state while the screen is mounted.

## Deploy

```bash
cd functions && npm install && npm run build
npx firebase-tools functions:secrets:set GEMINI_API_KEY --project baby-name-finder-dd77d
npx firebase-tools deploy --only functions --project baby-name-finder-dd77d
```

## How to test

1. Open **Preferences → Baby Name AI** as a signed-in user or guest.
2. Try name suggestions, meaning questions, and an off-topic prompt.
3. Confirm Discover / search / filters / favorites / auth / partner / IAP still work.
