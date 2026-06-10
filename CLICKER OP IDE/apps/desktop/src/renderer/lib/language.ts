/** Map a file path to a Monaco language id. */
const EXT_MAP: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  jsonc: 'json',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  md: 'markdown',
  markdown: 'markdown',
  py: 'python',
  rs: 'rust',
  go: 'go',
  java: 'java',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  rb: 'ruby',
  sh: 'shell',
  bash: 'shell',
  ps1: 'powershell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  xml: 'xml',
  sql: 'sql',
  swift: 'swift',
  kt: 'kotlin',
  dart: 'dart',
  vue: 'html',
  svelte: 'html',
};

const FILENAME_MAP: Record<string, string> = {
  dockerfile: 'dockerfile',
  '.gitignore': 'plaintext',
  '.npmrc': 'ini',
  '.env': 'ini',
};

export function languageFromPath(path: string): string {
  const name = (path.split(/[\\/]/).pop() ?? '').toLowerCase();
  if (FILENAME_MAP[name]) return FILENAME_MAP[name];
  const ext = name.includes('.') ? name.split('.').pop()! : '';
  return EXT_MAP[ext] ?? 'plaintext';
}

const ICON_MAP: Record<string, string> = {
  typescript: 'TS',
  javascript: 'JS',
  json: '{}',
  html: '<>',
  css: '#',
  markdown: 'M↓',
  python: 'PY',
  rust: 'RS',
  go: 'GO',
};

export function fileGlyph(language: string): string {
  return ICON_MAP[language] ?? '·';
}
