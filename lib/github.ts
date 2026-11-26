import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import * as tar from 'tar';
import { getConfig } from './config';
import { RateLimitedError, RepoFetchError, ValidationError } from './errors';
import type { RepoFile, RepoSnapshot } from './types';

const MAX_FILE_SIZE = 1024 * 1024;
const MAX_FILES = 5000;
const TEMP_PREFIX = 'repo-health-';
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'vendor', '.next', 'coverage']);
const BINARY_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.webp', '.svgz',
  '.pdf', '.zip', '.gz', '.tar', '.tgz', '.rar', '.7z', '.jar', '.war',
  '.exe', '.dll', '.so', '.dylib', '.o', '.a', '.class', '.pyc', '.wasm',
  '.mp3', '.mp4', '.avi', '.mov', '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.sqlite', '.db', '.bin', '.dat', '.lockb',
]);

export interface ParsedRepoUrl {
  owner: string;
  repo: string;
  branch: string;
  canonical: string;
}

/** 只允许 github.com，输出 owner/repo/branch；拒绝其他域名和非法字符。 */
export function parseRepoUrl(input: string): ParsedRepoUrl {
  const raw = (input || '').trim();
  let url: URL;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    throw new ValidationError('请输入合法的 GitHub 仓库链接，例如 https://github.com/owner/repo');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new ValidationError('只支持 http/https 链接');
  }
  const host = url.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    throw new ValidationError(`只支持公开 GitHub 仓库，当前域名为 ${host}`);
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) {
    throw new ValidationError('链接中缺少 owner/repo，例如 https://github.com/owner/repo');
  }
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/, '');
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) {
    throw new ValidationError('owner 或 repo 含非法字符');
  }
  let branch = 'HEAD';
  if ((parts[2] === 'tree' || parts[2] === 'blob') && parts[3]) {
    branch = decodeURIComponent(parts.slice(3).join('/'));
  }
  if (!branch || branch.length > 200 || /[\x00-\x1f]/.test(branch)) {
    throw new ValidationError('分支名非法');
  }
  return { owner, repo, branch, canonical: `https://github.com/${owner}/${repo}` };
}

async function githubFetch(url: string): Promise<Response> {
  const config = getConfig();
  const headers: Record<string, string> = {
    'User-Agent': 'repo-access-health-check/0.1',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (config.GITHUB_TOKEN) headers.Authorization = `Bearer ${config.GITHUB_TOKEN}`;
  const response = await fetch(url, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
    throw new RateLimitedError();
  }
  if (!response.ok) {
    throw new RepoFetchError(`GitHub API 返回 HTTP ${response.status}`);
  }
  return response;
}

export async function fetchRepoTarball(parsed: ParsedRepoUrl): Promise<Buffer> {
  const url = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/tarball/${encodeURIComponent(parsed.branch)}`;
  const response = await githubFetch(url);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > 60 * 1024 * 1024) {
    throw new RepoFetchError('仓库体积超过 60MB 上限，请换一个较小的仓库');
  }
  return buffer;
}

export async function fetchCommitSha(parsed: ParsedRepoUrl): Promise<string> {
  const url = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits/${encodeURIComponent(parsed.branch)}`;
  const response = await githubFetch(url);
  const data = (await response.json()) as { sha?: string };
  if (!data.sha || !/^[0-9a-f]{40}$/i.test(data.sha)) {
    throw new RepoFetchError('无法获取仓库 commit sha');
  }
  return data.sha;
}

/**
 * 解压到系统临时目录的唯一子目录。
 * 防护：路径穿越检查、大小/数量上限、跳过依赖目录与二进制文件。
 */
export async function extractToTemp(buffer: Buffer): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), TEMP_PREFIX));
  const tarballPath = path.join(root, '__tarball__.tar.gz');
  await fs.writeFile(tarballPath, buffer);
  let extracted = 0;
  try {
    await tar.x({
      file: tarballPath,
      cwd: root,
      strip: 1,
      filter: (entryPath, entry) => {
        const normalized = entryPath.replace(/\\/g, '/');
        const segments = normalized.split('/');
        if (segments.some((s) => s === '..' || s === '.')) return false;
        if (path.isAbsolute(normalized) || /^[A-Za-z]:/.test(normalized)) return false;
        if (segments.some((s) => SKIP_DIRS.has(s))) return false;
        if (!('type' in entry)) return false;
        if (entry.type === 'Directory') return true;
        if (entry.type !== 'File') return false;
        if (typeof entry.size === 'number' && entry.size > MAX_FILE_SIZE) return false;
        if (BINARY_EXT.has(path.extname(normalized).toLowerCase())) return false;
        if (extracted >= MAX_FILES) return false;
        extracted += 1;
        return true;
      },
    });
  } catch (error) {
    await cleanupTemp(root);
    throw new RepoFetchError(`解压失败：${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await fs.rm(tarballPath, { force: true }).catch(() => undefined);
  }
  return root;
}

function isTextFile(relativePath: string, size: number): boolean {
  if (size > MAX_FILE_SIZE) return false;
  return !BINARY_EXT.has(path.extname(relativePath).toLowerCase());
}

export async function listFiles(root: string): Promise<RepoFile[]> {
  const files: RepoFile[] = [];
  const walk = async (dir: string): Promise<void> => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) await walk(full);
      } else if (entry.isFile()) {
        const stat = await fs.stat(full);
        const rel = path.relative(root, full).split(path.sep).join('/');
        files.push({ path: rel, size: stat.size, isText: isTextFile(rel, stat.size) });
      }
    }
  };
  await walk(root);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** 只允许清理本工具创建的临时目录，防止误删。 */
export async function cleanupTemp(root: string): Promise<void> {
  const resolved = path.resolve(root);
  const tmp = path.resolve(os.tmpdir());
  if (!resolved.startsWith(tmp + path.sep) || !path.basename(resolved).startsWith(TEMP_PREFIX)) {
    throw new Error('拒绝清理非本工具创建的目录');
  }
  await fs.rm(resolved, { recursive: true, force: true });
}

/** 组合流程；调用方负责在 finally 中 cleanupTemp(snapshot.root)。 */
export async function analyzeRepo(input: string): Promise<RepoSnapshot> {
  const parsed = parseRepoUrl(input);
  const buffer = await fetchRepoTarball(parsed);
  const commitSha = await fetchCommitSha(parsed).catch(() => 'unknown');
  const root = await extractToTemp(buffer);
  try {
    const files = await listFiles(root);
    return {
      root,
      files,
      commitSha,
      owner: parsed.owner,
      repo: parsed.repo,
      branch: parsed.branch,
    };
  } catch (error) {
    await cleanupTemp(root);
    throw error;
  }
}
