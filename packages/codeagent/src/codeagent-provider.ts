import {
  createOpenAICompatible,
  OpenAICompatibleProvider,
  OpenAICompatibleProviderSettings,
} from '@ai-sdk/openai-compatible';
import { FetchFunction } from '@ai-sdk/provider-utils';
import { CodeagentAuthManager } from './auth-manager';

export interface CodeagentProviderSettings extends Omit<
  OpenAICompatibleProviderSettings,
  'apiKey' | 'name'
> {
  /**
   * Base URL for the LLM API.
   */
  baseURL: string;

  /**
   * URL for the authentication endpoint.
   */
  authorizerURL: string;

  /**
   * Username for authentication.
   */
  username: string;

  /**
   * Password for authentication.
   */
  password: string;

  /**
   * Token cache duration in milliseconds.
   * @default 14400000 (4 hours)
   */
  tokenCacheTTL?: number;
}

export type CodeagentProvider<
  CHAT_MODEL_IDS extends string = string,
  COMPLETION_MODEL_IDS extends string = string,
  EMBEDDING_MODEL_IDS extends string = string,
  IMAGE_MODEL_IDS extends string = string,
> = OpenAICompatibleProvider<
  CHAT_MODEL_IDS,
  COMPLETION_MODEL_IDS,
  EMBEDDING_MODEL_IDS,
  IMAGE_MODEL_IDS
>;

/**
 * Create a Codeagent provider instance.
 *
 * The provider wraps an OpenAI-compatible API with custom
 * username/password token authentication.
 */
export function createCodeagent<
  CHAT_MODEL_IDS extends string = string,
  COMPLETION_MODEL_IDS extends string = string,
  EMBEDDING_MODEL_IDS extends string = string,
  IMAGE_MODEL_IDS extends string = string,
>(
  settings: CodeagentProviderSettings,
): CodeagentProvider<
  CHAT_MODEL_IDS,
  COMPLETION_MODEL_IDS,
  EMBEDDING_MODEL_IDS,
  IMAGE_MODEL_IDS
> {
  const authManager = new CodeagentAuthManager({
    authorizerURL: settings.authorizerURL,
    username: settings.username,
    password: settings.password,
    tokenCacheTTL: settings.tokenCacheTTL,
    fetch: settings.fetch,
  });

  const baseFetch: FetchFunction = settings.fetch ?? globalThis.fetch;

  const customFetch: FetchFunction = async (url, init) => {
    const token = await authManager.getToken();
    const headers = {
      ...(init?.headers as Record<string, string> | undefined),
      'x-auth-token': token,
    };

    let response = await baseFetch(url, { ...init, headers });

    if (response.status === 401) {
      authManager.invalidateToken();
      const newToken = await authManager.getToken();
      headers['x-auth-token'] = newToken;
      response = await baseFetch(url, { ...init, headers });
    }

    return response;
  };

  const {
    authorizerURL,
    username,
    password,
    tokenCacheTTL,
    ...compatSettings
  } = settings;

  return createOpenAICompatible<
    CHAT_MODEL_IDS,
    COMPLETION_MODEL_IDS,
    EMBEDDING_MODEL_IDS,
    IMAGE_MODEL_IDS
  >({
    ...compatSettings,
    name: 'codeagent',
    fetch: customFetch,
  });
}
