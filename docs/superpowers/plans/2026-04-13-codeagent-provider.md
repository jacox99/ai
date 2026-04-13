# @ai-sdk/codeagent Provider Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a thin `@ai-sdk/codeagent` provider that wraps `openai-compatible` with custom username/password token authentication.

**Architecture:** The package depends on `@ai-sdk/openai-compatible` and wraps it via a custom `fetch` function. An `AuthManager` class handles token fetching from an authorizer URL, caching with configurable TTL (default 4h), rate limiting (10 calls/min), and 401 auto-retry. No code is copied from openai-compatible — all model types are inherited.

**Tech Stack:** TypeScript, tsup, vitest, @ai-sdk/openai-compatible, @ai-sdk/provider

---

## File Structure

| File | Purpose |
|------|---------|
| `packages/codeagent/package.json` | Package manifest — depends on `@ai-sdk/openai-compatible` |
| `packages/codeagent/tsconfig.json` | TypeScript config with project references |
| `packages/codeagent/tsup.config.ts` | Build config (dual CJS/ESM) |
| `packages/codeagent/vitest.node.config.js` | Node test config |
| `packages/codeagent/vitest.edge.config.js` | Edge runtime test config |
| `packages/codeagent/src/version.ts` | Build-injected version |
| `packages/codeagent/src/codeagent-error.ts` | Rate limit error class |
| `packages/codeagent/src/auth-manager.ts` | Token fetching, caching, rate limiting |
| `packages/codeagent/src/auth-manager.test.ts` | Tests for auth manager |
| `packages/codeagent/src/codeagent-provider.ts` | Provider factory (`createCodeagent`) |
| `packages/codeagent/src/index.ts` | Public exports |

---

### Task 1: Scaffold package skeleton

**Files:**
- Create: `packages/codeagent/package.json`
- Create: `packages/codeagent/tsconfig.json`
- Create: `packages/codeagent/tsup.config.ts`
- Create: `packages/codeagent/vitest.node.config.js`
- Create: `packages/codeagent/vitest.edge.config.js`
- Create: `packages/codeagent/src/version.ts`
- Modify: `tsconfig.json` (add reference)

- [ ] **Step 1: Create package.json**

```json
{
  "name": "@ai-sdk/codeagent",
  "version": "0.0.0",
  "license": "Apache-2.0",
  "sideEffects": false,
  "main": "./dist/index.js",
  "module": "./dist/index.mjs",
  "types": "./dist/index.d.ts",
  "files": [
    "dist/**/*",
    "src",
    "!src/**/*.test.ts",
    "!src/**/*.test-d.ts",
    "!src/**/__snapshots__",
    "!src/**/__fixtures__",
    "CHANGELOG.md"
  ],
  "scripts": {
    "build": "pnpm clean && tsup --tsconfig tsconfig.build.json",
    "build:watch": "pnpm clean && tsup --watch",
    "clean": "del-cli dist *.tsbuildinfo",
    "type-check": "tsc --build",
    "test": "pnpm test:node && pnpm test:edge",
    "test:watch": "vitest --config vitest.node.config.js",
    "test:edge": "vitest --config vitest.edge.config.js --run",
    "test:node": "vitest --config vitest.node.config.js --run"
  },
  "exports": {
    "./package.json": "./package.json",
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.mjs",
      "require": "./dist/index.js"
    }
  },
  "dependencies": {
    "@ai-sdk/openai-compatible": "workspace:*",
    "@ai-sdk/provider": "workspace:*",
    "@ai-sdk/provider-utils": "workspace:*"
  },
  "devDependencies": {
    "@vercel/ai-tsconfig": "workspace:*",
    "tsup": "^8",
    "typescript": "5.8.3",
    "zod": "3.25.76"
  },
  "peerDependencies": {
    "zod": "^3.25.76 || ^4.1.8"
  },
  "engines": {
    "node": ">=18"
  },
  "publishConfig": {
    "access": "public"
  },
  "homepage": "https://ai-sdk.dev/docs",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/vercel/ai.git"
  },
  "bugs": {
    "url": "https://github.com/vercel/ai/issues"
  },
  "keywords": [
    "ai"
  ]
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "extends": "./node_modules/@vercel/ai-tsconfig/ts-library.json",
  "compilerOptions": {
    "composite": true,
    "rootDir": "src",
    "outDir": "dist"
  },
  "exclude": [
    "dist",
    "build",
    "node_modules",
    "tsup.config.ts"
  ],
  "references": [
    { "path": "../provider" },
    { "path": "../provider-utils" }
  ]
}
```

- [ ] **Step 3: Create tsup.config.ts**

```typescript
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  sourcemap: true,
  define: {
    __PACKAGE_VERSION__: JSON.stringify(
      (await import('./package.json', { with: { type: 'json' } })).default
        .version,
    ),
  },
});
```

- [ ] **Step 4: Create vitest.node.config.js**

```javascript
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const version = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
).version;

export default defineConfig({
  define: {
    __PACKAGE_VERSION__: JSON.stringify(version),
  },
  test: {
    environment: 'node',
    include: ['**/*.test.ts'],
  },
});
```

- [ ] **Step 5: Create vitest.edge.config.js**

```javascript
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const version = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
).version;

export default defineConfig({
  define: {
    __PACKAGE_VERSION__: JSON.stringify(version),
  },
  test: {
    environment: 'edge-runtime',
    include: ['**/*.test.ts'],
  },
});
```

- [ ] **Step 6: Create src/version.ts**

```typescript
declare const __PACKAGE_VERSION__: string | undefined;
export const VERSION: string =
  typeof __PACKAGE_VERSION__ !== 'undefined'
    ? __PACKAGE_VERSION__
    : '0.0.0-test';
```

- [ ] **Step 7: Add reference to root tsconfig.json**

Add `{ "path": "packages/codeagent" }` to the `references` array in `/tsconfig.json`, in alphabetical order between `packages/codemod` and `packages/cohere`.

- [ ] **Step 8: Install dependencies**

Run: `pnpm install`

- [ ] **Step 9: Commit**

```bash
git add packages/codeagent/ tsconfig.json pnpm-lock.yaml
git commit -m "feat(codeagent): scaffold @ai-sdk/codeagent package skeleton"
```

---

### Task 2: Create error class

**Files:**
- Create: `packages/codeagent/src/codeagent-error.ts`

- [ ] **Step 1: Write the error class**

This follows the AISDKError marker pattern used across the monorepo.

```typescript
import { AISDKError } from '@ai-sdk/provider';

const name = 'AI_CodeagentRateLimitError';
const marker = `vercel.ai.error.${name}`;
const symbol = Symbol.for(marker);

export class CodeagentRateLimitError extends AISDKError {
  private readonly [symbol] = true;

  constructor() {
    super({
      name,
      message:
        'Auth rate limit exceeded: maximum 10 authentication calls per minute',
    });
  }

  static isInstance(error: unknown): error is CodeagentRateLimitError {
    return AISDKError.hasMarker(error, marker);
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add packages/codeagent/src/codeagent-error.ts
git commit -m "feat(codeagent): add CodeagentRateLimitError class"
```

---

### Task 3: Write auth manager tests

**Files:**
- Create: `packages/codeagent/src/auth-manager.test.ts`

- [ ] **Step 1: Write the failing test file**

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CodeagentAuthManager } from './auth-manager';
import { CodeagentRateLimitError } from './codeagent-error';

describe('CodeagentAuthManager', () => {
  let manager: CodeagentAuthManager;
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    manager = new CodeagentAuthManager({
      authorizerURL: 'https://auth.example.com/token',
      username: 'testuser',
      password: 'testpass',
      fetch: mockFetch,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('getToken', () => {
    it('should fetch a new token on first call', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({ Tokens: { authToken: 'token-abc-123' } }),
      });

      const token = await manager.getToken();

      expect(token).toBe('token-abc-123');
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://auth.example.com/token',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user: 'testuser',
            password: 'testpass',
            requireUserInfo: true,
          }),
        }),
      );
    });

    it('should return cached token on subsequent calls', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({ Tokens: { authToken: 'cached-token' } }),
      });

      await manager.getToken();
      const token = await manager.getToken();

      expect(token).toBe('cached-token');
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('should fetch a new token after cache expires', async () => {
      vi.useFakeTimers();
      const ttl = 4 * 60 * 60 * 1000; // 4 hours

      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ Tokens: { authToken: 'fresh-token' } }),
      });

      await manager.getToken();
      expect(mockFetch).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(ttl + 1);

      const token = await manager.getToken();
      expect(token).toBe('fresh-token');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should use default 4-hour TTL when not specified', async () => {
      vi.useFakeTimers();

      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ Tokens: { authToken: 'ttl-token' } }),
      });

      await manager.getToken();
      vi.advanceTimersByTime(4 * 60 * 60 * 1000 - 1);
      await manager.getToken();
      expect(mockFetch).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(2);
      await manager.getToken();
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should use custom TTL when specified', async () => {
      vi.useFakeTimers();
      const customTTL = 1000;

      const customManager = new CodeagentAuthManager({
        authorizerURL: 'https://auth.example.com/token',
        username: 'testuser',
        password: 'testpass',
        tokenCacheTTL: customTTL,
        fetch: mockFetch,
      });

      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ Tokens: { authToken: 'custom-token' } }),
      });

      await customManager.getToken();
      vi.advanceTimersByTime(customTTL - 1);
      await customManager.getToken();
      expect(mockFetch).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(2);
      await customManager.getToken();
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('invalidateToken', () => {
    it('should force a new token fetch on next getToken call', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ Tokens: { authToken: 'new-token' } }),
      });

      await manager.getToken();
      manager.invalidateToken();
      const token = await manager.getToken();

      expect(token).toBe('new-token');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('rate limiting', () => {
    it('should throw CodeagentRateLimitError after 10 calls within a minute', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ Tokens: { authToken: 'token' } }),
      });

      // Make 10 calls (each invalidates to force new fetch)
      for (let i = 0; i < 10; i++) {
        await manager.getToken();
        manager.invalidateToken();
      }

      // 11th call should throw
      await expect(manager.getToken()).rejects.toThrow(
        CodeagentRateLimitError,
      );
    });

    it('should allow calls again after the rate limit window passes', async () => {
      vi.useFakeTimers();
      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ Tokens: { authToken: 'token' } }),
      });

      for (let i = 0; i < 10; i++) {
        await manager.getToken();
        manager.invalidateToken();
      }

      await expect(manager.getToken()).rejects.toThrow(CodeagentRateLimitError);

      vi.advanceTimersByTime(60_001);

      const token = await manager.getToken();
      expect(token).toBe('token');
    });
  });

  describe('error handling', () => {
    it('should throw when auth response is not ok', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
      });

      await expect(manager.getToken()).rejects.toThrow(
        'Authentication failed: 401 Unauthorized',
      );
    });

    it('should throw when response body is missing Tokens.authToken', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({}),
      });

      await expect(manager.getToken()).rejects.toThrow(
        'Missing authToken in auth response',
      );
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/codeagent && pnpm test:node`
Expected: FAIL — module `./auth-manager` not found

- [ ] **Step 3: Commit the test file**

```bash
git add packages/codeagent/src/auth-manager.test.ts
git commit -m "test(codeagent): add auth manager tests"
```

---

### Task 4: Implement auth manager

**Files:**
- Create: `packages/codeagent/src/auth-manager.ts`

- [ ] **Step 1: Write the auth manager implementation**

```typescript
import { CodeagentRateLimitError } from './codeagent-error';

export interface CodeagentAuthManagerSettings {
  authorizerURL: string;
  username: string;
  password: string;
  tokenCacheTTL?: number;
  fetch?: typeof globalThis.fetch;
}

export class CodeagentAuthManager {
  private readonly authorizerURL: string;
  private readonly username: string;
  private readonly password: string;
  private readonly ttl: number;
  private readonly fetchFn: typeof globalThis.fetch;

  private token: string | null = null;
  private tokenExpiry = 0;
  private callTimestamps: number[] = [];

  constructor(settings: CodeagentAuthManagerSettings) {
    this.authorizerURL = settings.authorizerURL;
    this.username = settings.username;
    this.password = settings.password;
    this.ttl = settings.tokenCacheTTL ?? 4 * 60 * 60 * 1000;
    this.fetchFn = settings.fetch ?? globalThis.fetch;
  }

  async getToken(): Promise<string> {
    if (this.token && Date.now() < this.tokenExpiry) {
      return this.token;
    }
    return this.fetchNewToken();
  }

  invalidateToken(): void {
    this.token = null;
    this.tokenExpiry = 0;
  }

  private async fetchNewToken(): Promise<string> {
    this.enforceRateLimit();
    this.callTimestamps.push(Date.now());

    const response = await this.fetchFn(this.authorizerURL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: this.username,
        password: this.password,
        requireUserInfo: true,
      }),
    });

    if (!response.ok) {
      throw new Error(
        `Authentication failed: ${response.status} ${response.statusText}`,
      );
    }

    const body = await response.json();
    const authToken = body?.Tokens?.authToken;

    if (typeof authToken !== 'string') {
      throw new Error('Missing authToken in auth response');
    }

    this.token = authToken;
    this.tokenExpiry = Date.now() + this.ttl;
    return authToken;
  }

  private enforceRateLimit(): void {
    const oneMinuteAgo = Date.now() - 60_000;
    this.callTimestamps = this.callTimestamps.filter(
      ts => ts > oneMinuteAgo,
    );
    if (this.callTimestamps.length >= 10) {
      throw new CodeagentRateLimitError();
    }
  }
}
```

- [ ] **Step 2: Run tests to verify they pass**

Run: `cd packages/codeagent && pnpm test:node`
Expected: All tests PASS

- [ ] **Step 3: Commit**

```bash
git add packages/codeagent/src/auth-manager.ts
git commit -m "feat(codeagent): implement auth manager with caching and rate limiting"
```

---

### Task 5: Create provider factory

**Files:**
- Create: `packages/codeagent/src/codeagent-provider.ts`

- [ ] **Step 1: Write the provider factory**

```typescript
import {
  EmbeddingModelV4,
  ImageModelV4,
  LanguageModelV4,
  ProviderV4,
} from '@ai-sdk/provider';
import {
  createOpenAICompatible,
  OpenAICompatibleProvider,
  OpenAICompatibleProviderSettings,
} from '@ai-sdk/openai-compatible';
import { FetchFunction } from '@ai-sdk/provider-utils';
import { CodeagentAuthManager } from './auth-manager';

export interface CodeagentProviderSettings
  extends Omit<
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

  const { authorizerURL, username, password, tokenCacheTTL, ...compatSettings } =
    settings;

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
```

- [ ] **Step 2: Commit**

```bash
git add packages/codeagent/src/codeagent-provider.ts
git commit -m "feat(codeagent): add createCodeagent provider factory"
```

---

### Task 6: Create public exports

**Files:**
- Create: `packages/codeagent/src/index.ts`

- [ ] **Step 1: Write the index file**

```typescript
export { createCodeagent } from './codeagent-provider';
export type {
  CodeagentProvider,
  CodeagentProviderSettings,
} from './codeagent-provider';
export { CodeagentRateLimitError } from './codeagent-error';
export { VERSION } from './version';
```

- [ ] **Step 2: Commit**

```bash
git add packages/codeagent/src/index.ts
git commit -m "feat(codeagent): add public exports"
```

---

### Task 7: Build and type-check

- [ ] **Step 1: Build the package**

Run: `cd packages/codeagent && pnpm build`
Expected: Successful build with dist/ output

- [ ] **Step 2: Run full type check**

Run: `pnpm type-check:full`
Expected: No type errors

- [ ] **Step 3: Run all tests**

Run: `cd packages/codeagent && pnpm test`
Expected: All tests pass (node + edge)

- [ ] **Step 4: Commit if any fixes needed**

```bash
git add -u
git commit -m "fix(codeagent): resolve build/type issues"
```

---

### Task 8: Add changeset

- [ ] **Step 1: Create changeset**

Run: `pnpm changeset`

Select: `@ai-sdk/codeagent` → `major` (new package)
Message: `Add @ai-sdk/codeagent provider with custom username/password token authentication`

- [ ] **Step 2: Commit**

```bash
git add .changeset/
git commit -m "chore(codeagent): add changeset for new package"
```
