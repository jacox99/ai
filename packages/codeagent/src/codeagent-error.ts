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
