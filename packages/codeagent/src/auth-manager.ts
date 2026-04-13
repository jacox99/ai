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
    this.callTimestamps = this.callTimestamps.filter(ts => ts > oneMinuteAgo);
    if (this.callTimestamps.length >= 10) {
      throw new CodeagentRateLimitError();
    }
  }
}
