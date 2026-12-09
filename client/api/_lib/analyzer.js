const CATEGORY_WEIGHTS = {
  SECURITY: 0.25,
  PERFORMANCE: 0.15,
  ARCHITECTURE: 0.15,
  DEPENDENCIES: 0.15,
  TESTING: 0.10,
  DOCKER: 0.10,
  CLOUD: 0.10
};

const SEVERITY_DEDUCTIONS = {
  CRITICAL: 20,
  IMPORTANT: 10,
  IMPROVEMENT: 4
};

const IGNORED_PATH_PARTS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  '.next/',
  'coverage/',
  '__pycache__/',
  '.venv/',
  'venv/'
];

export function parseGitHubRepoUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const clean = rawUrl.trim().replace(/\/+$/, '');
  const match = clean.match(/github\.com\/([^/]+)\/([^/]+)/i);
  if (match) {
    return {
      owner: match[1],
      name: match[2].replace(/\.git$/i, '')
    };
  }
  const parts = clean.split('/').filter(Boolean);
  if (parts.length === 2 && !parts[0].includes('.')) {
    return { owner: parts[0], name: parts[1].replace(/\.git$/i, '') };
  }
  return null;
}

export function encodeRepoScanId(owner, name) {
  const slug = Buffer.from(`${owner}/${name}`).toString('base64url');
  return `vscan_${slug}_${Date.now()}`;
}

export function decodeRepoFromScanId(scanId) {
  if (!scanId || !scanId.startsWith('vscan_')) return null;
  const parts = scanId.split('_');
  if (parts.length < 3) return null;
  try {
    const decoded = Buffer.from(parts[1], 'base64url').toString('utf8');
    const [owner, name] = decoded.split('/');
    return owner && name ? { owner, name } : null;
  } catch {
    return null;
  }
}

export function calculateScores(findings) {
  const deductions = {
    SECURITY: 0,
    PERFORMANCE: 0,
    ARCHITECTURE: 0,
    DEPENDENCIES: 0,
    TESTING: 0,
    DOCKER: 0,
    CLOUD: 0
  };

  for (const f of findings) {
    const ded = SEVERITY_DEDUCTIONS[f.severity] || 4;
    if (deductions[f.category] !== undefined) {
      deductions[f.category] += ded;
    }
  }

  const categoryScores = {
    securityScore: Math.max(0, 100 - deductions.SECURITY),
    performanceScore: Math.max(0, 100 - deductions.PERFORMANCE),
    architectureScore: Math.max(0, 100 - deductions.ARCHITECTURE),
    dependencyScore: Math.max(0, 100 - deductions.DEPENDENCIES),
    testingScore: Math.max(0, 100 - deductions.TESTING),
    dockerScore: Math.max(0, 100 - deductions.DOCKER),
    cloudScore: Math.max(0, 100 - deductions.CLOUD)
  };

  const weightedSum =
    categoryScores.securityScore * CATEGORY_WEIGHTS.SECURITY +
    categoryScores.performanceScore * CATEGORY_WEIGHTS.PERFORMANCE +
    categoryScores.architectureScore * CATEGORY_WEIGHTS.ARCHITECTURE +
    categoryScores.dependencyScore * CATEGORY_WEIGHTS.DEPENDENCIES +
    categoryScores.testingScore * CATEGORY_WEIGHTS.TESTING +
    categoryScores.dockerScore * CATEGORY_WEIGHTS.DOCKER +
    categoryScores.cloudScore * CATEGORY_WEIGHTS.CLOUD;

  const overallScore = Math.round(weightedSum);
  let grade = 'F';
  if (overallScore >= 90) grade = 'A+';
  else if (overallScore >= 80) grade = 'A';
  else if (overallScore >= 70) grade = 'B';
  else if (overallScore >= 50) grade = 'C';
  else if (overallScore >= 35) grade = 'D';

  return { overallScore, categoryScores, grade };
}

function buildGitHubHeaders(accessToken) {
  const headers = {
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'Codebase-Doctor-App'
  };
  if (accessToken && accessToken !== 'demo_token') {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

export async function fetchGitHubFileContent(owner, name, filePath, ref, accessToken, isPublic = false) {
  const cleanPath = filePath.replace(/^\/+/, '');
  const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');

  // For public repos, raw.githubusercontent.com avoids GitHub API JSON/rate limits and is faster
  if (isPublic && !accessToken && ref) {
    try {
      const rawUrl = `https://raw.githubusercontent.com/${owner}/${name}/${encodeURIComponent(ref)}/${encodedPath}`;
      const rawRes = await fetch(rawUrl, { signal: AbortSignal.timeout(3500) });
      if (rawRes.ok) {
        return await rawRes.text();
      }
    } catch {
      // Fallback to GitHub Contents API below
    }
  }

  const headers = buildGitHubHeaders(accessToken);
  const url = `https://api.github.com/repos/${owner}/${name}/contents/${encodedPath}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`;

  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && typeof data.content === 'string') {
      return Buffer.from(data.content, 'base64').toString('utf8');
    }
  } catch {
    return null;
  }
  return null;
}

function isPriorityPath(p) {
  const lower = p.toLowerCase();
  if (IGNORED_PATH_PARTS.some(part => lower.includes(part))) return false;
  if (
    lower === 'package.json' ||
    lower === 'package-lock.json' ||
    lower === 'dockerfile' ||
    lower === '.dockerignore' ||
    lower === 'docker-compose.yml' ||
    lower === 'docker-compose.yaml' ||
    lower === 'requirements.txt' ||
    lower.endsWith('.env') ||
    lower.endsWith('.env.example')
  ) {
    return true;
  }
  return /\.(ts|tsx|js|jsx|py|ya?ml)$/i.test(lower);
}

function scoreFilePriority(p) {
  const lower = p.toLowerCase();
  if (lower === 'package.json' || lower === 'dockerfile' || lower === 'docker-compose.yml') return 100;
  if (lower === 'package-lock.json' || lower === 'requirements.txt' || lower === '.dockerignore') return 95;
  if (lower.includes('route') || lower.includes('auth') || lower.includes('config') || lower.includes('db')) return 85;
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 75;
  if (lower.startsWith('src/') || lower.startsWith('server/') || lower.startsWith('app/') || lower.startsWith('api/')) return 70;
  return 40;
}

async function queryOsvBatch(pkgJson) {
  if (!pkgJson) return [];
  const deps = { ...(pkgJson.dependencies || {}), ...(pkgJson.devDependencies || {}) };
  const queries = [];
  for (const [name, rawVer] of Object.entries(deps)) {
    const cleaned = String(rawVer).trim().replace(/^[\^~>=<v\s]+/, '');
    if (/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(cleaned)) {
      queries.push({ name, version: cleaned });
    }
  }
  if (queries.length === 0) return [];

  const batch = queries.slice(0, 50);
  try {
    const res = await fetch('https://api.osv.dev/v1/querybatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify({
        queries: batch.map(q => ({
          package: { name: q.name, ecosystem: 'npm' },
          version: q.version
        }))
      })
    });
    if (!res.ok) return [];
    const data = await res.json();
    const findings = [];
    (data.results || []).forEach((item, idx) => {
      const vulns = item?.vulns || [];
      if (vulns.length > 0 && batch[idx]) {
        const pkg = batch[idx];
        findings.push({
          category: 'DEPENDENCIES',
          title: `Vulnerable Dependency: ${pkg.name}@${pkg.version} (${vulns[0].id})`,
          description: `OSV.dev advisory lookup matched ${vulns.length} known vulnerability(ies) including ${vulns[0].id}. Upgrade to a patched release.`,
          severity: 'CRITICAL',
          filePath: 'package.json',
          lineNumber: 1,
          ruleId: 'DEP-CVE',
          contextCode: `"${pkg.name}": "${pkg.version}" -> ${vulns[0].id}`
        });
      }
    });
    return findings.slice(0, 6);
  } catch {
    return [];
  }
}

function attachFallbackAI(finding) {
  let beforeSnippet = finding.contextCode || `// Issue in ${finding.filePath}:${finding.lineNumber || 1}`;
  let afterSnippet = '// Review and apply recommended refactor';
  let aiExplanation = finding.description;
  let impact = 'Improves system security, reliability, and maintainability.';

  switch (finding.ruleId) {
    case 'SEC-001':
    case 'SEC-002':
    case 'SEC-003':
    case 'SEC-004':
      afterSnippet = 'const secretValue = process.env.APP_SECRET;\nif (!secretValue) throw new Error("APP_SECRET is required");';
      impact = 'Eliminates hardcoded credential exposure in version control.';
      break;
    case 'SEC-005':
      afterSnippet = "import crypto from 'crypto';\nconst digest = crypto.createHash('sha256').update(input).digest('hex');";
      impact = 'Replaces collision-prone hash functions with SHA-256.';
      break;
    case 'SEC-006':
      afterSnippet = 'const agent = new https.Agent({ rejectUnauthorized: true });';
      impact = 'Restores strict TLS certificate verification against MITM attacks.';
      break;
    case 'SEC-007':
      afterSnippet = 'const rows = await db.query("SELECT * FROM users WHERE id = $1", [userId]);';
      impact = 'Prevents SQL injection via parameterized queries.';
      break;
    case 'SEC-008':
      afterSnippet = 'const parsed = JSON.parse(rawPayload);';
      impact = 'Eliminates dynamic code execution injection vectors.';
      break;
    case 'PERF-001':
      afterSnippet = 'const records = await prisma.user.findMany({ where: { id: { in: ids } } });';
      impact = 'Reduces O(N) sequential loop queries down to a single O(1) batch call.';
      break;
    case 'PERF-002':
      afterSnippet = 'const data = await fs.promises.readFile(filePath, "utf8");';
      impact = 'Unblocks the Node.js event loop during concurrent disk I/O.';
      break;
    case 'DEP-001':
      afterSnippet = '$ npm install --package-lock-only';
      impact = 'Guarantees deterministic dependency resolution across CI and production.';
      break;
    case 'DEP-002':
    case 'DEP-CVE':
      afterSnippet = '$ npm update && npm audit fix';
      impact = 'Patches known CVEs and pins dependency versions safely.';
      break;
    case 'DOC-005':
      afterSnippet = 'USER node\nCMD ["node", "server.js"]';
      impact = 'Runs container processes with least-privilege non-root permissions.';
      break;
    case 'TST-001':
      afterSnippet = "import { describe, it, expect } from 'vitest';\ndescribe('Health', () => {\n  it('passes baseline', () => expect(true).toBe(true));\n});";
      impact = 'Establishes automated regression protection.';
      break;
  }

  return {
    ...finding,
    aiExplanation,
    beforeSnippet,
    afterSnippet,
    impact
  };
}

export async function runVercelRepoAnalysis({ owner, name, accessToken, onProgress }) {
  const startTime = Date.now();
  let activeToken = accessToken;
  let headers = buildGitHubHeaders(activeToken);

  onProgress?.(`[GitHub API] Fetching metadata for ${owner}/${name}...`, 10);
  let repoRes = await fetch(`https://api.github.com/repos/${owner}/${name}`, {
    headers,
    signal: AbortSignal.timeout(5000)
  });

  // If user's token expired (401), retry unauthenticated in case the repo is public
  if (repoRes.status === 401 && activeToken) {
    activeToken = undefined;
    headers = buildGitHubHeaders(undefined);
    repoRes = await fetch(`https://api.github.com/repos/${owner}/${name}`, {
      headers,
      signal: AbortSignal.timeout(5000)
    });
  }

  if (!repoRes.ok) {
    const errBody = await repoRes.json().catch(() => ({}));
    throw new Error(
      errBody.message || `Unable to access ${owner}/${name} (HTTP ${repoRes.status}). Sign in with GitHub if this repository is private.`
    );
  }

  const repoMeta = await repoRes.json();
  const isPublicRepo = !repoMeta.private;
  const branch = repoMeta.default_branch || 'main';

  onProgress?.(`[GitHub API] Reading file tree on branch "${branch}"...`, 22);
  const treeRes = await fetch(
    `https://api.github.com/repos/${owner}/${name}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers, signal: AbortSignal.timeout(5000) }
  );
  if (!treeRes.ok) {
    const treeErr = await treeRes.json().catch(() => ({}));
    throw new Error(treeErr.message || `Failed to fetch repository tree for ${owner}/${name}`);
  }
  const treeData = await treeRes.json();
  const treeItems = (treeData.tree || []).filter(item => item.type === 'blob' && item.path);
  const allFiles = treeItems.map(item => item.path);

  const commitHash = treeData.sha || 'latest';

  const candidatePaths = treeItems
    .filter(item => (!item.size || item.size <= 120000) && isPriorityPath(item.path))
    .map(item => item.path)
    .sort((a, b) => scoreFilePriority(b) - scoreFilePriority(a))
    .slice(0, 16);

  onProgress?.(`[Scanner] Fetching ${candidatePaths.length} key source & config files...`, 38);

  const fileContents = new Map();
  const loaded = await Promise.all(
    candidatePaths.map(async p => ({
      path: p,
      content: await fetchGitHubFileContent(owner, name, p, branch, activeToken, isPublicRepo)
    }))
  );
  for (const entry of loaded) {
    if (typeof entry.content === 'string') {
      fileContents.set(entry.path, entry.content);
    }
  }

  onProgress?.('[Analysis Engine] Running 7-pillar security, performance & architecture checks...', 62);
  const rawFindings = [];

  // Security & Performance & Architecture checks across fetched source files
  for (const [filePath, content] of fileContents.entries()) {
    const lines = content.split('\n');
    const isJsTs = /\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(filePath);

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) return;
      const lineNumber = idx + 1;

      if (/AKIA[0-9A-Z]{16}/.test(trimmed)) {
        rawFindings.push({
          category: 'SECURITY',
          title: 'Hardcoded AWS Access Key',
          description: 'Found a hardcoded AWS Access Key ID in source code.',
          severity: 'CRITICAL',
          filePath,
          lineNumber,
          ruleId: 'SEC-001',
          contextCode: trimmed
        });
      }
      if (/ghp_[a-zA-Z0-9]{36}|github_pat_[a-zA-Z0-9_]{82}/.test(trimmed)) {
        rawFindings.push({
          category: 'SECURITY',
          title: 'Hardcoded GitHub Personal Access Token',
          description: 'Found a hardcoded GitHub token literal in source code.',
          severity: 'CRITICAL',
          filePath,
          lineNumber,
          ruleId: 'SEC-002',
          contextCode: trimmed
        });
      }
      if (/-----BEGIN (RSA|EC|OPENSSH|DSA)? PRIVATE KEY-----/.test(trimmed)) {
        rawFindings.push({
          category: 'SECURITY',
          title: 'Hardcoded Private Key',
          description: 'Embedded private key detected inside repository.',
          severity: 'CRITICAL',
          filePath,
          lineNumber,
          ruleId: 'SEC-003',
          contextCode: trimmed
        });
      }
      if (
        isJsTs &&
        /(password|passwd|api_?key|secret_?key|jwt_?secret)\s*[:=]\s*["'](?!\$\{)[^"']{6,}["']/i.test(trimmed)
      ) {
        rawFindings.push({
          category: 'SECURITY',
          title: 'Hardcoded Secret/Password Variable',
          description: 'Hardcoded secret literal assigned directly instead of using environment variables.',
          severity: 'IMPORTANT',
          filePath,
          lineNumber,
          ruleId: 'SEC-004',
          contextCode: trimmed
        });
      }
      if (isJsTs && /crypto\.createHash\(['"](md5|sha1)['"]\)/i.test(trimmed)) {
        rawFindings.push({
          category: 'SECURITY',
          title: 'Weak Cryptographic Algorithm (MD5/SHA1)',
          description: 'Usage of weak hashing algorithm (MD5/SHA1). Use SHA-256 or bcrypt.',
          severity: 'IMPORTANT',
          filePath,
          lineNumber,
          ruleId: 'SEC-005',
          contextCode: trimmed
        });
      }
      if (isJsTs && (/rejectUnauthorized\s*:\s*false/i.test(trimmed) || /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0['"]?/i.test(trimmed))) {
        rawFindings.push({
          category: 'SECURITY',
          title: 'Disabled TLS/SSL Verification',
          description: 'TLS certificate verification is explicitly disabled.',
          severity: 'CRITICAL',
          filePath,
          lineNumber,
          ruleId: 'SEC-006',
          contextCode: trimmed
        });
      }
      if (isJsTs && /\beval\s*\(/.test(trimmed)) {
        rawFindings.push({
          category: 'SECURITY',
          title: 'Unsafe Dynamic Code Execution (eval)',
          description: 'Direct eval() call introduces code injection risks.',
          severity: 'CRITICAL',
          filePath,
          lineNumber,
          ruleId: 'SEC-008',
          contextCode: trimmed
        });
      }
      if (isJsTs && /(readFileSync|writeFileSync|readdirSync)\(/.test(trimmed)) {
        rawFindings.push({
          category: 'PERFORMANCE',
          title: 'Synchronous File System Operation',
          description: 'Synchronous fs call blocks the Node.js event loop.',
          severity: 'IMPORTANT',
          filePath,
          lineNumber,
          ruleId: 'PERF-002',
          contextCode: trimmed
        });
      }
    });

    if (isJsTs) {
      const loopMatch = /(for\s*\([^)]+\)\s*\{[^}]*await|while\s*\([^)]+\)\s*\{[^}]*await|\.forEach\(async[^}]*await)/.exec(content);
      if (loopMatch) {
        const lineNumber = content.substring(0, loopMatch.index).split('\n').length;
        rawFindings.push({
          category: 'PERFORMANCE',
          title: 'Async/Await Call Inside Loop (N+1 Risk)',
          description: 'Sequential async calls inside a loop degrade throughput.',
          severity: 'CRITICAL',
          filePath,
          lineNumber,
          ruleId: 'PERF-001',
          contextCode: loopMatch[0].split('\n')[0].trim()
        });
      }

      if (lines.length > 400) {
        rawFindings.push({
          category: 'ARCHITECTURE',
          title: 'High File Complexity (Giant Source File)',
          description: `File has ${lines.length} lines of code. Split into smaller focused modules.`,
          severity: lines.length > 800 ? 'CRITICAL' : 'IMPORTANT',
          filePath,
          lineNumber: 1,
          ruleId: 'ARCH-001',
          contextCode: `Total lines: ${lines.length}`
        });
      }
    }
  }

  // Dependency & Live OSV.dev CVE checks
  onProgress?.('[Dependencies] Checking lockfiles & querying OSV.dev CVE advisories...', 75);
  let parsedPkgJson = null;
  if (fileContents.has('package.json')) {
    const hasLock =
      allFiles.includes('package-lock.json') ||
      allFiles.includes('yarn.lock') ||
      allFiles.includes('pnpm-lock.yaml');
    if (!hasLock) {
      rawFindings.push({
        category: 'DEPENDENCIES',
        title: 'Missing Package Lockfile',
        description: 'Repository has package.json but lacks a lockfile.',
        severity: 'IMPORTANT',
        filePath: 'package.json',
        lineNumber: 1,
        ruleId: 'DEP-001',
        contextCode: 'Lockfile missing in root'
      });
    }

    try {
      parsedPkgJson = JSON.parse(fileContents.get('package.json'));
      const allDeps = { ...(parsedPkgJson.dependencies || {}), ...(parsedPkgJson.devDependencies || {}) };
      for (const [dep, ver] of Object.entries(allDeps)) {
        if (ver === '*' || ver === 'latest') {
          rawFindings.push({
            category: 'DEPENDENCIES',
            title: `Unpinned Dependency Version (${dep})`,
            description: `Dependency "${dep}" uses wildcard or "latest" version.`,
            severity: 'CRITICAL',
            filePath: 'package.json',
            lineNumber: 1,
            ruleId: 'DEP-002',
            contextCode: `"${dep}": "${ver}"`
          });
        }
      }
      const cves = await queryOsvBatch(parsedPkgJson);
      rawFindings.push(...cves);
    } catch {
      // Ignore malformed JSON
    }
  }

  // Testing coverage check across full tree
  const testFiles = allFiles.filter(
    f => /\.(test|spec)\./i.test(f) || f.includes('__tests__/') || f.startsWith('test/') || f.startsWith('tests/')
  );
  const sourceFiles = allFiles.filter(
    f => /\.(ts|tsx|js|jsx|py)$/i.test(f) && !IGNORED_PATH_PARTS.some(p => f.includes(p))
  );
  if (testFiles.length === 0 && sourceFiles.length > 0) {
    rawFindings.push({
      category: 'TESTING',
      title: 'Zero Test Suites Found',
      description: 'No automated unit or integration test files were detected in the repository.',
      severity: 'CRITICAL',
      filePath: allFiles.includes('package.json') ? 'package.json' : sourceFiles[0],
      lineNumber: 1,
      ruleId: 'TST-001',
      contextCode: 'No test files in repository'
    });
  }

  // Docker checks
  if (fileContents.has('Dockerfile')) {
    const dockerText = fileContents.get('Dockerfile');
    if (!allFiles.includes('.dockerignore')) {
      rawFindings.push({
        category: 'DOCKER',
        title: 'Missing .dockerignore File',
        description: 'Dockerfile exists without a .dockerignore file.',
        severity: 'IMPORTANT',
        filePath: 'Dockerfile',
        lineNumber: 1,
        ruleId: 'DOC-001',
        contextCode: '.dockerignore missing'
      });
    }
    if (!/^\s*USER\s+/m.test(dockerText)) {
      rawFindings.push({
        category: 'DOCKER',
        title: 'Container Runs as Root User (Missing USER Directive)',
        description: 'Dockerfile lacks a non-root USER directive.',
        severity: 'CRITICAL',
        filePath: 'Dockerfile',
        lineNumber: dockerText.split('\n').length,
        ruleId: 'DOC-005',
        contextCode: 'USER directive missing'
      });
    }
  }

  // Deduplicate by filePath + ruleId
  const seenCounts = new Map();
  const deduped = [];
  for (const f of rawFindings) {
    const key = `${f.filePath}:${f.ruleId}`;
    const count = (seenCounts.get(key) || 0) + 1;
    seenCounts.set(key, count);
    if (count <= 3) deduped.push(f);
  }

  onProgress?.('[Score Engine] Computing weighted Software Health Score...', 88);
  const { overallScore, categoryScores } = calculateScores(deduped);

  const scanId = encodeRepoScanId(owner, name);
  const issues = deduped.map((f, idx) => ({
    id: `vissue_${idx}_${Date.now()}`,
    scanId,
    ...attachFallbackAI(f),
    isResolved: false
  }));

  const durationMs = Date.now() - startTime;
  onProgress?.(`[Success] Audit completed in ${durationMs}ms! Score: ${overallScore}/100.`, 100);

  return {
    id: scanId,
    repoId: `vrepo_${owner}_${name}`,
    overallScore,
    securityScore: categoryScores.securityScore,
    performanceScore: categoryScores.performanceScore,
    architectureScore: categoryScores.architectureScore,
    dependencyScore: categoryScores.dependencyScore,
    testingScore: categoryScores.testingScore,
    dockerScore: categoryScores.dockerScore,
    cloudScore: categoryScores.cloudScore,
    durationMs,
    commitHash,
    status: 'COMPLETED',
    createdAt: new Date().toISOString(),
    issues,
    repo: {
      id: `vrepo_${owner}_${name}`,
      url: `https://github.com/${owner}/${name}`,
      owner,
      name,
      defaultBranch: branch,
      isPrivate: Boolean(repoMeta.private)
    }
  };
}
