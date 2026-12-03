import { Router, Request } from 'express';
import crypto from 'crypto';
import axios from 'axios';
import { prisma } from '../db';
import { config } from '../config';
import { cloneRepo } from '../services/gitService';
import { runFullAnalysis } from '../services/analyzers';
import { calculateScores } from '../utils/scoreCalculator';
import { enhanceFindingsWithAI } from '../services/aiService';
import { AIEnhancedIssue, CategoryScores } from '../types';

const router = Router();
const PR_COMMENT_MARKER = '<!-- codebase-doctor-pr-comment -->';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

function verifyGitHubSignature(req: RawBodyRequest): boolean {
  const secret = config.githubWebhookSecret.trim();
  if (!secret) {
    // Allow local dev testing when GITHUB_WEBHOOK_SECRET is unset
    return true;
  }

  const signatureHeader = req.headers['x-hub-signature-256'];
  if (typeof signatureHeader !== 'string' || !signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const payload = req.rawBody ?? Buffer.from(JSON.stringify(req.body || {}));
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}`;

  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuf, expBuf);
}

function buildPrCommentBody(params: {
  owner: string;
  name: string;
  commitHash: string;
  overallScore: number;
  grade: string;
  categoryScores: CategoryScores;
  issues: AIEnhancedIssue[];
}): string {
  const { owner, name, commitHash, overallScore, grade, categoryScores, issues } = params;
  const criticalCount = issues.filter(i => i.severity === 'CRITICAL').length;
  const importantCount = issues.filter(i => i.severity === 'IMPORTANT').length;
  const improvementCount = issues.filter(i => i.severity === 'IMPROVEMENT').length;
  const gatePassed = overallScore >= 70 && criticalCount === 0;

  const topIssues = issues
    .slice()
    .sort((a, b) => {
      const rank = { CRITICAL: 0, IMPORTANT: 1, IMPROVEMENT: 2 };
      return rank[a.severity] - rank[b.severity];
    })
    .slice(0, 8);

  const issueRows =
    topIssues.length > 0
      ? topIssues
          .map(
            i =>
              `| **${i.severity}** | ${i.category} | \`${i.filePath}:${i.lineNumber || 1}\` | ${i.title} |`
          )
          .join('\n')
      : '| PASS | ALL | — | Zero flaws detected across all 7 diagnostic pillars |';

  return `${PR_COMMENT_MARKER}
## Codebase Doctor — Automated PR Health Audit

**Repository:** \`${owner}/${name}\` (\`${commitHash.slice(0, 7)}\`)  
**Health Score:** **${overallScore} / 100** (Grade **${grade}**) — Quality Gate: **${gatePassed ? 'PASSED' : 'ACTION REQUIRED'}**

| Severity | Count |
|---|---:|
| CRITICAL | ${criticalCount} |
| IMPORTANT | ${importantCount} |
| IMPROVEMENT | ${improvementCount} |

### Category Breakdown
| Security | Performance | Architecture | Dependencies | Testing | Docker | Cloud |
|---:|---:|---:|---:|---:|---:|---:|
| ${categoryScores.securityScore} | ${categoryScores.performanceScore} | ${categoryScores.architectureScore} | ${categoryScores.dependencyScore} | ${categoryScores.testingScore} | ${categoryScores.dockerScore} | ${categoryScores.cloudScore} |

### Top Findings (${issues.length} total)
| Severity | Category | Location | Finding |
|---|---|---|---|
${issueRows}

[Open Interactive Dashboard](${config.frontendUrl}/dashboard)`;
}

async function reportResultsToGitHub(params: {
  token: string;
  owner: string;
  name: string;
  sha?: string;
  prNumber?: number;
  overallScore: number;
  grade: string;
  categoryScores: CategoryScores;
  issues: AIEnhancedIssue[];
}): Promise<void> {
  const { token, owner, name, sha, prNumber, overallScore, grade, categoryScores, issues } = params;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github.v3+json'
  };

  const criticalCount = issues.filter(i => i.severity === 'CRITICAL').length;
  const gatePassed = overallScore >= 70 && criticalCount === 0;

  // 1. Update Commit Status Check
  if (sha) {
    try {
      await axios.post(
        `https://api.github.com/repos/${owner}/${name}/statuses/${sha}`,
        {
          state: gatePassed ? 'success' : 'failure',
          target_url: `${config.frontendUrl}/dashboard`,
          description: `Score ${overallScore}/100 (${grade}) — ${criticalCount} critical issue(s)`,
          context: 'Codebase Doctor / Health Gate'
        },
        { headers, timeout: 8000 }
      );
    } catch (err: any) {
      console.warn(`[GitHub Webhook Engine] Failed to set commit status:`, err.response?.data?.message || err.message);
    }
  }

  // 2. Post or update PR Audit Comment
  if (prNumber) {
    const body = buildPrCommentBody({
      owner,
      name,
      commitHash: sha || 'latest',
      overallScore,
      grade,
      categoryScores,
      issues
    });

    try {
      const existingComments = await axios.get<Array<{ id: number; body?: string }>>(
        `https://api.github.com/repos/${owner}/${name}/issues/${prNumber}/comments?per_page=50`,
        { headers, timeout: 8000 }
      );
      const botComment = existingComments.data.find(c => c.body?.includes(PR_COMMENT_MARKER));

      if (botComment) {
        await axios.patch(
          `https://api.github.com/repos/${owner}/${name}/issues/comments/${botComment.id}`,
          { body },
          { headers, timeout: 8000 }
        );
      } else {
        await axios.post(
          `https://api.github.com/repos/${owner}/${name}/issues/${prNumber}/comments`,
          { body },
          { headers, timeout: 8000 }
        );
      }
      console.log(`[GitHub Webhook Engine] Posted PR #${prNumber} audit comment for ${owner}/${name}`);
    } catch (err: any) {
      console.warn(`[GitHub Webhook Engine] Failed to post PR comment:`, err.response?.data?.message || err.message);
    }
  }
}

// POST /api/webhooks/github - Receive GitHub Webhooks (push, pull_request)
router.post('/github', async (req: RawBodyRequest, res) => {
  if (!verifyGitHubSignature(req)) {
    console.warn('[GitHub Webhook Engine] Rejected request due to invalid X-Hub-Signature-256');
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  const event = req.headers['x-github-event'];
  console.log(`[GitHub Webhook Engine] Received verified GitHub Webhook Event: ${event}`);

  // Acknowledge webhook immediately to prevent GitHub timeout
  res.status(202).json({ received: true, event });

  const prAction = req.body?.action;
  const isSupportedPrEvent =
    event === 'pull_request' && ['opened', 'synchronize', 'reopened'].includes(prAction);

  if (event === 'push' || isSupportedPrEvent) {
    const repository = req.body?.repository;
    if (!repository) return;

    const owner = repository.owner?.login || repository.owner?.name;
    const name = repository.name;
    const repoUrl = repository.html_url || `https://github.com/${owner}/${name}`;
    const prNumber: number | undefined = req.body?.pull_request?.number;
    const targetSha: string | undefined = req.body?.pull_request?.head?.sha || req.body?.after;
    const targetBranch: string | undefined =
      req.body?.pull_request?.head?.ref ||
      (typeof req.body?.ref === 'string' ? req.body.ref.replace('refs/heads/', '') : undefined);

    if (!owner || !name) return;

    console.log(`[GitHub Webhook Engine] Processing automated audit trigger for ${owner}/${name}...`);

    try {
      let repo = await prisma.connectedRepo.findFirst({
        where: { owner, name },
        include: { user: true }
      });

      if (!repo) {
        repo = await prisma.connectedRepo.create({
          data: {
            url: repoUrl,
            owner,
            name
          },
          include: { user: true }
        });
      }

      const token = repo.user?.accessToken || config.githubBotToken || undefined;
      const startTime = Date.now();
      const { targetDir, commitHash, cleanup } = await cloneRepo(repoUrl, token, targetBranch);

      try {
        const rawFindings = await runFullAnalysis(targetDir);
        const { overallScore, categoryScores, grade } = calculateScores(rawFindings);
        const aiEnhancedIssues = await enhanceFindingsWithAI(rawFindings);
        const durationMs = Date.now() - startTime;

        const resolvedSha = targetSha || commitHash || 'webhook';

        const scan = await prisma.scan.create({
          data: {
            repoId: repo.id,
            overallScore,
            securityScore: categoryScores.securityScore,
            performanceScore: categoryScores.performanceScore,
            architectureScore: categoryScores.architectureScore,
            dependencyScore: categoryScores.dependencyScore,
            testingScore: categoryScores.testingScore,
            dockerScore: categoryScores.dockerScore,
            cloudScore: categoryScores.cloudScore,
            durationMs,
            commitHash: resolvedSha,
            status: 'COMPLETED',
            issues: {
              create: aiEnhancedIssues.map(issue => ({
                category: issue.category,
                title: String(issue.title),
                description: String(issue.description),
                severity: issue.severity,
                filePath: String(issue.filePath),
                lineNumber: issue.lineNumber || null,
                aiExplanation: String(issue.aiExplanation),
                beforeSnippet: issue.beforeSnippet ? String(issue.beforeSnippet) : null,
                afterSnippet: issue.afterSnippet ? String(issue.afterSnippet) : null,
                impact: issue.impact ? String(issue.impact) : null,
                ruleId: issue.ruleId ? String(issue.ruleId) : null
              }))
            }
          }
        });

        console.log(`[GitHub Webhook Engine] Completed automated scan #${scan.id} for ${owner}/${name}. Score: ${overallScore}/100 (${grade}).`);

        if (token) {
          await reportResultsToGitHub({
            token,
            owner,
            name,
            sha: resolvedSha,
            prNumber,
            overallScore,
            grade,
            categoryScores,
            issues: aiEnhancedIssues
          });
        }
      } finally {
        await cleanup();
      }
    } catch (err: any) {
      console.error('[GitHub Webhook Engine] Automated scan failed:', err.message);
    }
  }
});

export default router;
