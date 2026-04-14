import { AISDKError } from '@ai-sdk/provider';

const name = 'AI_CodeMetaRateLimitError';
const marker = `vercel.ai.error.${name}`;
const symbol = Symbol.for(marker);

export class CodeMetaRateLimitError extends AISDKError {
  private readonly [symbol] = true;

  constructor() {
    super({
      name,
      message:
        'Auth rate limit exceeded: maximum 10 authentication calls per minute',
    });
  }

  static isInstance(error: unknown): error is CodeMetaRateLimitError {
    return AISDKError.hasMarker(error, marker);
  }
}
