/**
 * Serendipity | StoryWeaver — Live Model Discovery
 *
 * Queries each provider's model-catalogue endpoint so the model picker always
 * reflects what is actually available (new models show up without a release).
 * Provider response shapes differ, so parsing is centralised here and every
 * failure degrades gracefully to the curated fallback list in constants.js.
 *
 * All of this runs client-side with the user's own key (BYOK), matching the
 * existing direct-to-provider chat requests in llmStore.
 */
import { LLM_PROVIDERS, PUBLIC_DISCOVERY_PROVIDERS } from '../lib/constants';

/** IndexedDB settings key used to cache catalogues between sessions. */
export const MODEL_CATALOG_KEY = 'modelCatalog';

/**
 * Resolve the URL used to list models for a provider.
 * Custom OpenAI-compatible endpoints derive /models from the chat base URL.
 */
export function resolveModelsUrl(providerKey, baseUrl) {
  const def = LLM_PROVIDERS.find(p => p.key === providerKey);
  if (def?.modelsUrl) return def.modelsUrl;

  if (providerKey === 'custom' && baseUrl) {
    let url = String(baseUrl).trim().replace(/\/+$/, '');
    if (/\/chat\/completions$/.test(url)) {
      url = url.replace(/\/chat\/completions$/, '/models');
    } else if (/\/completions$/.test(url)) {
      url = url.replace(/\/completions$/, '/models');
    } else {
      url = `${url}/models`;
    }
    return url;
  }
  return null;
}

/** Auth headers differ per provider; local providers send none. */
export function buildDiscoveryHeaders(providerKey, apiKey) {
  const headers = { Accept: 'application/json' };
  if (!apiKey) return headers;

  switch (providerKey) {
    case 'anthropic':
      headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';
      // Required for direct browser access (BYOK in a client-side PWA).
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
      break;
    case 'google':
      headers['x-goog-api-key'] = apiKey;
      break;
    default:
      headers['Authorization'] = `Bearer ${apiKey}`;
  }
  return headers;
}

/**
 * Normalise the various provider response shapes into a flat list of model IDs.
 * Handles OpenAI/Anthropic/Hugging Face `{data:[{id}]}`, Google
 * `{models:[{name:'models/x'}]}`, Ollama `{models:[{name}]}` and plain arrays.
 */
export function parseModelIds(providerKey, payload) {
  let raw = [];
  if (Array.isArray(payload)) {
    raw = payload;
  } else if (Array.isArray(payload?.data)) {
    raw = payload.data;
  } else if (Array.isArray(payload?.models)) {
    raw = payload.models;
  } else if (Array.isArray(payload?.model_names)) {
    raw = payload.model_names;
  }

  const ids = raw.map((item) => {
    if (typeof item === 'string') return item;
    if (!item || typeof item !== 'object') return null;
    let id = item.id || item.name || item.model || item.model_name || item.slug;
    if (typeof id !== 'string') return null;
    // Google prefixes IDs with "models/"; HF/Ollama IDs are already qualified.
    if (providerKey === 'google' && id.startsWith('models/')) id = id.slice(7);
    return id.trim() || null;
  });

  return [...new Set(ids.filter(Boolean))];
}

/** Whether discovery can be attempted without a stored API key. */
export function canDiscoverWithoutKey(providerKey) {
  return PUBLIC_DISCOVERY_PROVIDERS.includes(providerKey);
}

/**
 * Fetch and parse a provider's live model list.
 * Returns string[]; throws on network/HTTP errors so the caller can fall back.
 */
export async function fetchModels({ providerKey, apiKey, baseUrl, signal }) {
  const url = resolveModelsUrl(providerKey, baseUrl);
  if (!url) throw new Error('No model catalogue endpoint for this provider.');

  const response = await fetch(url, {
    method: 'GET',
    headers: buildDiscoveryHeaders(providerKey, apiKey),
    signal,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData?.error?.message || `HTTP ${response.status}`);
  }

  const payload = await response.json();
  return parseModelIds(providerKey, payload);
}
