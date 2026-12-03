import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { RawFinding, Severity } from '../../types';

interface PackageQuery {
  name: string;
  version: string;
  ecosystem: 'npm' | 'PyPI';
  filePath: string;
  lineNumber: number;
}

interface OsvBatchResponse {
  results?: Array<{
    vulns?: Array<{ id: string; modified?: string }>;
  }>;
}

interface OsvVulnDetail {
  id: string;
  summary?: string;
  aliases?: string[];
  database_specific?: { severity?: string };
  affected?: Array<{
    ranges?: Array<{
      events?: Array<{ introduced?: string; fixed?: string }>;
    }>;
  }>;
}

function cleanSemver(raw: string): string | null {
  const cleaned = raw.trim().replace(/^[\^~>=<v\s]+/, '');
  return /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(cleaned) ? cleaned : null;
}

function extractNpmPackages(
  repoDir: string,
  pkgJson: any,
  pkgLines: string[]
): PackageQuery[] {
  const collected = new Map<string, PackageQuery>();
  const lockPath = path.join(repoDir, 'package-lock.json');

  // Prefer exact resolved versions from package-lock.json when present
  if (fs.existsSync(lockPath)) {
    try {
      const lockRaw = fs.readFileSync(lockPath, 'utf8');
      const lockJson = JSON.parse(lockRaw);
      const lockLines = lockRaw.split('\n');

      // lockfileVersion 2 / 3 (`packages` map)
      if (lockJson.packages && typeof lockJson.packages === 'object') {
        for (const [pkgKey, meta] of Object.entries<any>(lockJson.packages)) {
          if (!pkgKey.startsWith('node_modules/') || !meta?.version) continue;
          const name = pkgKey.replace(/^.*node_modules\//, '');
          if (!collected.has(name)) {
            const lineIdx = lockLines.findIndex(l => l.includes(`"${pkgKey}"`));
            collected.set(name, {
              name,
              version: String(meta.version),
              ecosystem: 'npm',
              filePath: 'package-lock.json',
              lineNumber: lineIdx >= 0 ? lineIdx + 1 : 1
            });
          }
        }
      } else if (lockJson.dependencies && typeof lockJson.dependencies === 'object') {
        // lockfileVersion 1
        for (const [name, meta] of Object.entries<any>(lockJson.dependencies)) {
          if (!meta?.version) continue;
          const lineIdx = lockLines.findIndex(l => l.includes(`"${name}"`));
          collected.set(name, {
            name,
            version: String(meta.version),
            ecosystem: 'npm',
            filePath: 'package-lock.json',
            lineNumber: lineIdx >= 0 ? lineIdx + 1 : 1
          });
        }
      }
    } catch {
      // Fall back to package.json below
    }
  }

  // Ensure direct dependencies from package.json are included if not already found
  if (pkgJson) {
    const directDeps = {
      ...(pkgJson.dependencies || {}),
      ...(pkgJson.devDependencies || {})
    };
    for (const [name, rawVer] of Object.entries(directDeps)) {
      if (collected.has(name)) continue;
      const semver = cleanSemver(String(rawVer));
      if (!semver) continue;
      const lineIdx = pkgLines.findIndex(l => l.includes(`"${name}"`));
      collected.set(name, {
        name,
        version: semver,
        ecosystem: 'npm',
        filePath: 'package.json',
        lineNumber: lineIdx >= 0 ? lineIdx + 1 : 1
      });
    }
  }

  return Array.from(collected.values());
}

function extractPythonPackages(repoDir: string): PackageQuery[] {
  const reqPath = path.join(repoDir, 'requirements.txt');
  if (!fs.existsSync(reqPath)) return [];

  const queries: PackageQuery[] = [];
  try {
    const lines = fs.readFileSync(reqPath, 'utf8').split('\n');
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const match = trimmed.match(/^([A-Za-z0-9_.-]+)==([A-Za-z0-9_.-]+)/);
      if (match) {
        queries.push({
          name: match[1],
          version: match[2],
          ecosystem: 'PyPI',
          filePath: 'requirements.txt',
          lineNumber: idx + 1
        });
      }
    });
  } catch {
    // Ignore read error
  }
  return queries;
}

function mapOsvSeverity(detail?: OsvVulnDetail): Severity {
  const raw = detail?.database_specific?.severity?.toUpperCase() || '';
  if (raw === 'CRITICAL' || raw === 'HIGH') return 'CRITICAL';
  if (raw === 'MODERATE' || raw === 'MEDIUM') return 'IMPORTANT';
  return 'IMPORTANT';
}

function extractFixedVersion(detail?: OsvVulnDetail): string | null {
  for (const aff of detail?.affected || []) {
    for (const range of aff.ranges || []) {
      for (const ev of range.events || []) {
        if (ev.fixed) return ev.fixed;
      }
    }
  }
  return null;
}

async function queryOsvVulnerabilities(packages: PackageQuery[]): Promise<RawFinding[]> {
  if (packages.length === 0) return [];

  // Cap batch size at 100 packages to keep scan latency fast
  const batch = packages.slice(0, 100);
  const findings: RawFinding[] = [];

  try {
    const batchRes = await axios.post<OsvBatchResponse>(
      'https://api.osv.dev/v1/querybatch',
      {
        queries: batch.map(pkg => ({
          package: { name: pkg.name, ecosystem: pkg.ecosystem },
          version: pkg.version
        }))
      },
      { timeout: 6000 }
    );

    const results = batchRes.data?.results || [];
    const vulnerablePackages: Array<{ pkg: PackageQuery; vulnIds: string[] }> = [];

    results.forEach((res, idx) => {
      const vulns = res.vulns || [];
      if (vulns.length > 0 && batch[idx]) {
        vulnerablePackages.push({
          pkg: batch[idx],
          vulnIds: vulns.map(v => v.id)
        });
      }
    });

    if (vulnerablePackages.length === 0) return [];

    // Fetch rich CVE metadata for up to 10 top vulnerabilities in parallel
    const topItems = vulnerablePackages.slice(0, 10);
    const details = await Promise.all(
      topItems.map(async item => {
        const primaryId = item.vulnIds[0];
        try {
          const detailRes = await axios.get<OsvVulnDetail>(
            `https://api.osv.dev/v1/vulns/${encodeURIComponent(primaryId)}`,
            { timeout: 3000 }
          );
          return { ...item, detail: detailRes.data };
        } catch {
          return { ...item, detail: undefined };
        }
      })
    );

    for (const item of details) {
      const primaryId = item.vulnIds[0];
      const cveAlias = item.detail?.aliases?.find(a => a.startsWith('CVE-'));
      const displayId = cveAlias || primaryId;
      const fixedVer = extractFixedVersion(item.detail);
      const extraCount = item.vulnIds.length - 1;
      const summaryText =
        item.detail?.summary ||
        `Known security vulnerability (${displayId}) reported in OSV database.`;

      findings.push({
        category: 'DEPENDENCIES',
        title: `Vulnerable Dependency: ${item.pkg.name}@${item.pkg.version} (${displayId})`,
        description: `${summaryText}${extraCount > 0 ? ` (+${extraCount} additional advisory)` : ''}${fixedVer ? ` Upgrade to >= ${fixedVer}.` : ''}`,
        severity: mapOsvSeverity(item.detail),
        filePath: item.pkg.filePath,
        lineNumber: item.pkg.lineNumber,
        ruleId: 'DEP-CVE',
        contextCode: `"${item.pkg.name}": "${item.pkg.version}" -> ${displayId}${fixedVer ? ` (fix: ${fixedVer})` : ''}`
      });
    }
  } catch (err: any) {
    console.warn(`[Dependency Analyzer] OSV.dev live CVE check skipped (${err.message})`);
  }

  return findings;
}

export async function analyzeDependencies(repoDir: string): Promise<RawFinding[]> {
  const findings: RawFinding[] = [];

  const packageJsonPath = path.join(repoDir, 'package.json');
  const packageLockPath = path.join(repoDir, 'package-lock.json');
  const yarnLockPath = path.join(repoDir, 'yarn.lock');
  const pnpmLockPath = path.join(repoDir, 'pnpm-lock.yaml');

  let parsedPkgJson: any = null;
  let pkgLines: string[] = [];

  if (fs.existsSync(packageJsonPath)) {
    // 1. Lockfile Check
    if (!fs.existsSync(packageLockPath) && !fs.existsSync(yarnLockPath) && !fs.existsSync(pnpmLockPath)) {
      findings.push({
        category: 'DEPENDENCIES',
        title: 'Missing Package Lockfile',
        description: 'Repository lacks a lockfile (`package-lock.json` or `yarn.lock`). Non-deterministic dependency builds create production risks.',
        severity: 'IMPORTANT',
        filePath: 'package.json',
        lineNumber: 1,
        ruleId: 'DEP-001',
        contextCode: 'Lockfile missing in root'
      });
    }

    try {
      const rawContent = await fs.promises.readFile(packageJsonPath, 'utf8');
      pkgLines = rawContent.split('\n');
      parsedPkgJson = JSON.parse(rawContent);

      const allDeps = {
        ...(parsedPkgJson.dependencies || {}),
        ...(parsedPkgJson.devDependencies || {})
      };

      // 2. Wildcard / Loose Specifiers & Deprecated Packages
      for (const [depName, version] of Object.entries(allDeps)) {
        const verStr = String(version);
        const lineNum = pkgLines.findIndex(l => l.includes(`"${depName}"`)) + 1;

        if (verStr === '*' || verStr === 'latest') {
          findings.push({
            category: 'DEPENDENCIES',
            title: `Unpinned Dependency Version (${depName})`,
            description: `Dependency "${depName}" uses wildcard or "latest" version. Unpinned packages can introduce breaking changes unexpectedly.`,
            severity: 'CRITICAL',
            filePath: 'package.json',
            lineNumber: lineNum > 0 ? lineNum : 1,
            ruleId: 'DEP-002',
            contextCode: `"${depName}": "${verStr}"`
          });
        }

        if (depName === 'request') {
          findings.push({
            category: 'DEPENDENCIES',
            title: 'Deprecated Package Usage: request',
            description: 'The `request` library was officially deprecated in 2020 and receives no security updates. Migrate to `axios` or native `fetch`.',
            severity: 'CRITICAL',
            filePath: 'package.json',
            lineNumber: lineNum > 0 ? lineNum : 1,
            ruleId: 'DEP-003',
            contextCode: `"${depName}": "${verStr}"`
          });
        }

        if (depName === 'moment') {
          findings.push({
            category: 'DEPENDENCIES',
            title: 'Legacy Package Usage: moment.js',
            description: 'Moment.js is in maintenance mode and adds significant bundle bloat. Migrate to `date-fns`, `dayjs`, or Luxon.',
            severity: 'IMPROVEMENT',
            filePath: 'package.json',
            lineNumber: lineNum > 0 ? lineNum : 1,
            ruleId: 'DEP-004',
            contextCode: `"${depName}": "${verStr}"`
          });
        }

        if (depName === 'uuid' && verStr.includes('3.3.')) {
          findings.push({
            category: 'DEPENDENCIES',
            title: 'Outdated Major Package Version (uuid)',
            description: 'Using legacy `uuid` v3. Modern projects should use `crypto.randomUUID()` or `uuid` v9+.',
            severity: 'IMPROVEMENT',
            filePath: 'package.json',
            lineNumber: lineNum > 0 ? lineNum : 1,
            ruleId: 'DEP-005',
            contextCode: `"${depName}": "${verStr}"`
          });
        }
      }
    } catch {
      findings.push({
        category: 'DEPENDENCIES',
        title: 'Malformed package.json File',
        description: 'Unable to parse package.json. File contains invalid JSON syntax.',
        severity: 'CRITICAL',
        filePath: 'package.json',
        lineNumber: 1,
        ruleId: 'DEP-000',
        contextCode: 'JSON Parse Error'
      });
    }
  }

  // 3. Live OSV.dev CVE Vulnerability Scan across npm & PyPI packages
  const npmPackages = parsedPkgJson ? extractNpmPackages(repoDir, parsedPkgJson, pkgLines) : [];
  const pythonPackages = extractPythonPackages(repoDir);
  const cveFindings = await queryOsvVulnerabilities([...npmPackages, ...pythonPackages]);
  findings.push(...cveFindings);

  return findings;
}
