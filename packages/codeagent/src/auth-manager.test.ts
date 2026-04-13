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
        json: () => Promise.resolve({ Tokens: { authToken: 'token-abc-123' } }),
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
        json: () => Promise.resolve({ Tokens: { authToken: 'cached-token' } }),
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
        json: () => Promise.resolve({ Tokens: { authToken: 'fresh-token' } }),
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
        json: () => Promise.resolve({ Tokens: { authToken: 'ttl-token' } }),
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
        json: () => Promise.resolve({ Tokens: { authToken: 'custom-token' } }),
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
        json: () => Promise.resolve({ Tokens: { authToken: 'new-token' } }),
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
        json: () => Promise.resolve({ Tokens: { authToken: 'token' } }),
      });

      // Make 10 calls (each invalidates to force new fetch)
      for (let i = 0; i < 10; i++) {
        await manager.getToken();
        manager.invalidateToken();
      }

      // 11th call should throw
      await expect(manager.getToken()).rejects.toThrow(CodeagentRateLimitError);
    });

    it('should allow calls again after the rate limit window passes', async () => {
      vi.useFakeTimers();
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ Tokens: { authToken: 'token' } }),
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
