/**
 * Parse Baby Name AI replies into a display-friendly structure.
 * Accepts JSON from the Cloud Function, or falls back to readable plain text.
 */

const asText = value => String(value || '').trim();

const PLACEHOLDER_TEXT =
  /^(n\/?a|none|null|unknown|undefined|-+|meaning coming soon\.?|coming soon\.?)$/i;

const asMeaningfulText = value => {
  const text = asText(value);
  if (!text || PLACEHOLDER_TEXT.test(text)) {
    return '';
  }
  return text;
};

const firstMeaningful = (...values) => {
  for (const value of values) {
    const text = asMeaningfulText(value);
    if (text) {
      return text;
    }
  }
  return '';
};

const normalizeGender = value => {
  const gender = asText(value).toLowerCase();
  if (gender === 'boy' || gender === 'girl' || gender === 'unisex') {
    return gender;
  }
  return 'unknown';
};

const extractJsonObject = raw => {
  const text = asText(raw);
  if (!text) {
    return null;
  }

  const unfenced = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(unfenced);
  } catch (_) {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(unfenced.slice(start, end + 1));
      } catch (_) {
        return null;
      }
    }
    return null;
  }
};

export const sanitizeAssistantText = raw => {
  let text = String(raw || '');

  text = text.replace(/```[\s\S]*?```/g, block =>
    block.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, ''),
  );

  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/\*\*\*(.*?)\*\*\*/g, '$1');
  text = text.replace(/\*\*(.*?)\*\*/g, '$1');
  text = text.replace(/__(.*?)__/g, '$1');
  text = text.replace(/~~(.*?)~~/g, '$1');
  text = text.replace(/(^|[^\w])\*(.*?)\*(?=[^\w]|$)/g, '$1$2');
  text = text.replace(/(^|[^\w])_(.*?)_(?=[^\w]|$)/g, '$1$2');
  text = text.replace(/`([^`]+)`/g, '$1');
  text = text.replace(/^\s*[-*•]\s+/gm, '');
  text = text.replace(/\*{1,}/g, '');
  text = text.replace(/_{3,}/g, '');
  text = text.replace(/[ \t]+\n/g, '\n');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
};

const normalizeName = item => {
  if (!item || typeof item !== 'object') {
    return null;
  }
  const name = asText(item.name);
  if (!name) {
    return null;
  }
  return {
    name,
    meaning: firstMeaningful(
      item.meaning,
      item.Meaning,
      item.definition,
      item.meaningText,
      item.nameMeaning,
    ),
    origin: firstMeaningful(item.origin, item.Origin, item.culture),
    pronunciation: firstMeaningful(
      item.pronunciation,
      item.Pronunciation,
      item.phonetic,
      item.syllables,
    ),
    gender: normalizeGender(item.gender),
    note: asMeaningfulText(item.note),
  };
};

export const formatAssistantPlainText = payload => {
  if (!payload) {
    return '';
  }
  const lines = [];
  if (payload.intro) {
    lines.push(payload.intro);
  }
  (payload.names || []).forEach((item, index) => {
    const meaning = item.meaning ? ` — ${item.meaning}` : '';
    lines.push(`${index + 1}. ${item.name}${meaning}`);
  });
  if (payload.closing) {
    lines.push(payload.closing);
  }
  if (payload.followUp) {
    lines.push(payload.followUp);
  }
  return lines.join('\n\n').trim();
};

export const extractNameRequestConstraints = text => {
  const source = String(text || '');
  const lower = source.toLowerCase();
  const letterMatch =
    lower.match(
      /(?:start(?:s|ing)? with|begin(?:s|ning)? with|starting letter)\s+([a-z])\b/,
    ) || lower.match(/\bletter\s+([a-z])\b/);
  let gender = '';
  if (/\bgirls?\b/.test(lower)) {
    gender = 'girl';
  } else if (/\bboys?\b/.test(lower)) {
    gender = 'boy';
  } else if (/\bunisex\b/.test(lower)) {
    gender = 'unisex';
  }
  return {
    startWith: letterMatch ? letterMatch[1].toLowerCase() : '',
    gender,
  };
};

export const applyNameRequestConstraints = (parsed, userText) => {
  const names = parsed?.structured?.names;
  if (!Array.isArray(names) || !names.length) {
    return parsed;
  }

  const {startWith, gender} = extractNameRequestConstraints(userText);
  if (!startWith && !gender) {
    return parsed;
  }

  const filtered = names.filter(item => {
    const name = String(item?.name || '')
      .trim()
      .toLowerCase();
    if (startWith && !name.startsWith(startWith)) {
      return false;
    }
    if (gender && item.gender && item.gender !== 'unknown' && item.gender !== gender) {
      return false;
    }
    return true;
  });

  if (!filtered.length || filtered.length === names.length) {
    return parsed;
  }

  const structured = {
    ...parsed.structured,
    names: filtered,
  };
  return {
    ...parsed,
    structured,
    content: formatAssistantPlainText(structured) || parsed.content,
  };
};

export const parseAssistantReply = raw => {
  const parsed = extractJsonObject(raw);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const names = Array.isArray(parsed.names)
      ? parsed.names.map(normalizeName).filter(Boolean)
      : [];
    const payload = {
      intro: asText(parsed.intro),
      names,
      closing: asText(parsed.closing),
      followUp: asText(parsed.followUp),
    };
    const content = formatAssistantPlainText(payload);
    if (content) {
      return {content, structured: payload};
    }
  }

  const content = sanitizeAssistantText(raw);
  return {
    content,
    structured: {
      intro: content,
      names: [],
      closing: '',
      followUp: '',
    },
  };
};
