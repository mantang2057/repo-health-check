import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { generateAdvice } from '@/lib/ai';
import { ValidationError } from '@/lib/errors';
import { analyzeRepo, cleanupTemp } from '@/lib/github';
import { apiError } from '@/lib/http';
import { requestIdFromHeaders } from '@/lib/logger';
import { scanRepository } from '@/lib/scanner';
import { buildReport } from '@/lib/scoring';
import type { RepoSnapshot } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const bodySchema = z.object({
  url: z.string().trim().min(1, '请输入仓库链接').max(500, '链接过长'),
});

export async function POST(request: NextRequest) {
  const requestId = requestIdFromHeaders(request.headers);
  let snapshot: RepoSnapshot | undefined;
  try {
    const body: unknown = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) throw new ValidationError('请输入合法的仓库链接');

    snapshot = await analyzeRepo(parsed.data.url);
    const findings = await scanRepository(snapshot.root, snapshot.files);
    const report = buildReport({
      repoUrl: `https://github.com/${snapshot.owner}/${snapshot.repo}`,
      owner: snapshot.owner,
      repo: snapshot.repo,
      branch: snapshot.branch,
      commitSha: snapshot.commitSha,
      files: snapshot.files,
      findings,
    });
    const ai = await generateAdvice(report);
    return NextResponse.json(
      { ...report, ai },
      { headers: { 'x-request-id': requestId } },
    );
  } catch (error) {
    return apiError(error, requestId);
  } finally {
    // 无论成功或失败都清理临时目录，避免异常时泄漏。
    if (snapshot) await cleanupTemp(snapshot.root).catch(() => undefined);
  }
}
