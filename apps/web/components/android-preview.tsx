'use client';

import { Expand, X } from 'lucide-react';
import { useRef } from 'react';
import { LandingPreview } from '@/components/landing-preview';
import { useT } from '@/components/locale-provider';
import { Button } from '@/components/ui/button';

/**
 * Preview panel for the Android page. The project has no captured app
 * screenshots, so this reuses the existing practice illustration from the
 * home page instead of inventing screenshots. The native dialog gives a
 * larger view with keyboard support (Esc closes it).
 */
export function AndroidPreview() {
  const t = useT();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const open = () => dialogRef.current?.showModal();
  const close = () => dialogRef.current?.close();

  return (
    <figure className="space-y-3">
      <div className="mx-auto w-full max-w-sm">
        <LandingPreview />
      </div>
      <figcaption className="flex flex-wrap items-center justify-center gap-3 text-center text-sm text-muted-foreground">
        <span>{t('android.previewCaption')}</span>
        <Button variant="outline" size="sm" onClick={open}>
          <Expand /> {t('android.viewLarger')}
        </Button>
      </figcaption>

      <dialog
        ref={dialogRef}
        aria-label={t('android.previewCaption')}
        className="w-[min(92vw,34rem)] rounded-lg border border-border bg-card p-4 text-card-foreground shadow-lift backdrop:bg-black/60"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">{t('android.previewCaption')}</p>
          <Button variant="ghost" size="icon-sm" onClick={close} aria-label={t('common.close')}>
            <X />
          </Button>
        </div>
        <LandingPreview />
      </dialog>
    </figure>
  );
}
