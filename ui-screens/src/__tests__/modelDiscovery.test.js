/**
 * Tests for live model discovery: URL resolution, response parsing and
 * provider-specific auth headers. Pure functions only — no network calls.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseModelIds,
  resolveModelsUrl,
  buildDiscoveryHeaders,
  canDiscoverWithoutKey,
  fetchModels,
} from '../services/modelDiscovery';
import { LLM_PROVIDERS } from '../lib/constants';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('provider registry', () => {
  it('registers Hugging Face with a live catalogue endpoint', () => {
    const hf = LLM_PROVIDERS.find(p => p.key === 'huggingface');
    expect(hf).toBeTruthy();
    expect(hf.modelsUrl).toBe('https://router.huggingface.co/v1/models');
    expect(hf.defaultBaseUrl).toBe('https://router.huggingface.co/v1/chat/completions');
    expect(canDiscoverWithoutKey('huggingface')).toBe(true);
    expect(canDiscoverWithoutKey('anthropic')).toBe(false);
  });
});

describe('resolveModelsUrl', () => {
  it('uses the provider-declared catalogue URL', () => {
    expect(resolveModelsUrl('anthropic')).toBe('https://api.anthropic.com/v1/models');
    expect(resolveModelsUrl('openrouter')).toBe('https://openrouter.ai/api/v1/models');
  });

  it('derives /models from a custom chat base URL', () => {
    expect(resolveModelsUrl('custom', 'https://my.endpoint.example/v1/chat/completions'))
      .toBe('https://my.endpoint.example/v1/models');
    expect(resolveModelsUrl('custom', 'https://my.endpoint.example/v1/'))
      .toBe('https://my.endpoint.example/v1/models');
    expect(resolveModelsUrl('custom', '')).toBeNull();
  });
});

describe('parseModelIds', () => {
  it('parses OpenAI / Anthropic / Hugging Face style responses', () => {
    const ids = parseModelIds('openai', {
      data: [{ id: 'gpt-5' }, { id: 'gpt-5-mini' }, { id: 'gpt-5' }],
    });
    expect(ids).toEqual(['gpt-5', 'gpt-5-mini']);
  });

  it('strips the models/ prefix from Google model names', () => {
    const ids = parseModelIds('google', {
      models: [{ name: 'models/gemini-3-pro' }, { name: 'models/gemini-3-flash' }],
    });
    expect(ids).toEqual(['gemini-3-pro', 'gemini-3-flash']);
  });

  it('parses Ollama tags and plain string arrays', () => {
    expect(parseModelIds('ollama', { models: [{ name: 'llama3:latest' }] }))
      .toEqual(['llama3:latest']);
    expect(parseModelIds('custom', ['model-a', 'model-b']))
      .toEqual(['model-a', 'model-b']);
  });

  it('returns an empty list for unknown shapes', () => {
    expect(parseModelIds('custom', { weird: true })).toEqual([]);
  });
});

describe('buildDiscoveryHeaders', () => {
  it('uses provider-specific authentication', () => {
    expect(buildDiscoveryHeaders('anthropic', 'sk-ant')['x-api-key']).toBe('sk-ant');
    expect(buildDiscoveryHeaders('google', 'k')['x-goog-api-key']).toBe('k');
    expect(buildDiscoveryHeaders('openai', 'sk').Authorization).toBe('Bearer sk');
  });

  it('sends no auth header without a key', () => {
    expect(buildDiscoveryHeaders('ollama', null).Authorization).toBeUndefined();
  });
});

describe('fetchModels', () => {
  it('fetches and normalises a live catalogue', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ id: 'new-model-2026' }] }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const models = await fetchModels({ providerKey: 'openai', apiKey: 'sk', baseUrl: null });
    expect(models).toEqual(['new-model-2026']);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.openai.com/v1/models');
  });

  it('throws on HTTP failure so callers can fall back', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'Invalid key' } }),
    })));
    await expect(fetchModels({ providerKey: 'openai', apiKey: 'bad' }))
      .rejects.toThrow('Invalid key');
  });
});
