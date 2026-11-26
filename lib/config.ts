import { z } from 'zod';

const envSchema = z.object({
  OPENAI_API_KEY: z.string().max(512).optional().default(''),
  OPENAI_BASE_URL: z.string().url('OPENAI_BASE_URL 必须是合法 URL').optional().default('https://api.openai.com/v1'),
  OPENAI_MODEL: z.string().min(1, 'OPENAI_MODEL 不能为空').optional().default('gpt-4o-mini'),
  GITHUB_TOKEN: z.string().max(512).optional().default(''),
  NODE_ENV: z.enum(['development', 'production', 'test']).optional().default('development'),
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | undefined;

/**
 * 启动时集中校验环境变量。任何格式错误立即抛出，不静默降级。
 * 参数 env 仅用于测试注入，生产调用不要传。
 */
export function getConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (cached && env === process.env) return cached;
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`环境变量校验失败：${issues}`);
  }
  if (env === process.env) cached = parsed.data;
  return parsed.data;
}

export function resetConfigCache(): void {
  cached = undefined;
}
