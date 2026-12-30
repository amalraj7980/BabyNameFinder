/**
 * Baby Name AI — chat service.
 * Calls the authenticated Cloud Function proxy. The Gemini API key never
 * leaves Firebase Secrets / the function runtime.
 */
import NetInfo from '@react-native-community/netinfo';
import {GEMINI_PROXY_URL, isGeminiConfigured} from '../../config/gemini';
import {getCurrentUser} from '../../firebase/auth';
import {ensureFirebaseSession} from '../auth.service';
import {fetchAllBabyNames} from '../babyNames.service';
import {
  parseAssistantReply,
  sanitizeAssistantText,
  formatAssistantPlainText,
  applyNameRequestConstraints,
} from './babyNameAiParse';

const MAX_HISTORY_TURNS = 16;
const REQUEST_TIMEOUT_MS = 115000;

const createMessageId = () =>
  `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

/**
 * Map UI chat messages → Gemini contents (roles: user | model).
 */
export const toGeminiContents = (messages = []) => {
  const trimmed = messages
    .filter(
      m =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        String(m.content || '').trim(),
    )
    .slice(-MAX_HISTORY_TURNS);

  return trimmed.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{text: String(m.content).trim()}],
  }));
};

export const getBabyNameAiErrorMessage = error => {
  const msg = error instanceof Error ? error.message : String(error || '');
  const lower = msg.toLowerCase();
  const status = error && typeof error.status === 'number' ? error.status : 0;

  if (
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('internet') ||
    lower.includes('failed to fetch') ||
    lower.includes('timeout') ||
    lower.includes('could not reach')
  ) {
    return 'Please check your internet connection and try again.';
  }
  if (status === 401 || lower.includes('sign in')) {
    return 'Please sign in to use AI.';
  }
  if (status === 403 || lower.includes('pro feature')) {
    return 'Baby Name AI is a Pro feature. Unlock Pro to continue.';
  }
  if (lower.includes('not configured') || lower.includes('missing')) {
    return 'AI is not available right now. Please try again later.';
  }
  if (status === 429 || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return 'Sorry, I couldn\'t generate a response right now. Please try again in a moment.';
  }
  if (status === 503 || lower.includes('temporarily unavailable')) {
    return 'AI is temporarily unavailable. Please try again shortly.';
  }
  if (lower.includes('safety') || lower.includes('blocked')) {
    return 'Sorry, I couldn\'t generate a response for that request. Try asking about baby names another way.';
  }
  if (lower.includes('empty response')) {
    return 'Sorry, I couldn\'t generate a response right now. Please try again.';
  }
  return 'Sorry, I couldn\'t generate a response right now. Please try again.';
};

class BabyNameAiHttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fetchWithTimeout = async (url, options, timeoutMs = REQUEST_TIMEOUT_MS) => {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => {
    try {
      controller?.abort();
    } catch (_) {
      // ignore
    }
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller?.signal,
    });
    return response;
  } catch (e) {
    if (e?.name === 'AbortError') {
      throw new Error('Request timeout');
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

async function callProxy(contents) {
  await ensureFirebaseSession();
  const user = getCurrentUser();
  if (!user) {
    throw new BabyNameAiHttpError(401, 'Please sign in to use AI.');
  }

  const idToken = await user.getIdToken();
  const response = await fetchWithTimeout(GEMINI_PROXY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({contents}),
  });

  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    throw new Error(`${response.status} Invalid response`);
  }

  if (!response.ok || data?.error) {
    throw new BabyNameAiHttpError(
      response.status,
      data?.error?.message || `${response.status}`.trim(),
    );
  }

  const candidate = data?.candidates?.[0];
  const finishReason = String(candidate?.finishReason || '').toUpperCase();
  if (finishReason.includes('SAFETY') || finishReason.includes('BLOCK')) {
    throw new Error('Response blocked by safety filters');
  }
  if (finishReason.includes('MAX_TOKENS')) {
    throw new BabyNameAiHttpError(503, 'AI is temporarily unavailable.');
  }

  const text =
    candidate?.content?.parts
      ?.filter(part => !part.thought)
      .map(p => p.text || '')
      .join('') || '';
  if (!String(text).trim()) {
    throw new Error('Empty response from Gemini');
  }
  return parseAssistantReply(text);
}

const catalogMeaning = value => {
  const text = String(value || '').trim();
  if (!text || /meaning coming soon/i.test(text)) {
    return '';
  }
  return text;
};

async function enrichNamesFromCatalog(parsed) {
  const names = parsed?.structured?.names;
  if (!Array.isArray(names) || !names.length) {
    return parsed;
  }

  const needsLookup = names.some(
    item => !item.meaning || !item.origin || !item.pronunciation,
  );
  if (!needsLookup) {
    return parsed;
  }

  let catalog = [];
  try {
    catalog = await fetchAllBabyNames();
  } catch (_) {
    return parsed;
  }
  if (!catalog.length) {
    return parsed;
  }

  const byName = new Map();
  catalog.forEach(entry => {
    const key = String(entry?.name || '')
      .trim()
      .toLowerCase();
    if (key && !byName.has(key)) {
      byName.set(key, entry);
    }
  });

  const enrichedNames = names.map(item => {
    const match = byName.get(String(item.name || '').trim().toLowerCase());
    if (!match) {
      return item;
    }
    return {
      ...item,
      meaning: item.meaning || catalogMeaning(match.meaning),
      origin: item.origin || catalogMeaning(match.origin),
      pronunciation:
        item.pronunciation ||
        catalogMeaning(match.syllables) ||
        catalogMeaning(match.pronunciation),
    };
  });

  const structured = {
    ...parsed.structured,
    names: enrichedNames,
  };
  return {
    ...parsed,
    structured,
    content: formatAssistantPlainText(structured) || parsed.content,
  };
}

/**
 * Send multi-turn chat history and return an assistant message object.
 * @param {{messages: Array<{role:string, content:string}>}} params
 */
export async function sendBabyNameChatMessage({messages} = {}) {
  const net = await NetInfo.fetch();
  if (net && net.isConnected === false) {
    throw new Error('No internet connection');
  }

  if (!isGeminiConfigured()) {
    throw new Error('AI is not configured');
  }

  const contents = toGeminiContents(messages);
  if (!contents.length) {
    throw new Error('Cannot generate content from an empty prompt.');
  }

  const latestUserText = [...contents]
    .reverse()
    .find(turn => turn.role === 'user')?.parts?.[0]?.text;

  let parsed;
  try {
    parsed = await callProxy(contents);
  } catch (error) {
    const status = error && typeof error.status === 'number' ? error.status : 0;
    if (status === 429 || status === 503) {
      await new Promise(resolve => setTimeout(resolve, 1800));
      parsed = await callProxy(contents);
    } else {
      throw error;
    }
  }

  parsed = applyNameRequestConstraints(
    await enrichNamesFromCatalog(parsed),
    latestUserText,
  );
  return {
    id: createMessageId(),
    role: 'assistant',
    content: parsed.content,
    structured: parsed.structured,
    createdAt: new Date().toISOString(),
  };
}

export const createChatMessage = (role, content) => ({
  id: createMessageId(),
  role,
  content: String(content || '').trim(),
  createdAt: new Date().toISOString(),
});

export {
  sanitizeAssistantText,
  parseAssistantReply,
  applyNameRequestConstraints,
};

export default {
  sendBabyNameChatMessage,
  getBabyNameAiErrorMessage,
  createChatMessage,
  toGeminiContents,
  sanitizeAssistantText,
  parseAssistantReply,
};
