'use client';

import { Download, FileDown, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale, useT } from '@/components/locale-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  downloadPercent,
  downloadReleaseApk,
  fetchLatestRelease,
  formatApkSize,
  formatReleaseDate,
  type LatestAndroidRelease,
  ReleaseError,
  saveBlob,
  shortChecksum,
} from '@/lib/android-release';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; release: LatestAndroidRelease }
  | { status: 'unavailable' }
  | { status: 'failed' };

type DownloadPhase = 'idle' | 'downloading' | 'verifying' | 'done' | 'error';

function subscribeNoop(): () => void {
  return () => undefined;
}

function getIsAndroidSnapshot(): boolean {
  return /Android/i.test(navigator.userAgent);
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * Download card for the public Android page. The release comes from
 * `GET /api/app/version/latest` on every visit, so a new published APK shows
 * up here without a website redeploy.
 */
export function AndroidDownloadCard() {
  const t = useT();
  const { locale } = useLocale();
  const dateLocale = locale === 'ur' ? 'ur-PK' : 'en-US';
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [phase, setPhase] = useState<DownloadPhase>('idle');
  const [received, setReceived] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const isAndroid = useSyncExternalStore(subscribeNoop, getIsAndroidSnapshot, getServerSnapshot);

  // attempt is an intentional retry trigger: changing it re-runs this fetch.
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is a deliberate refetch trigger, not a value read in the effect.
  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    let cancelled = false;
    void fetchLatestRelease(fetch, controller.signal).then((result) => {
      if (cancelled) return;
      if (result.status === 'ready') setLoad({ status: 'ready', release: result.release });
      else setLoad({ status: result.status });
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [attempt]);

  const cancelDownload = useCallback(() => {
    abortRef.current?.abort();
    setPhase('idle');
    setReceived(0);
  }, []);

  const startDownload = useCallback(async () => {
    if (load.status !== 'ready') return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('downloading');
    setReceived(0);
    try {
      const { blob, filename } = await downloadReleaseApk(
        load.release,
        (bytesReceived, total) => {
          setReceived(bytesReceived);
          if (total !== null && bytesReceived >= total) setPhase('verifying');
        },
        fetch,
        controller.signal,
      );
      saveBlob(blob, filename);
      setPhase('done');
    } catch (error) {
      if (controller.signal.aborted) return;
      setPhase('error');
      if (error instanceof ReleaseError && error.kind === 'unavailable') {
        setLoad({ status: 'unavailable' });
      }
    }
  }, [load]);

  const busy = phase === 'downloading' || phase === 'verifying';
  const percent = load.status === 'ready' ? downloadPercent(received, load.release.apk.size) : null;

  const releaseFacts =
    load.status === 'ready'
      ? [
          { label: t('android.latestVersion'), value: load.release.version },
          { label: t('android.versionCode'), value: String(load.release.versionCode) },
          { label: t('android.apkSize'), value: formatApkSize(load.release.apk.size) },
          {
            label: t('android.releasedOn'),
            value: formatReleaseDate(load.release.releaseDate, dateLocale),
          },
          {
            label: t('android.minSupported'),
            value: String(load.release.minimumSupportedVersionCode),
          },
        ]
      : [];

  return (
    <Card className="overflow-hidden">
      <CardContent className="space-y-5 pt-5" aria-busy={load.status === 'loading'}>
        <h2 className="text-xl font-bold tracking-[-0.02em]">{t('android.downloadTitle')}</h2>

        {load.status === 'loading' && (
          <div role="status" className="space-y-3">
            <span className="text-sm text-muted-foreground">{t('android.loadingRelease')}</span>
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}

        {load.status === 'unavailable' && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('android.noRelease')}
          </p>
        )}

        {load.status === 'failed' && (
          <div role="alert" className="space-y-3">
            <p className="text-sm text-muted-foreground">{t('android.loadFailed')}</p>
            <Button
              variant="outline"
              onClick={() => {
                setLoad({ status: 'loading' });
                setAttempt((n) => n + 1);
              }}
            >
              <RefreshCw /> {t('common.retry')}
            </Button>
          </div>
        )}

        {load.status === 'ready' && (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
              {releaseFacts.map((fact) => (
                <div key={fact.label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{fact.label}</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums">{fact.value}</dd>
                </div>
              ))}
            </dl>

            <p
              className="break-all font-mono text-xs text-muted-foreground"
              title={load.release.apk.sha256}
            >
              {t('android.checksum')}: {shortChecksum(load.release.apk.sha256)}
            </p>

            {busy || phase === 'done' || phase === 'error' ? (
              <div className="space-y-3">
                <div aria-live="polite" className="flex items-center gap-2 text-sm font-medium">
                  {busy ? (
                    <>
                      <FileDown className="size-4 shrink-0 animate-pulse" aria-hidden />
                      {phase === 'verifying' ? t('android.verifying') : t('android.downloading')}
                      {percent !== null && (
                        <span className="tabular-nums text-muted-foreground">{percent}%</span>
                      )}
                    </>
                  ) : phase === 'done' ? (
                    <>
                      <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden />
                      {t('android.downloadDone')}
                    </>
                  ) : (
                    <span role="alert" className="text-destructive">
                      {t('android.downloadFailed')}
                    </span>
                  )}
                </div>
                {busy && (
                  <>
                    <Progress value={percent ?? 0} label={t('android.downloading')} />
                    <Button variant="outline" onClick={cancelDownload}>
                      <X /> {t('android.cancelDownload')}
                    </Button>
                  </>
                )}
                {phase === 'error' && (
                  <Button variant="outline" onClick={() => void startDownload()}>
                    <RefreshCw /> {t('common.retry')}
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <Button size="lg" className="w-full sm:w-auto" onClick={() => void startDownload()}>
                  <Download /> {t('android.downloadButton')} · {load.release.version}
                </Button>
                <p className="text-xs text-muted-foreground">
                  {isAndroid ? t('android.androidNote') : t('android.desktopNote')}
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
