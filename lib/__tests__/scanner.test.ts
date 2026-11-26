import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scanRepository } from '../scanner';
import type { RepoFile, ScanFinding } from '../types';

const createdRoots: string[] = [];

async function makeRepo(files: Record<string, string>): Promise<{ root: string; files: RepoFile[] }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'scan-test-'));
  createdRoots.push(root);
  const list: RepoFile[] = [];
  for (const [relativePath, content] of Object.entries(files)) {
    const full = path.join(root, relativePath);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
    list.push({ path: relativePath, size: Buffer.byteLength(content), isText: true });
  }
  return { root, files: list };
}

afterEach(async () => {
  await Promise.all(createdRoots.splice(0).map((r) => fs.rm(r, { recursive: true, force: true })));
});

const ids = (findings: ScanFinding[]) => findings.map((f) => f.ruleId);

const HEALTHY: Record<string, string> = {
  'README.md': '# Demo\n\n## Install\nnpm install\n\n## Usage\nnpm start\n\n## Example\nsee docs\n\n## License\nMIT\n',
  'package.json': '{"name":"demo","scripts":{"start":"node index.js"}}\n',
  'package-lock.json': '{}\n',
  'Dockerfile': 'FROM node:20\n',
  '.gitignore': '.env\nnode_modules\n',
  'index.js': 'console.log("hello");\n',
};

describe('A 文档完整度', () => {
  it('健康仓库没有文档类 finding', async () => {
    const { root, files } = await makeRepo(HEALTHY);
    expect(ids(await scanRepository(root, files)).filter((id) => id.startsWith('DOC_'))).toEqual([]);
  });

  it('README 缺失时报错', async () => {
    const { 'README.md': _readme, ...rest } = HEALTHY;
    void _readme;
    const repo = await makeRepo(rest);
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('DOC_README_MISSING');
  });

  it('README 章节缺失时逐项报错', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'README.md': '# Demo\n' });
    const found = ids(await scanRepository(repo.root, repo.files));
    expect(found.filter((id) => id === 'DOC_README_SECTION_MISSING').length).toBe(4);
  });

  it('依赖清单缺失时报错', async () => {
    const { 'package.json': _pkg, ...rest } = HEALTHY;
    void _pkg;
    const repo = await makeRepo(rest);
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('DOC_DEPENDENCY_MISSING');
  });

  it('依赖清单为空时报错', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'package.json': '' });
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('DOC_DEPENDENCY_EMPTY');
  });

  it('lock 文件缺失时报错，存在时不报', async () => {
    const { 'package-lock.json': _lock, ...rest } = HEALTHY;
    void _lock;
    const missing = await makeRepo(rest);
    expect(ids(await scanRepository(missing.root, missing.files))).toContain('START_LOCK_MISSING');
    const present = await makeRepo(HEALTHY);
    expect(ids(await scanRepository(present.root, present.files))).not.toContain('START_LOCK_MISSING');
  });
});

describe('B 可启动性', () => {
  it('无启动命令且无启动文件时报错', async () => {
    const { Dockerfile: _docker, ...rest } = HEALTHY;
    void _docker;
    const repo = await makeRepo({ ...rest, 'package.json': '{"name":"demo"}\n' });
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('START_SCRIPT_MISSING');
  });

  it('存在 npm start 时不报启动脚本缺失', async () => {
    const repo = await makeRepo(HEALTHY);
    expect(ids(await scanRepository(repo.root, repo.files))).not.toContain('START_SCRIPT_MISSING');
  });
});

describe('C 跨平台风险', () => {
  it('检测到 .bat/.cmd/.ps1/.vbs 脚本', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'deploy.ps1': 'Write-Host "x"\n', 'run.bat': '@echo off\n' });
    const found = ids(await scanRepository(repo.root, repo.files));
    expect(found.filter((id) => id === 'CROSSPLATFORM_WINDOWS_SCRIPT').length).toBe(2);
  });

  it('代码中出现 C:\\ 路径时报错', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'config.js': 'const root = "C:\\Users\\alice\\app";\n' });
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('PATH_WINDOWS_DRIVE');
  });

  it('代码中出现 /Users/ 路径时报错', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'config.js': 'const home = "/Users/alice/project";\n' });
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('PATH_USERS');
  });

  it('README 说明文字里的 Windows 路径不误报', async () => {
    const readme = `${HEALTHY['README.md']}\n在 Windows 上请使用 C:\\Users\\alice\\app 目录。\n`;
    const repo = await makeRepo({ ...HEALTHY, 'README.md': readme });
    expect(ids(await scanRepository(repo.root, repo.files))).not.toContain('PATH_WINDOWS_DRIVE');
  });
});

describe('D 密钥与敏感信息', () => {
  it('检测 sk- 密钥并脱敏证据', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'app.js': 'const key = "sk-proj-abcdefghijklmnopqrstuvwxyz";\n' });
    const findings = await scanRepository(repo.root, repo.files);
    const found = findings.find((f) => f.ruleId === 'SECRET_SK');
    expect(found).toBeDefined();
    expect(found!.evidence).toContain('****');
    expect(found!.evidence).not.toContain('abcdefghijklmnopqrstuvwxyz');
  });

  it('sk- 占位符不误报', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'app.js': 'const key = "sk-xxxxxxxxxxxxxxxxxxxx";\n' });
    expect(ids(await scanRepository(repo.root, repo.files))).not.toContain('SECRET_SK');
  });

  it('README 正文中的 Bearer 说明文字不误报', async () => {
    const readme = `${HEALTHY['README.md']}\n请使用 Bearer abcdefghijklmnopqrstuvwxyz 进行认证。\n`;
    const repo = await makeRepo({ ...HEALTHY, 'README.md': readme });
    expect(ids(await scanRepository(repo.root, repo.files))).not.toContain('SECRET_BEARER');
  });

  it('README 代码块中的 sk- 仍然检出', async () => {
    const readme = `${HEALTHY['README.md']}\n\`\`\`js\nconst key = "sk-proj-abcdefghijklmnopqrstuvwxyz";\n\`\`\`\n`;
    const repo = await makeRepo({ ...HEALTHY, 'README.md': readme });
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('SECRET_SK');
  });

  it('代码中的真实 Bearer token 检出', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'api.ts': 'headers.Authorization = "Bearer abcdefghijklmnopqrstuvwxyz123456";\n' });
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('SECRET_BEARER');
  });

  it('检测 AKID / 私钥 / ghp_ / AIza', async () => {
    const repo = await makeRepo({
      ...HEALTHY,
      'keys.txt': 'AKIA1234567890ABCDEF\n-----BEGIN RSA PRIVATE KEY-----\nghp_abcdefghijklmnopqrstuvwxyz1234567890\nAIzaabcdefghijklmnopqrstuvwxyz1234567890123\n',
    });
    const found = ids(await scanRepository(repo.root, repo.files));
    expect(found).toContain('SECRET_AKID');
    expect(found).toContain('SECRET_PRIVATE_KEY');
    expect(found).toContain('SECRET_GITHUB_TOKEN');
    expect(found).toContain('SECRET_GOOGLE_API');
  });

  it('.env 入库报错，.env.example 不误报', async () => {
    const withEnv = await makeRepo({ ...HEALTHY, '.env': 'API_KEY=abcdefghijklmnop\n' });
    expect(ids(await scanRepository(withEnv.root, withEnv.files))).toContain('SECURITY_ENV_COMMITTED');
    const withExample = await makeRepo({ ...HEALTHY, '.env.example': 'API_KEY=your_key_here\n' });
    expect(ids(await scanRepository(withExample.root, withExample.files))).not.toContain('SECURITY_ENV_COMMITTED');
  });

  it('.gitignore 未忽略 .env 时报错', async () => {
    const repo = await makeRepo({ ...HEALTHY, '.gitignore': 'node_modules\n' });
    expect(ids(await scanRepository(repo.root, repo.files))).toContain('SECURITY_GITIGNORE_ENV_MISSING');
  });

  it('finding 带正确行号', async () => {
    const repo = await makeRepo({ ...HEALTHY, 'app.js': '// line 1\n// line 2\nconst key = "sk-proj-abcdefghijklmnopqrstuvwxyz";\n' });
    const found = (await scanRepository(repo.root, repo.files)).find((f) => f.ruleId === 'SECRET_SK');
    expect(found?.line).toBe(3);
  });
});
