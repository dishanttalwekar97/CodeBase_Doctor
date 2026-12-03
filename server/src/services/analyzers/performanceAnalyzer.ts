import ts from 'typescript';
import { RawFinding } from '../../types';
import {
  JS_TS_EXTENSIONS,
  getCalleeName,
  parseASTFile,
  walkRepoFiles
} from '../../utils/astWalker';

const SYNC_FS_METHODS = new Set([
  'readFileSync',
  'writeFileSync',
  'readdirSync',
  'appendFileSync',
  'copyFileSync',
  'mkdirSync',
  'rmSync'
]);

const ARRAY_ITERATION_METHODS = new Set(['forEach', 'map', 'filter', 'reduce']);

function isLoopStatement(node: ts.Node): boolean {
  return (
    ts.isForStatement(node) ||
    ts.isForOfStatement(node) ||
    ts.isForInStatement(node) ||
    ts.isWhileStatement(node) ||
    ts.isDoStatement(node)
  );
}

function isAsyncLoopCallback(node: ts.Node): boolean {
  if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) return false;
  const isAsync = Boolean(node.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword));
  if (!isAsync) return false;

  const parent = node.parent;
  if (!parent || !ts.isCallExpression(parent)) return false;
  const callee = getCalleeName(parent.expression);
  const method = callee.split('.').pop() || '';
  return ARRAY_ITERATION_METHODS.has(method);
}

export async function analyzePerformance(repoDir: string): Promise<RawFinding[]> {
  const findings: RawFinding[] = [];

  await walkRepoFiles(repoDir, JS_TS_EXTENSIONS, (_fullPath, relPath, content) => {
    const parsed = parseASTFile(relPath, content);
    const reported = new Set<string>();

    const pushUnique = (finding: RawFinding) => {
      const key = `${finding.ruleId}:${finding.lineNumber}`;
      if (reported.has(key)) return;
      reported.add(key);
      findings.push(finding);
    };

    function walk(node: ts.Node, insideLoop: boolean) {
      // If we enter a new function definition that is NOT an async .map/.forEach callback,
      // reset insideLoop so inner helper declarations don't inherit outer loop context.
      const isFunctionBoundary =
        ts.isFunctionDeclaration(node) ||
        ts.isMethodDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node);

      let nextInsideLoop = insideLoop;
      if (isLoopStatement(node) || isAsyncLoopCallback(node)) {
        nextInsideLoop = true;
      } else if (isFunctionBoundary) {
        nextInsideLoop = false;
      }

      // PERF-001: await expression inside a loop or async array iteration callback
      if (ts.isAwaitExpression(node) && nextInsideLoop) {
        pushUnique({
          category: 'PERFORMANCE',
          title: 'Async/Await Call Inside Loop (N+1 Risk)',
          description: 'AST detected an `await` expression inside a loop or async iterator. Batch database queries or use `Promise.all()` to prevent sequential N+1 latency.',
          severity: 'CRITICAL',
          filePath: relPath,
          lineNumber: parsed.getLineNumber(node),
          ruleId: 'PERF-001',
          contextCode: parsed.getNodeWindow(node, 1)
        });
      }

      if (ts.isCallExpression(node)) {
        const callee = getCalleeName(node.expression);
        const methodName = callee.split('.').pop() || '';

        // PERF-002: Synchronous File System Operation
        if (
          SYNC_FS_METHODS.has(methodName) &&
          (callee.startsWith('fs.') || callee.includes('.fs.') || callee === methodName)
        ) {
          pushUnique({
            category: 'PERFORMANCE',
            title: 'Synchronous File System Operation',
            description: `Synchronous call \`${callee}()\` blocks the Node.js event loop. Replace with \`fs.promises\` async equivalent.`,
            severity: 'IMPORTANT',
            filePath: relPath,
            lineNumber: parsed.getLineNumber(node),
            ruleId: 'PERF-002',
            contextCode: parsed.getLineText(node)
          });
        }

        // PERF-003: Unbounded Prisma findMany() or SELECT * query
        if (callee.startsWith('prisma.') && methodName === 'findMany') {
          const arg = node.arguments[0];
          const isEmptyCall = node.arguments.length === 0;
          const isEmptyObject = Boolean(arg && ts.isObjectLiteralExpression(arg) && arg.properties.length === 0);
          if (isEmptyCall || isEmptyObject) {
            pushUnique({
              category: 'PERFORMANCE',
              title: 'Unbounded Database Query (findMany)',
              description: `\`${callee}()\` called without pagination (\`take\`) or \`where\` filter, risking unbounded memory usage on large tables.`,
              severity: 'IMPORTANT',
              filePath: relPath,
              lineNumber: parsed.getLineNumber(node),
              ruleId: 'PERF-003',
              contextCode: parsed.getLineText(node)
            });
          }
        }

        // PERF-004: setMaxListeners(0)
        if (methodName === 'setMaxListeners' && node.arguments.length > 0) {
          const firstArg = node.arguments[0];
          if (ts.isNumericLiteral(firstArg) && firstArg.text === '0') {
            pushUnique({
              category: 'PERFORMANCE',
              title: 'Memory Leak Risk: Disabling Event Listener Limits',
              description: '`setMaxListeners(0)` disables Node.js EventEmitter memory leak warnings.',
              severity: 'IMPROVEMENT',
              filePath: relPath,
              lineNumber: parsed.getLineNumber(node),
              ruleId: 'PERF-004',
              contextCode: parsed.getLineText(node)
            });
          }
        }
      }

      ts.forEachChild(node, child => walk(child, nextInsideLoop));
    }

    walk(parsed.sourceFile, false);
  });

  return findings;
}
