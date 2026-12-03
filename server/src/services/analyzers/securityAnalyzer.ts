import path from 'path';
import ts from 'typescript';
import { RawFinding } from '../../types';
import {
  JS_TS_EXTENSIONS,
  getCalleeName,
  parseASTFile,
  visitAST,
  walkRepoFiles
} from '../../utils/astWalker';

const SECRET_VAR_NAME_REGEX = /^(password|passwd|api_?key|secret_?key|jwt_?secret|access_?token|auth_?secret)$/i;
const AWS_KEY_REGEX = /AKIA[0-9A-Z]{16}/;
const GITHUB_TOKEN_REGEX = /ghp_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{82}/;
const PRIVATE_KEY_REGEX = /-----BEGIN (RSA|EC|OPENSSH|DSA)? PRIVATE KEY-----/;
const SQL_VERB_REGEX = /\b(SELECT|INSERT|UPDATE|DELETE)\b/i;
const SQL_CLAUSE_REGEX = /\b(FROM|WHERE|INTO|SET|VALUES)\b/i;

const NON_AST_EXTENSIONS = new Set(['.json', '.py', '.env', '.yaml', '.yml', '.go', '.rs', '.java']);

function getAssignedIdentifierName(node: ts.Node): string {
  const parent = node.parent;
  if (!parent) return '';
  if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
    return parent.name.text;
  }
  if (ts.isPropertyAssignment(parent)) {
    if (ts.isIdentifier(parent.name) || ts.isStringLiteral(parent.name)) {
      return parent.name.text;
    }
  }
  if (
    ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    parent.right === node
  ) {
    if (ts.isIdentifier(parent.left)) return parent.left.text;
    if (ts.isPropertyAccessExpression(parent.left)) return parent.left.name.text;
  }
  return '';
}

function checkTemplateOrConcatSQL(node: ts.TemplateExpression | ts.BinaryExpression): boolean {
  if (ts.isTemplateExpression(node)) {
    const fullText = node.getText();
    return SQL_VERB_REGEX.test(fullText) && SQL_CLAUSE_REGEX.test(fullText) && node.templateSpans.length > 0;
  }

  // BinaryExpression with `+` where at least one side is a string literal containing SQL and another side is non-literal
  if (node.operatorToken.kind !== ts.SyntaxKind.PlusToken) return false;
  const fullText = node.getText();
  if (!SQL_VERB_REGEX.test(fullText) || !SQL_CLAUSE_REGEX.test(fullText)) return false;

  const hasDynamicExpr =
    !ts.isStringLiteralLike(node.left) || !ts.isStringLiteralLike(node.right);
  return hasDynamicExpr;
}

export async function analyzeSecurity(repoDir: string): Promise<RawFinding[]> {
  const findings: RawFinding[] = [];
  const allExtensions = new Set([...JS_TS_EXTENSIONS, ...NON_AST_EXTENSIONS]);

  await walkRepoFiles(
    repoDir,
    allExtensions,
    (fullPath, relPath, content) => {
      const ext = path.extname(fullPath).toLowerCase();

      if (JS_TS_EXTENSIONS.has(ext)) {
        const parsed = parseASTFile(relPath, content);
        const reportedLines = new Set<string>();

        const pushUnique = (finding: RawFinding) => {
          const key = `${finding.ruleId}:${finding.lineNumber}`;
          if (reportedLines.has(key)) return;
          reportedLines.add(key);
          findings.push(finding);
        };

        visitAST(parsed.sourceFile, node => {
          // 1. Inspect string literals & template literals (ignores comments automatically)
          if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
            const val = node.text;
            const lineNumber = parsed.getLineNumber(node);
            const contextCode = parsed.getLineText(node);

            if (AWS_KEY_REGEX.test(val)) {
              pushUnique({
                category: 'SECURITY',
                title: 'Hardcoded AWS Access Key',
                description: 'Found a hardcoded AWS Access Key ID in AST string literal. Hardcoded credentials can easily be leaked to public source control.',
                severity: 'CRITICAL',
                filePath: relPath,
                lineNumber,
                ruleId: 'SEC-001',
                contextCode
              });
            } else if (GITHUB_TOKEN_REGEX.test(val)) {
              pushUnique({
                category: 'SECURITY',
                title: 'Hardcoded GitHub Personal Access Token',
                description: 'Found a hardcoded GitHub Personal Access Token in source AST. This compromises repository and organization access.',
                severity: 'CRITICAL',
                filePath: relPath,
                lineNumber,
                ruleId: 'SEC-002',
                contextCode
              });
            } else if (PRIVATE_KEY_REGEX.test(val)) {
              pushUnique({
                category: 'SECURITY',
                title: 'Hardcoded Private Key',
                description: 'Found an embedded private key block in source code. Private keys must never be stored in codebase repositories.',
                severity: 'CRITICAL',
                filePath: relPath,
                lineNumber,
                ruleId: 'SEC-003',
                contextCode
              });
            } else {
              const targetName = getAssignedIdentifierName(node);
              if (
                targetName &&
                SECRET_VAR_NAME_REGEX.test(targetName) &&
                val.length >= 6 &&
                !val.startsWith('${') &&
                !/^(test|dummy|example|placeholder|changeme)$/i.test(val)
              ) {
                pushUnique({
                  category: 'SECURITY',
                  title: 'Hardcoded Secret/Password Variable',
                  description: `Hardcoded secret literal assigned to "${targetName}" instead of loading from process.env.`,
                  severity: 'IMPORTANT',
                  filePath: relPath,
                  lineNumber,
                  ruleId: 'SEC-004',
                  contextCode
                });
              }
            }
          }

          // 2. Weak cryptographic algorithm: crypto.createHash('md5' | 'sha1')
          if (ts.isCallExpression(node)) {
            const callee = getCalleeName(node.expression);
            if ((callee === 'crypto.createHash' || callee === 'createHash') && node.arguments.length > 0) {
              const firstArg = node.arguments[0];
              if (ts.isStringLiteralLike(firstArg) && /^(md5|sha1)$/i.test(firstArg.text)) {
                pushUnique({
                  category: 'SECURITY',
                  title: 'Weak Cryptographic Algorithm (MD5/SHA1)',
                  description: `Usage of weak hashing algorithm (${firstArg.text.toUpperCase()}) detected via AST call inspection. Use SHA-256 or bcrypt/argon2.`,
                  severity: 'IMPORTANT',
                  filePath: relPath,
                  lineNumber: parsed.getLineNumber(node),
                  ruleId: 'SEC-005',
                  contextCode: parsed.getLineText(node)
                });
              }
            }

            // 8. Dynamic code execution: eval(...)
            if (callee === 'eval') {
              pushUnique({
                category: 'SECURITY',
                title: 'Unsafe Dynamic Code Execution (eval)',
                description: 'Direct call to eval() executes arbitrary strings as code and introduces severe code-injection risks.',
                severity: 'CRITICAL',
                filePath: relPath,
                lineNumber: parsed.getLineNumber(node),
                ruleId: 'SEC-008',
                contextCode: parsed.getLineText(node)
              });
            }
          }

          // Unsafe dynamic new Function(...)
          if (ts.isNewExpression(node) && getCalleeName(node.expression) === 'Function') {
            pushUnique({
              category: 'SECURITY',
              title: 'Unsafe Dynamic Code Execution (new Function)',
              description: 'Constructing functions dynamically via new Function() introduces code-injection risks and prevents static optimization.',
              severity: 'IMPORTANT',
              filePath: relPath,
              lineNumber: parsed.getLineNumber(node),
              ruleId: 'SEC-008',
              contextCode: parsed.getLineText(node)
            });
          }

          // 3. Disabled TLS/SSL verification: { rejectUnauthorized: false } or NODE_TLS_REJECT_UNAUTHORIZED = '0'
          if (
            ts.isPropertyAssignment(node) &&
            (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
            node.name.text === 'rejectUnauthorized' &&
            node.initializer.kind === ts.SyntaxKind.FalseKeyword
          ) {
            pushUnique({
              category: 'SECURITY',
              title: 'Disabled TLS/SSL Verification',
              description: 'TLS certificate validation is explicitly disabled (rejectUnauthorized: false), exposing connections to MITM attacks.',
              severity: 'CRITICAL',
              filePath: relPath,
              lineNumber: parsed.getLineNumber(node),
              ruleId: 'SEC-006',
              contextCode: parsed.getLineText(node)
            });
          }

          if (
            ts.isBinaryExpression(node) &&
            node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            node.left.getText(parsed.sourceFile).includes('NODE_TLS_REJECT_UNAUTHORIZED') &&
            ts.isStringLiteralLike(node.right) &&
            node.right.text === '0'
          ) {
            pushUnique({
              category: 'SECURITY',
              title: 'Disabled TLS/SSL Verification',
              description: 'NODE_TLS_REJECT_UNAUTHORIZED is set to "0", disabling TLS certificate verification process-wide.',
              severity: 'CRITICAL',
              filePath: relPath,
              lineNumber: parsed.getLineNumber(node),
              ruleId: 'SEC-006',
              contextCode: parsed.getLineText(node)
            });
          }

          // 4. SQL injection via template literal interpolation or string concatenation
          if (
            (ts.isTemplateExpression(node) || ts.isBinaryExpression(node)) &&
            checkTemplateOrConcatSQL(node)
          ) {
            // Avoid reporting child binary expressions when parent binary expression already captures the SQL concat
            if (ts.isBinaryExpression(node) && node.parent && ts.isBinaryExpression(node.parent)) {
              return;
            }
            pushUnique({
              category: 'SECURITY',
              title: 'Potential SQL Injection Risk',
              description: 'Unescaped SQL query construction via template interpolation or string concatenation detected in AST.',
              severity: 'CRITICAL',
              filePath: relPath,
              lineNumber: parsed.getLineNumber(node),
              ruleId: 'SEC-007',
              contextCode: parsed.getLineText(node)
            });
          }
        });
        return;
      }

      // Non-JS/TS config/code fallback scanner (skipping comment lines)
      const lines = content.split('\n');
      const fallbackPatterns = [
        {
          id: 'SEC-001',
          name: 'Hardcoded AWS Access Key',
          regex: /AKIA[0-9A-Z]{16}/,
          severity: 'CRITICAL' as const,
          description: 'Found a hardcoded AWS Access Key ID in configuration/source file.'
        },
        {
          id: 'SEC-002',
          name: 'Hardcoded GitHub Personal Access Token',
          regex: /ghp_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{82}/,
          severity: 'CRITICAL' as const,
          description: 'Found a hardcoded GitHub Personal Access Token.'
        },
        {
          id: 'SEC-003',
          name: 'Hardcoded Private Key',
          regex: /-----BEGIN (RSA|EC|OPENSSH|DSA)? PRIVATE KEY-----/,
          severity: 'CRITICAL' as const,
          description: 'Found an embedded private key block in repository file.'
        },
        {
          id: 'SEC-004',
          name: 'Hardcoded Secret/Password Variable',
          regex: /(password|passwd|api_key|apikey|secret_key|jwt_secret)\s*[:=]\s*["']?(?!\$\{)[^"'\s]{6,}["']?/i,
          severity: 'IMPORTANT' as const,
          description: 'Plaintext secret or credential found in config/source file.'
        }
      ];

      for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

        for (const p of fallbackPatterns) {
          if (p.regex.test(trimmed)) {
            findings.push({
              category: 'SECURITY',
              title: p.name,
              description: p.description,
              severity: p.severity,
              filePath: relPath,
              lineNumber: i + 1,
              ruleId: p.id,
              contextCode: trimmed
            });
          }
        }
      }
    },
    true
  );

  return findings;
}
