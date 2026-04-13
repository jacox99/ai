# Design: `@ai-sdk/codeagent` Provider

## Summary

A thin provider package that wraps `openai-compatible` with a custom authentication mechanism. The LLM API is OpenAI-compatible, but uses a username/password → token flow instead of static API keys.

## Approach

Wrap `openai-compatible` via its `fetch` option. Zero code duplication — `codeagent` depends on `openai-compatible` as a dependency. All capabilities (chat, completion, embedding, image) are inherited automatically.

## Package Structure

```
packages/codeagent/
├── src/
│   ├── codeagent-provider.ts   # Provider factory (createCodeagent)
│   ├── auth-manager.ts         # Token fetching, caching, rate limiting
│   ├── auth-manager.test.ts    # Tests for auth manager
│   ├── version.ts
│   └── index.ts
├── package.json                # Depends on @ai-sdk/openai-compatible
├── tsconfig.json
└── tsup.config.ts
```

Total: ~4 source files, ~80-100 lines of new code.

## Provider Configuration

```typescript
interface CodeagentProviderSettings {
  baseURL: string;              // LLM API base URL (required)
  authorizerURL: string;        // Token fetch endpoint (required)
  username: string;             // Auth username (required)
  password: string;             // Auth password (required)
  tokenCacheTTL?: number;       // Cache duration in ms (default: 14400000 = 4 hours)
  headers?: Record<string, string>;
  fetch?: FetchFunction;
  // All other openai-compatible options pass through:
  // transformRequestBody, metadataExtractor, queryParams, etc.
}
```

## Auth Manager

### Token Fetching

On first LLM call (or after cache expiry), the auth manager:

1. Checks rate limit (max 10 auth calls per minute)
2. POSTs to `authorizerURL` with body `{ user, password, requireUserInfo: true }`
3. Extracts `response.Tokens.authToken`
4. Caches the token with TTL timestamp (`Date.now() + tokenCacheTTL`)

### Token Caching

- Token stored in memory with expiry timestamp
- `getToken()` returns cached token if `Date.now() < expiry`, otherwise fetches new one
- Default TTL: 4 hours (14,400,000 ms)
- `invalidateToken()` clears cache — called on 401 responses

### Rate Limiting

- Track auth call timestamps in a sliding window array
- Before each fetch, prune entries older than 60 seconds
- If >= 10 entries remain, throw an `AISDKError` with name `AI_CodeagentRateLimitError`
- Error message: "Auth rate limit exceeded: maximum 10 authentication calls per minute"

### Rate Limit Error

```typescript
const name = 'AI_CodeagentRateLimitError';
const marker = `vercel.ai.error.${name}`;
const symbol = Symbol.for(marker);

export class CodeagentRateLimitError extends AISDKError {
  private readonly [symbol] = true;

  constructor() {
    super({ name, message: 'Auth rate limit exceeded: maximum 10 authentication calls per minute' });
  }

  static isInstance(error: unknown): error is CodeagentRateLimitError {
    return AISDKError.hasMarker(error, marker);
  }
}
```

## Request Flow

```
1. User calls createCodeagent({ baseURL, authorizerURL, username, password })
2. Internally creates:
   - CodeagentAuthManager with auth settings
   - createOpenAICompatible with custom fetch
3. User calls provider.chatModel('model-id') (or other model types)
4. On each request, custom fetch:
   a. Gets token from AuthManager (cached or freshly fetched)
   b. Adds 'x-auth-token' header
   c. Forwards request to baseURL/chat/completions
   d. If 401 response:
      - Invalidates cached token
      - Re-fetches token
      - Retries the request once with new token
   e. If retry also fails, returns the error response
```

## Custom Fetch Implementation

```typescript
const authManager = new CodeagentAuthManager({
  authorizerURL: settings.authorizerURL,
  username: settings.username,
  password: settings.password,
  tokenCacheTTL: settings.tokenCacheTTL ?? 4 * 60 * 60 * 1000,
});

const baseFetch = settings.fetch ?? globalThis.fetch;

const customFetch: FetchFunction = async (url, init) => {
  const token = await authManager.getToken();
  const headers = { ...init?.headers, 'x-auth-token': token };
  let response = await baseFetch(url, { ...init, headers });

  if (response.status === 401) {
    authManager.invalidateToken();
    const newToken = await authManager.getToken();
    headers['x-auth-token'] = newToken;
    response = await baseFetch(url, { ...init, headers });
  }

  return response;
};

return createOpenAICompatible({
  ...settings,
  name: 'codeagent',
  fetch: customFetch,
});
```

## Public API

```typescript
import { createCodeagent } from '@ai-sdk/codeagent';

const provider = createCodeagent({
  baseURL: 'https://llm.example.com/v1',
  authorizerURL: 'https://auth.example.com/token',
  username: 'myuser',
  password: 'mypassword',
});

const model = provider.chatModel('gpt-4');
// or provider('gpt-4') as shorthand for chatModel
```

## What Changes vs openai-compatible

| Aspect | openai-compatible | codeagent |
|--------|-------------------|-----------|
| Auth | Static `apiKey` -> `Authorization: Bearer` | Dynamic token from `authorizerURL` -> `x-auth-token` header |
| Config | `apiKey` field | `username`, `password`, `authorizerURL` fields |
| Token lifecycle | N/A | Cached with configurable TTL, rate-limited fetch |
| 401 retry | None | Auto-invalidate + re-fetch + retry once |
| Model support | Chat, completion, embedding, image | Same (inherited) |
| Package dependency | @ai-sdk/provider, @ai-sdk/provider-utils | @ai-sdk/openai-compatible, @ai-sdk/provider |

## Out of Scope

- Token refresh (server-driven expiry) — uses fixed TTL only
- Persistent token storage across sessions — in-memory only
- Multiple user credentials per provider instance
- Embedding-only or image-only customizations
