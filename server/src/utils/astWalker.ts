import fs from 'fs';
import path from 'path';
import ts from 'typescript';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  '__pycache__',
  '.venv',
  'venv'
]);

export const JS_TS_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);

function getScriptKind(filePath: string): ts.ScriptKind {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.ts') return ts.ScriptKind.TS;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
}

export interface ParsedASTFile {
  relPath: string;
  content: string;
  lines: string[];
  sourceFile: ts.SourceFile;
  getLineNumber: (node: ts.Node) => number;
  getLineText: (node: ts.Node) => string;
  getNodeWindow: (node: ts.Node, radius?: number) => string;
}

/**
 * Recursively walks repository files matching the provided extensions,
 * skipping build/dependency directories.
 */
export async function walkRepoFiles(
  repoDir: string,
  extensions: Set<string>,
  onFile: (fullPath: string, relPath: string, content: string) => void | Promise<void>,
  includeDotEnv = false
): Promise<void> {
  async function walk(dir: string) {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          await walk(fullPath);
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const isEnv = includeDotEnv && entry.name.startsWith('.env');
        if (extensions.has(ext) || isEnv) {
          try {
            const content = await fs.promises.readFile(fullPath, 'utf8');
            const relPath = path.relative(repoDir, fullPath).replace(/\\/g, '/');
            await onFile(fullPath, relPath, content);
          } catch {
            // Ignore unreadable or binary files
          }
        }
      }
    }
  }

  await walk(repoDir);
}

/**
 * Parses a JS/TS/JSX/TSX file into a TypeScript Compiler AST with line helpers.
 */
export function parseASTFile(relPath: string, content: string): ParsedASTFile {
  const sourceFile = ts.createSourceFile(
    relPath,
    content,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(relPath)
  );
  const lines = content.split('\n');

  const getLineNumber = (node: ts.Node): number => {
    const pos = node.getStart(sourceFile);
    return sourceFile.getLineAndCharacterOfPosition(pos).line + 1;
  };

  const getLineText = (node: ts.Node): string => {
    const lineIdx = Math.max(0, getLineNumber(node) - 1);
    return (lines[lineIdx] || '').trim();
  };

  const getNodeWindow = (node: ts.Node, radius = 2): string => {
    const lineIdx = Math.max(0, getLineNumber(node) - 1);
    const start = Math.max(0, lineIdx - radius);
    const end = Math.min(lines.length, lineIdx + radius + 1);
    return lines.slice(start, end).join('\n').trim();
  };

  return {
    relPath,
    content,
    lines,
    sourceFile,
    getLineNumber,
    getLineText,
    getNodeWindow
  };
}

/**
 * Traverses every AST node depth-first. Returning `false` skips descending into children.
 */
export function visitAST(node: ts.Node, visitor: (n: ts.Node) => boolean | void): void {
  const shouldContinue = visitor(node);
  if (shouldContinue === false) return;
  ts.forEachChild(node, child => visitAST(child, visitor));
}

/**
 * Extracts readable dotted callee text (e.g., "prisma.user.findMany", "fs.readFileSync").
 */
export function getCalleeName(expr: ts.Expression): string {
  if (ts.isIdentifier(expr)) return expr.text;
  if (ts.isPropertyAccessExpression(expr)) {
    const left = getCalleeName(expr.expression);
    return left ? `${left}.${expr.name.text}` : expr.name.text;
  }
  return '';
}
