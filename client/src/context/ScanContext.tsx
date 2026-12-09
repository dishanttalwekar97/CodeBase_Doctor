import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { ConnectedRepo, Scan } from '../types';
import { API_BASE_URL, IS_SERVERLESS_MODE, repoService, scanService } from '../services/api';
import { useAuth } from './AuthContext';

interface ScanContextType {
  repos: ConnectedRepo[];
  selectedRepo: ConnectedRepo | null;
  currentScan: Scan | null;
  loadingRepos: boolean;
  scanning: boolean;
  scanError: string | null;
  statusLogs: string[];
  progressPercent: number;
  selectRepo: (repo: ConnectedRepo) => void;
  fetchRepos: () => Promise<void>;
  triggerScan: (repoUrl?: string, repoId?: string) => Promise<Scan | null>;
  connectNewRepo: (url: string) => Promise<ConnectedRepo | null>;
  loadScanDetails: (scanId: string) => Promise<void>;
  updateLocalScan: (scan: Scan) => void;
  clearScanError: () => void;
}

const ScanContext = createContext<ScanContextType>({
  repos: [],
  selectedRepo: null,
  currentScan: null,
  loadingRepos: true,
  scanning: false,
  scanError: null,
  statusLogs: [],
  progressPercent: 0,
  selectRepo: () => { },
  fetchRepos: async () => { },
  triggerScan: async () => null,
  connectNewRepo: async () => null,
  loadScanDetails: async () => { },
  updateLocalScan: () => { },
  clearScanError: () => { }
});

export const ScanProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  const [repos, setRepos] = useState<ConnectedRepo[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<ConnectedRepo | null>(null);
  const [currentScan, setCurrentScan] = useState<Scan | null>(null);
  const [loadingRepos, setLoadingRepos] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [statusLogs, setStatusLogs] = useState<string[]>([]);
  const [progressPercent, setProgressPercent] = useState<number>(0);

  const clearScanError = () => setScanError(null);

  const fetchRepos = async (resetIfEmpty = false) => {
    setLoadingRepos(true);
    try {
      const rawData = await repoService.getRepos();
      const data = Array.isArray(rawData) ? rawData : [];
      if (data.length > 0 || resetIfEmpty) {
        setRepos(data);
        if (data.length > 0) {
          setSelectedRepo(prev => prev && data.some(r => r.id === prev.id) ? prev : data[0]);
          if (Array.isArray(data[0].scans) && data[0].scans.length > 0) {
            const latest = data[0].scans[0];
            if (latest.id?.startsWith('vscan_')) {
              setCurrentScan(latest);
            } else {
              const fullScan = await scanService.getScanDetails(latest.id);
              if (fullScan && typeof fullScan === 'object' && 'overallScore' in fullScan) {
                setCurrentScan(fullScan);
              }
            }
          } else if (resetIfEmpty) {
            setCurrentScan(null);
          }
        } else {
          setSelectedRepo(null);
          setCurrentScan(null);
        }
      }
    } catch (err) {
      console.error('Failed to fetch repos:', err);
    } finally {
      setLoadingRepos(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    const currentUserId = user?.id ?? null;
    if (prevUserIdRef.current !== currentUserId) {
      const isUserSwitch = prevUserIdRef.current !== undefined;
      prevUserIdRef.current = currentUserId;
      fetchRepos(isUserSwitch);
    }
  }, [user?.id, authLoading]);

  const selectRepo = async (repo: ConnectedRepo) => {
    setSelectedRepo(repo);
    if (repo.scans && repo.scans.length > 0) {
      const latest = repo.scans[0];
      if (latest.id.startsWith('vscan_')) {
        setCurrentScan(latest);
        return;
      }
      try {
        const fullScan = await scanService.getScanDetails(latest.id);
        setCurrentScan(fullScan);
      } catch (err) {
        console.error('Failed to load scan details:', err);
      }
    } else {
      setCurrentScan(null);
    }
  };

  const attachScanToRepoState = (scanResult: Scan) => {
    if (!scanResult || typeof scanResult !== 'object' || typeof scanResult.overallScore !== 'number') {
      throw new Error('Server returned an invalid scan response.');
    }
    const normalizedScan: Scan = {
      ...scanResult,
      issues: Array.isArray(scanResult.issues) ? scanResult.issues : []
    };
    setCurrentScan(normalizedScan);
    setRepos(prev =>
      prev.map(r =>
        r.id === normalizedScan.repoId ||
        (normalizedScan.repo && r.owner === normalizedScan.repo.owner && r.name === normalizedScan.repo.name)
          ? { ...r, scans: [normalizedScan, ...(r.scans || []).filter(s => s.id !== normalizedScan.id)] }
          : r
      )
    );
  };

  const updateLocalScan = (updatedScan: Scan) => {
    attachScanToRepoState(updatedScan);
  };

  const loadScanDetails = async (scanId: string) => {
    if (scanId.startsWith('vscan_')) {
      const localFound = repos.flatMap(r => r.scans || []).find(s => s.id === scanId);
      if (localFound) {
        setCurrentScan(localFound);
      }
      return;
    }
    try {
      const fullScan = await scanService.getScanDetails(scanId);
      setCurrentScan(fullScan);
    } catch (err) {
      console.error('Failed to load scan:', err);
    }
  };

  const triggerScan = async (repoUrl?: string, repoId?: string): Promise<Scan | null> => {
    const targetUrl = repoUrl || selectedRepo?.url;
    const targetId = repoId || selectedRepo?.id;

    if (!targetUrl && !targetId) {
      setScanError('Please connect or select a GitHub repository before running a scan.');
      return null;
    }

    setScanError(null);
    setScanning(true);
    setProgressPercent(5);
    setStatusLogs(['[Engine] Connecting to audit pipeline...']);

    // On Vercel serverless deployments, run direct POST /api/scans/run (avoids SSE edge buffering)
    if (IS_SERVERLESS_MODE || (targetId && targetId.startsWith('vrepo_'))) {
      const stages = [
        { delay: 300, msg: `[GitHub API] Fetching repository tree for ${targetUrl || targetId}...`, pct: 25 },
        { delay: 900, msg: '[Analysis Engine] Running 7-pillar security, performance & architecture rules...', pct: 55 },
        { delay: 1600, msg: '[Dependencies] Querying OSV.dev CVE advisories & computing Health Score...', pct: 80 }
      ];
      const timers = stages.map(s =>
        window.setTimeout(() => {
          setStatusLogs(prev => [...prev, s.msg]);
          setProgressPercent(s.pct);
        }, s.delay)
      );

      try {
        const scanResult = await scanService.runScan({ repoUrl: targetUrl, repoId: targetId });
        timers.forEach(clearTimeout);
        setStatusLogs(prev => [
          ...prev,
          `[Success] Audit completed in ${scanResult.durationMs}ms. Score: ${scanResult.overallScore}/100.`
        ]);
        attachScanToRepoState(scanResult);
        setProgressPercent(100);
        await fetchRepos();
        await new Promise(r => setTimeout(r, 500));
        setScanning(false);
        return scanResult;
      } catch (err: any) {
        timers.forEach(clearTimeout);
        const errorMsg = err.response?.data?.error || err.message || 'Scan failed';
        setStatusLogs(prev => [...prev, `[Error] ${errorMsg}`]);
        setScanError(errorMsg);
        setScanning(false);
        throw err;
      }
    }

    setStatusLogs(['[Engine] Connecting to server live event stream...']);

    return new Promise<Scan | null>((resolve, reject) => {
      const params = new URLSearchParams();
      if (targetId && !targetId.startsWith('vrepo_')) params.append('repoId', targetId);
      if (targetUrl) params.append('repoUrl', targetUrl);

      const streamUrl = `${API_BASE_URL}/scans/stream?${params.toString()}`;
      const eventSource = new EventSource(streamUrl, { withCredentials: true });
      let completedScan: Scan | null = null;
      let settled = false;

      eventSource.addEventListener('progress', (e: MessageEvent) => {
        try {
          const payload = JSON.parse(e.data);
          if (payload.message) {
            setStatusLogs(prev => [...prev, payload.message]);
          }
          if (typeof payload.percent === 'number') {
            setProgressPercent(payload.percent);
          }
        } catch (err) {
          console.error('Failed to parse SSE progress:', err);
        }
      });

      eventSource.addEventListener('complete', async (e: MessageEvent) => {
        if (settled) return;
        settled = true;
        // Close EventSource immediately before async work so stream close doesn't trigger error fallback
        eventSource.close();
        try {
          const scanResult: Scan = JSON.parse(e.data);
          completedScan = scanResult;
          attachScanToRepoState(scanResult);
          setProgressPercent(100);
          await fetchRepos();
        } catch (err) {
          console.error('Failed to parse SSE complete scan payload:', err);
        } finally {
          setTimeout(() => {
            setScanning(false);
            resolve(completedScan);
          }, 600);
        }
      });

      eventSource.addEventListener('scan_error', (e: MessageEvent) => {
        if (settled) return;
        settled = true;
        eventSource.close();
        let errorMsg = 'Repository scan failed';
        try {
          const payload = JSON.parse(e.data);
          if (payload?.error) errorMsg = payload.error;
        } catch {
          // Use default message
        }
        setStatusLogs(prev => [...prev, `[Error] ${errorMsg}`]);
        setScanError(errorMsg);
        setScanning(false);
        reject(new Error(errorMsg));
      });

      eventSource.addEventListener('error', async () => {
        if (settled) return;
        settled = true;
        eventSource.close();
        console.warn('SSE Stream disconnected or unsupported, attempting HTTP fallback scan...');

        try {
          setStatusLogs(prev => [...prev, '[Fallback] Running direct scan request...']);
          const scanResult = await scanService.runScan({ repoUrl: targetUrl, repoId: targetId });
          setStatusLogs(prev => [...prev, `[Success] Audit completed in ${scanResult.durationMs}ms. Score: ${scanResult.overallScore}/100.`]);
          attachScanToRepoState(scanResult);
          setProgressPercent(100);
          await fetchRepos();
          setTimeout(() => setScanning(false), 600);
          resolve(scanResult);
        } catch (fallbackErr: any) {
          const errorMsg = fallbackErr.response?.data?.error || fallbackErr.message || 'Scan failed';
          setStatusLogs(prev => [...prev, `[Error] ${errorMsg}`]);
          setScanError(errorMsg);
          setScanning(false);
          reject(fallbackErr);
        }
      });
    });
  };

  const connectNewRepo = async (url: string): Promise<ConnectedRepo | null> => {
    try {
      const repo = await repoService.connectRepo(url);
      if (!repo || typeof repo !== 'object' || !repo.id || !repo.owner || !repo.name) {
        throw new Error('Unable to connect repository. Received unexpected server response.');
      }
      setRepos(prev => [repo, ...prev.filter(r => r.id !== repo.id)]);
      setSelectedRepo(repo);
      return repo;
    } catch (err: any) {
      console.error('Failed to connect repo:', err);
      throw err;
    }
  };

  return (
    <ScanContext.Provider
      value={{
        repos,
        selectedRepo,
        currentScan,
        loadingRepos,
        scanning,
        scanError,
        statusLogs,
        progressPercent,
        selectRepo,
        fetchRepos,
        triggerScan,
        connectNewRepo,
        loadScanDetails,
        updateLocalScan,
        clearScanError
      }}
    >
      {children}
    </ScanContext.Provider>
  );
};

export const useScan = () => useContext(ScanContext);
