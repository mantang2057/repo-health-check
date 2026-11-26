import fs from 'node:fs/promises';
import path from 'node:path';
import type { RepoFile, ScanFinding } from '../types';
import {
  DEPENDENCY_FILES,
  DOC_EXT,
  ENV_FILE_RE,
  ENV_SAFE_RE,
  LOCK_FILES,
  PATH_PATTERNS,
  README_FILE_RE,
  README_SECTIONS,
  SECRET_PATTERNS,
  START_FILES,
  WINDOWS_SCRIPT_EXT,
  isLikelyPlaceholder,
  redactEvidence,
  type PatternRule,
} from './rules';

const MAX_SCAN_FILE_SIZE = 1024 * 1024;

async function readText(root: string, relativePath: string): Promise<string> {
  try {
    return await fs.readFile(path.join(root, relativePath), 'utf8');
  } catch {
    return '';
  }
}

function makeFinding(
  ruleId: string,
  category: ScanFinding['category'],
  severity: ScanFinding['severity'],
  file: string,
  line: number,
  evidence: string,
  message: string,
): ScanFinding {
  return { ruleId, category, severity, file, line, evidence, message };
}

function applyLineRules(line: string): ScanFinding[] {
  const findings: ScanFinding[] = [];
  const rules: PatternRule[] = [...SECRET_PATTERNS, ...PATH_PATTERNS];
  for (const rule of rules) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(line)) !== null) {
      const raw = match[0];
      if (!isLikelyPlaceholder(raw)) {
        findings.push(
          makeFinding(
            rule.ruleId,
            rule.category,
            rule.severity,
            '',
            0,
            rule.redact ? redactEvidence(raw) : raw.slice(0, 160),
            rule.label,
          ),
        );
      }
      if (raw.length === 0) rule.pattern.lastIndex += 1;
    }
  }
  return findings;
}

/**
 * 扫描一个已解压的仓库目录。返回带 ruleId / 行号 / 脱敏证据的 findings。
 * 文档文件（.md 等）只在代码块内判定密钥和路径，避免说明文字误报。
 */
export async function scanRepository(root: string, files: RepoFile[]): Promise<ScanFinding[]> {
  const findings: ScanFinding[] = [];
  const paths = new Set(files.map((f) => f.path));
  const lowerPaths = new Set(files.map((f) => f.path.toLowerCase()));

  // A. 文档完整度
  const readme = files.find((f) => README_FILE_RE.test(f.path) && !f.path.includes('/'));
  if (!readme) {
    findings.push(makeFinding('DOC_README_MISSING', 'docs', 'medium', '(root)', 0, '', '未发现根目录 README'));
  } else {
    const content = await readText(root, readme.path);
    for (const section of README_SECTIONS) {
      if (!section.pattern.test(content)) {
        findings.push(
          makeFinding('DOC_README_SECTION_MISSING', 'docs', 'low', readme.path, 0, section.label, `README 缺少「${section.label}」章节`),
        );
      }
    }
  }

  const depName = DEPENDENCY_FILES.find((name) => paths.has(name));
  if (!depName) {
    findings.push(makeFinding('DOC_DEPENDENCY_MISSING', 'docs', 'medium', '(root)', 0, '', '未发现依赖清单文件'));
  } else {
    const depFile = files.find((f) => f.path === depName)!;
    if (depFile.size === 0) {
      findings.push(makeFinding('DOC_DEPENDENCY_EMPTY', 'docs', 'medium', depName, 0, '', '依赖清单文件为空'));
    }
  }

  const hasLock = LOCK_FILES.some((name) => lowerPaths.has(name.toLowerCase()));
  if (!hasLock) {
    findings.push(makeFinding('START_LOCK_MISSING', 'startup', 'low', '(root)', 0, '', '未发现依赖锁文件，构建结果可能不可复现'));
  }

  // B. 可启动性
  let hasStartScript = false;
  const pkgFile = files.find((f) => f.path.toLowerCase() === 'package.json');
  if (pkgFile) {
    try {
      const pkg = JSON.parse(await readText(root, pkgFile.path)) as { scripts?: Record<string, string> };
      hasStartScript = Boolean(pkg.scripts?.start || pkg.scripts?.dev);
    } catch {
      findings.push(makeFinding('START_PKG_INVALID', 'startup', 'medium', pkgFile.path, 0, '', 'package.json 无法解析'));
    }
  }
  const hasStartFile = START_FILES.some((name) =>
    files.some((f) => f.path === name || f.path.endsWith(`/${name}`)),
  );
  if (!hasStartScript && !hasStartFile) {
    findings.push(makeFinding('START_SCRIPT_MISSING', 'startup', 'medium', '(root)', 0, '', '未发现明确的启动命令或启动脚本'));
  }
  const hasContainer = files.some((f) => /(^|\/)(Dockerfile|docker-compose)/i.test(f.path));
  const hasCi = files.some((f) => f.path.startsWith('.github/workflows/') || f.path.startsWith('.gitlab-ci'));
  if (!hasContainer && !hasCi) {
    findings.push(makeFinding('START_CONTAINER_CI_MISSING', 'startup', 'low', '(root)', 0, '', '未发现 Docker 或 CI 配置'));
  }

  // C. Windows 专用脚本
  for (const file of files) {
    if (WINDOWS_SCRIPT_EXT.includes(path.extname(file.path).toLowerCase())) {
      findings.push(
        makeFinding('CROSSPLATFORM_WINDOWS_SCRIPT', 'crossplatform', 'medium', file.path, 0, file.path, 'Windows 专用脚本，其他平台无法直接执行'),
      );
    }
  }

  // D. 安全：文件级风险
  for (const file of files) {
    const base = path.basename(file.path);
    if (ENV_FILE_RE.test(base) && !ENV_SAFE_RE.test(base)) {
      findings.push(
        makeFinding('SECURITY_ENV_COMMITTED', 'security', 'high', file.path, 0, base, '.env 文件被提交入库，可能包含真实密钥'),
      );
    }
  }
  const gitignore = files.find((f) => f.path === '.gitignore');
  if (!gitignore) {
    findings.push(makeFinding('SECURITY_GITIGNORE_MISSING', 'security', 'medium', '(root)', 0, '', '缺少 .gitignore，无法阻止 .env 等敏感文件入库'));
  } else {
    const content = await readText(root, gitignore.path);
    if (!/^\s*\.env(?:\*|\.[A-Za-z]|\s*$)/im.test(content)) {
      findings.push(makeFinding('SECURITY_GITIGNORE_ENV_MISSING', 'security', 'medium', gitignore.path, 0, '', '.gitignore 未忽略 .env 文件'));
    }
  }

  // 逐行扫描密钥与硬编码路径
  for (const file of files) {
    if (!file.isText || file.size > MAX_SCAN_FILE_SIZE) continue;
    const basename = path.basename(file.path).toLowerCase();
    if (basename.includes('lock') || basename.endsWith('.min.js')) continue;
    const content = await readText(root, file.path);
    if (!content) continue;
    const isDoc = DOC_EXT.includes(path.extname(file.path).toLowerCase());
    let inCodeBlock = false;
    const lines = content.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (isDoc) {
        if (/^\s*(```|~~~)/.test(line)) {
          inCodeBlock = !inCodeBlock;
          continue;
        }
        if (!inCodeBlock) continue;
      }
      for (const finding of applyLineRules(line)) {
        findings.push({ ...finding, file: file.path, line: index + 1 });
      }
    }
  }

  return findings;
}
