import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';

import { BABY_NAME_AI_SYSTEM_INSTRUCTION } from './babyNamePrompt';
import { entitlementGrantsAccess } from './entitlement';

const primaryModel = defineString('GEMINI_PRIMARY_MODEL', { default: 'gemini-3.5-flash-lite' });
const fallbackModel = defineString('GEMINI_FALLBACK_MODEL', { default: 'gemini-3.8-flash' });

type GeminiPayload = {
  candidates?: Array<{ finishReason?: string }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
  error?: { message?: string; status?: string };
};

const thinkingLevelFor = (model: string) => (model.includes('flash-lite') ? 'MINIMAL' : 'LOW');
const SAME_MODEL_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [900, 2200];

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const buildGeminiPayload = (contents: unknown[], model: string) =>
  JSON.stringify({
    system_instruction: {
      parts: [{ text: BABY_NAME_AI_SYSTEM_INSTRUCTION }],
    },
    contents,
    generationConfig: {
      temperature: 0.65,
      topP: 0.9,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: thinkingLevelFor(model) },
    },
  });

const geminiApiKey = defineSecret('GEMINI_API_KEY');

const isValidContents = (contents: unknown): contents is unknown[] =>
  Array.isArray(contents) && contents.length > 0 && contents.length <= 24;

const isRetryableStatus = (status: number) => status === 404 || status === 429 || status >= 500;
const isTransientStatus = (status: number) => status === 429 || status === 503;

/**
 * Signed-in app users call this instead of Gemini directly.
 * The API key stays in the function secret and is never sent to the app.
 * Model selection stays on the server: cheapest suitable model first, then fallback.
 */
export const generateAi = onRequest(
  { region: 'asia-south1', invoker: 'public', timeoutSeconds: 120, secrets: [geminiApiKey] },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: { message: 'Method not allowed.' } });
      return;
    }

    const bearer = /^Bearer (.+)$/.exec(req.get('Authorization') ?? '')?.[1];
    if (!bearer) {
      res.status(401).json({ error: { message: 'Please sign in to use AI.' } });
      return;
    }
    let uid = '';
    try {
      uid = (await getAuth().verifyIdToken(bearer)).uid;
    } catch {
      res.status(401).json({ error: { message: 'Please sign in to use AI.' } });
      return;
    }

    const entitlement = await getFirestore().collection('entitlements').doc(uid).get();
    if (!entitlementGrantsAccess(entitlement.data())) {
      res.status(403).json({ error: { message: 'Baby Name AI is a Pro feature.' } });
      return;
    }

    const { contents } = (req.body ?? {}) as { contents?: unknown };
    if (!isValidContents(contents)) {
      res.status(400).json({ error: { message: 'Invalid AI request.' } });
      return;
    }

    const models = [...new Set([primaryModel.value(), fallbackModel.value()].map(model => model.trim()))]
      .filter(model => /^gemini-[a-z0-9.-]+$/.test(model));
    const apiKey = geminiApiKey.value();
    let lastStatus = 503;

    for (const [index, model] of models.entries()) {
      for (let attempt = 1; attempt <= SAME_MODEL_ATTEMPTS; attempt += 1) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 70_000);
        try {
          const upstream = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: buildGeminiPayload(contents, model),
              signal: controller.signal,
            },
          );
          const data = await upstream.json().catch(() => null) as GeminiPayload | null;
          const finishReason = String(data?.candidates?.[0]?.finishReason || '').toUpperCase();
          const truncated = upstream.ok && finishReason.includes('MAX_TOKENS');

          if (upstream.ok && data && !truncated) {
            if (data.usageMetadata) {
              const { promptTokenCount, candidatesTokenCount, totalTokenCount } = data.usageMetadata;
              logger.info('Baby name chat token usage', { model, promptTokenCount, candidatesTokenCount, totalTokenCount });
            }
            res.status(upstream.status).json(data);
            return;
          }

          lastStatus = truncated ? 503 : (upstream.ok ? 502 : upstream.status);
          logger.warn('Gemini request failed', {
            model,
            status: lastStatus,
            attempt,
            modelAttempt: index + 1,
            finishReason: finishReason || undefined,
            upstreamStatus: data?.error?.status,
            upstreamMessage: String(data?.error?.message || '').slice(0, 180),
          });

          const canRetrySameModel = (truncated || isTransientStatus(lastStatus)) && attempt < SAME_MODEL_ATTEMPTS;
          if (canRetrySameModel) {
            await sleep(RETRY_DELAYS_MS[attempt - 1] ?? 2200);
            continue;
          }

          const canFallback = (truncated || isRetryableStatus(lastStatus)) && index + 1 < models.length;
          if (canFallback) {
            break;
          }

          res.status(lastStatus === 404 ? 502 : lastStatus).json({
            error: { message: 'The AI service could not complete the request.' },
          });
          return;
        } catch {
          // A timeout or connection failure can happen after Gemini accepted the request.
          // Avoid submitting another potentially billable request with an ambiguous outcome.
          logger.error('Gemini request interrupted', { model, attempt, modelAttempt: index + 1 });
          res.status(503).json({ error: { message: 'AI is temporarily unavailable.' } });
          return;
        } finally {
          clearTimeout(timeout);
        }
      }
    }

    logger.error('No valid Gemini models configured');
    res.status(lastStatus).json({ error: { message: 'AI is temporarily unavailable.' } });
  },
);
