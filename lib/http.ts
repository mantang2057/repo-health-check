import { NextResponse } from 'next/server';
import { AppError } from './errors';
import { createLogger } from './logger';

/** 统一错误响应：客户端只看到规范化结构，绝不返回堆栈或内部细节。 */
export function apiError(error: unknown, requestId: string) {
  const logger = createLogger(requestId);
  if (error instanceof AppError) {
    logger.warn('请求失败', { code: error.code, message: error.message });
    return NextResponse.json(
      { error: { code: error.code, message: error.message, requestId } },
      { status: error.statusCode },
    );
  }
  logger.error('未预期错误', { error: error instanceof Error ? error.message : String(error) });
  return NextResponse.json(
    { error: { code: 'INTERNAL_ERROR', message: '服务内部错误，请稍后重试', requestId } },
    { status: 500 },
  );
}
