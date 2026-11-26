import type { Category, Severity } from '../types';

export interface PatternRule {
  ruleId: string;
  pattern: RegExp;
  label: string;
  category: Category;
  severity: Severity;
  redact: boolean;
}

/** 密钥类规则。文档文件只在代码块内判定，且占位符会被过滤。 */
export const SECRET_PATTERNS: PatternRule[] = [
  { ruleId: 'SECRET_SK', pattern: /sk-[A-Za-z0-9_-]{16,}/g, label: 'OpenAI 风格密钥 (sk-)', category: 'security', severity: 'high', redact: true },
  { ruleId: 'SECRET_AKID', pattern: /(?:AKIA[0-9A-Z]{16}|AKID[A-Za-z0-9]{8,})/g, label: 'AWS / AccessKey ID', category: 'security', severity: 'high', redact: true },
  { ruleId: 'SECRET_BEARER', pattern: /Bearer\s+[A-Za-z0-9._~-]{16,}/gi, label: 'Bearer Token', category: 'security', severity: 'high', redact: true },
  { ruleId: 'SECRET_PRIVATE_KEY', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g, label: '私钥文件头', category: 'security', severity: 'high', redact: true },
  { ruleId: 'SECRET_GITHUB_TOKEN', pattern: /gh[pousr]_[A-Za-z0-9]{36,}/g, label: 'GitHub Token', category: 'security', severity: 'high', redact: true },
  { ruleId: 'SECRET_GOOGLE_API', pattern: /AIza[0-9A-Za-z_-]{35}/g, label: 'Google API Key', category: 'security', severity: 'high', redact: true },
];

/** 硬编码路径规则。文档文件只在代码块内判定。 */
export const PATH_PATTERNS: PatternRule[] = [
  { ruleId: 'PATH_WINDOWS_DRIVE', pattern: /[A-Za-z]:[\\/][^\s'"<>]{2,}/g, label: 'Windows 绝对路径 (C:\\)', category: 'crossplatform', severity: 'medium', redact: false },
  { ruleId: 'PATH_UNC', pattern: /\\\\[A-Za-z0-9_.-]+\\[^\s'"<>]{2,}/g, label: 'UNC 网络路径 (\\\\server\\share)', category: 'crossplatform', severity: 'medium', redact: false },
  { ruleId: 'PATH_USERS', pattern: /\/Users\/[A-Za-z0-9._-]+/g, label: 'macOS 用户目录硬编码 (/Users/)', category: 'crossplatform', severity: 'medium', redact: false },
  { ruleId: 'PATH_HOME', pattern: /\/home\/[A-Za-z0-9._-]+/g, label: 'Linux 用户目录硬编码 (/home/)', category: 'crossplatform', severity: 'medium', redact: false },
  { ruleId: 'PATH_ABS_UNIX', pattern: /(?:^|[^\w])\/(?:opt|var|usr\/local)\/[A-Za-z0-9._-]+/g, label: 'Unix 绝对路径 (/opt/、/var/)', category: 'crossplatform', severity: 'medium', redact: false },
];

export const README_FILE_RE = /^README(?:\.[A-Za-z]+)?$/i;
export const README_SECTIONS: Array<{ key: string; label: string; pattern: RegExp }> = [
  { key: 'install', label: '安装/快速开始', pattern: /(?:^|\n)#{1,4}[^\n]*(?:install|setup|安装|快速开始|getting started)/i },
  { key: 'usage', label: '使用说明', pattern: /(?:^|\n)#{1,4}[^\n]*(?:usage|使用|how to)/i },
  { key: 'example', label: '示例', pattern: /(?:^|\n)#{1,4}[^\n]*(?:examples?|示例)/i },
  { key: 'license', label: '许可证', pattern: /(?:^|\n)#{1,4}[^\n]*(?:license|许可|授权)/i },
];

export const DEPENDENCY_FILES = [
  'package.json', 'requirements.txt', 'go.mod', 'pom.xml', 'build.gradle',
  'Cargo.toml', 'pyproject.toml', 'Gemfile', 'composer.json', 'Package.swift',
];
export const LOCK_FILES = [
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'go.sum',
  'Cargo.lock', 'poetry.lock', 'Pipfile.lock', 'composer.lock', 'Gemfile.lock',
];
export const START_FILES = ['Makefile', 'Dockerfile', 'docker-compose.yml', 'docker-compose.yaml', 'start.sh', 'run.sh'];
export const WINDOWS_SCRIPT_EXT = ['.bat', '.cmd', '.ps1', '.vbs'];
// 注意：.txt 多为密钥/配置清单，不能当作「仅扫代码块」的文档，否则会漏报真实密钥。
export const DOC_EXT = ['.md', '.mdx', '.rst', '.adoc'];
export const ENV_FILE_RE = /^\.env(?:\..+)?$/;
export const ENV_SAFE_RE = /^\.env\.(?:example|sample|template)(?:\..*)?$/i;

/** 明显占位符不算泄露，避免把文档示例当成真密钥。 */
export function isLikelyPlaceholder(value: string): boolean {
  const v = value.trim();
  if (/[<>{}]/.test(v)) return true;
  if (/^(?:sk-|ghp_|gho_|ghu_|ghs_|ghr_|AIza|AKIA|AKID)?[xX*_]{8,}$/.test(v)) return true;
  if (/^(?:your|my|the|some|dummy|fake|sample|example|test|demo)[_-]/i.test(v)) return true;
  if (/(?:_here|_xxx|placeholder|changeme|insert_key|replace_me)$/i.test(v)) return true;
  return false;
}

/** 密钥证据只保留前 4 后 4 位。 */
export function redactEvidence(value: string): string {
  if (value.length <= 8) return '****';
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}
