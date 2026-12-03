import path from 'path';
import ts from 'typescript';
import { RawFinding } from '../../types';
import {
  JS_TS_EXTENSIONS,
  getCalleeName,
  parseASTFile,
  walkRepoFiles
} from '../../utils/astWalker';

const OTHER_LANG_EXTENSIONS = new Set(['.py', '.java', '.go']);
const HTTP_ROUTE_METHODS = new Set(['get', 'post', 'put', 'delete', 'patch']);

function isControlFlowNode(node: ts.Node): boolean {
  return (
    ts.isIfStatement(node) ||
    ts.isForStatement(node) ||
    ts.isForOfStatement(node) ||
    ts.isForInStatement(node) ||
    ts.isWhileStatement(node) ||
    ts.isDoStatement(node) ||
    ts.isSwitchStatement(node) ||
    ts.isTryStatement(node) ||
    ts.isConditionalExpression(node)
  );
}

function containsTryStatement(node: ts.Node): boolean {
  if (ts.isTryStatement(node)) return true;
  let found = false;
  ts.forEachChild(node, child => {
    if (!found && containsTryStatement(child)) {
      found = true;
    }
  });
  return found;
}

export async function analyzeArchitecture(repoDir: string): Promise<RawFinding[]> {
  const findings: RawFinding[] = [];
  const allExtensions = new Set([...JS_TS_EXTENSIONS, ...OTHER_LANG_EXTENSIONS]);

  await walkRepoFiles(repoDir, allExtensions, (fullPath, relPath, content) => {
    const ext = path.extname(fullPath).toLowerCase();
    const lines = content.split('\n');

    // 1. Giant File Check (>400 lines)
    if (lines.length > 400) {
      findings.push({
        category: 'ARCHITECTURE',
        title: 'High File Complexity (Giant Source File)',
        description: `File has ${lines.length} lines of code. Monolithic files violate single responsibility principle and hinder maintainability.`,
        severity: lines.length > 800 ? 'CRITICAL' : 'IMPORTANT',
        filePath: relPath,
        lineNumber: 1,
        ruleId: 'ARCH-001',
        contextCode: `Total lines: ${lines.length}`
      });
    }

    if (JS_TS_EXTENSIONS.has(ext)) {
      const parsed = parseASTFile(relPath, content);

      let maxDepth = 0;
      let deepestNode: ts.Node | null = null;
      const isRouteFile =
        relPath.includes('route') || relPath.includes('controller') || relPath.includes('api');

      function walk(node: ts.Node, depth: number) {
        const isFunctionBoundary =
          ts.isFunctionDeclaration(node) ||
          ts.isMethodDeclaration(node) ||
          ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node);

        let nextDepth = isFunctionBoundary ? 0 : depth;
        if (isControlFlowNode(node)) {
          // Don't double count `else if` chains
          const isElseIf =
            ts.isIfStatement(node) &&
            node.parent &&
            ts.isIfStatement(node.parent) &&
            node.parent.elseStatement === node;
          if (!isElseIf) {
            nextDepth += 1;
            if (nextDepth > maxDepth) {
              maxDepth = nextDepth;
              deepestNode = node;
            }
          }
        }

        // ARCH-003: Unhandled Express Async Route Handler
        if (isRouteFile && ts.isCallExpression(node)) {
          const callee = getCalleeName(node.expression);
          const [targetObj, method] = callee.split('.');
          if (
            (targetObj === 'app' || targetObj === 'router') &&
            HTTP_ROUTE_METHODS.has(method || '')
          ) {
            for (const arg of node.arguments) {
              const isFn = ts.isArrowFunction(arg) || ts.isFunctionExpression(arg);
              const isAsync =
                isFn && Boolean(arg.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword));
              if (isAsync && !containsTryStatement(arg.body)) {
                findings.push({
                  category: 'ARCHITECTURE',
                  title: 'Missing Try-Catch Error Boundary in Async Handler',
                  description: `Async Express route handler \`${callee}()\` lacks a try/catch block. Unhandled promise rejections can crash or hang the request.`,
                  severity: 'IMPORTANT',
                  filePath: relPath,
                  lineNumber: parsed.getLineNumber(node),
                  ruleId: 'ARCH-003',
                  contextCode: parsed.getLineText(node)
                });
              }
            }
          }
        }

        // ARCH-004: Empty Catch Block swallowing errors
        if (ts.isCatchClause(node) && node.block.statements.length === 0) {
          findings.push({
            category: 'ARCHITECTURE',
            title: 'Empty Catch Block (Silent Error Suppression)',
            description: 'Empty `catch` block silently discards runtime exceptions, making production failures difficult to trace.',
            severity: 'IMPROVEMENT',
            filePath: relPath,
            lineNumber: parsed.getLineNumber(node),
            ruleId: 'ARCH-004',
            contextCode: parsed.getNodeWindow(node, 1)
          });
        }

        ts.forEachChild(node, child => walk(child, nextDepth));
      }

      walk(parsed.sourceFile, 0);

      // ARCH-002: Report real AST control-flow nesting depth >= 5
      if (maxDepth >= 5 && deepestNode) {
        findings.push({
          category: 'ARCHITECTURE',
          title: 'Deep Control-Flow Nesting (Cyclomatic Complexity)',
          description: `AST analysis found control-flow nesting depth of ${maxDepth} levels. Flatten conditionals using early returns or helper functions.`,
          severity: 'IMPROVEMENT',
          filePath: relPath,
          lineNumber: parsed.getLineNumber(deepestNode),
          ruleId: 'ARCH-002',
          contextCode: parsed.getNodeWindow(deepestNode, 3)
        });
      }
      return;
    }

    // Fallback indentation check for non-JS/TS languages (.py, .java, .go)
    let maxIndent = 0;
    let maxIndentLine = 1;
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) return;
      const leadingSpaces = line.match(/^(\s{2}|\t)+/)?.[0]?.length || 0;
      if (leadingSpaces > maxIndent) {
        maxIndent = leadingSpaces;
        maxIndentLine = idx + 1;
      }
    });

    if (maxIndent >= 14) {
      const startIdx = Math.max(0, maxIndentLine - 4);
      const endIdx = Math.min(lines.length, maxIndentLine + 4);
      findings.push({
        category: 'ARCHITECTURE',
        title: 'Deep Code Block Nesting (Cyclomatic Complexity)',
        description: `File contains deeply nested logic blocks (level ${Math.floor(maxIndent / 2)}). Refactor nested conditionals into modular helper functions.`,
        severity: 'IMPROVEMENT',
        filePath: relPath,
        lineNumber: maxIndentLine,
        ruleId: 'ARCH-002',
        contextCode: lines.slice(startIdx, endIdx).join('\n')
      });
    }
  });

  return findings;
}
