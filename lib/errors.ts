export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'REPO_FETCH_ERROR'
  | 'RATE_LIMITED'
  | 'SCAN_ERROR'
  | 'AI_ERROR'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly statusCode: number = 500,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super('VALIDATION_ERROR', message, 400);
  }
}

export class RepoFetchError extends AppError {
  constructor(message: string, statusCode = 502) {
    super('REPO_FETCH_ERROR', message, statusCode);
  }
}

export class RateLimitedError extends AppError {
  constructor(message = 'GitHub API 请求过于频繁，请稍后重试或配置 GITHUB_TOKEN') {
    super('RATE_LIMITED', message, 429);
  }
}

export class ScanError extends AppError {
  constructor(message: string) {
    super('SCAN_ERROR', message, 500);
  }
}

export class AiError extends AppError {
  constructor(message: string) {
    super('AI_ERROR', message, 502);
  }
}
