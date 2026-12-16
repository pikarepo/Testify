'use client';

import { Check, CircleHelp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/** Illustrative samples: live questions are only available to enrolled students. */
const PREVIEWS = [
  {
    categoryName: 'Electricity & Semiconductors',
    prompt: 'Which material is commonly used to make semiconductor devices?',
    options: ['Copper', 'Silicon', 'Glass', 'Silver'],
    correctOption: 1,
    difficulty: 'medium',
    explanation:
      'Silicon has four valence electrons and forms a stable crystal lattice, which makes it easy to control its conductivity through doping.',
  },
  {
    categoryName: 'Mechanics',
    prompt: 'What is the SI unit of force?',
    options: ['Joule', 'Newton', 'Watt', 'Pascal'],
    correctOption: 1,
    difficulty: 'easy',
    explanation:
      'One newton is the force that gives a mass of one kilogram an acceleration of one metre per second squared (N = kg·m/s²).',
  },
  {
    categoryName: 'Waves & Optics',
    prompt: 'Which phenomenon explains the bending of light as it passes from air into glass?',
    options: ['Reflection', 'Refraction', 'Diffraction', 'Polarisation'],
    correctOption: 1,
    difficulty: 'medium',
    explanation:
      'Light changes speed when it enters a denser medium. That change in speed bends its path, which is called refraction.',
  },
  {
    categoryName: 'Atomic Structure',
    prompt: 'What does the principal quantum number n mainly describe?',
    options: ['Electron spin', 'Electron energy level', 'Orbital shape', 'Nuclear charge'],
    correctOption: 1,
    difficulty: 'easy',
    explanation:
      'The principal quantum number n identifies the electron shell and its approximate energy; the angular quantum number l describes orbital shape.',
  },
] as const;

const ROTATE_INTERVAL_MS = 6000;

export function LandingPreview() {
  const [index, setIndex] = useState(0);
  const preview = PREVIEWS[index] ?? PREVIEWS[0];

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % PREVIEWS.length);
    }, ROTATE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="relative">
      <Card className="relative overflow-hidden shadow-lift">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <span className="size-2 rounded-full bg-destructive/70" />
            <span className="size-2 rounded-full bg-warning" />
            <span className="size-2 rounded-full bg-success" />
            <span className="ml-2 text-muted-foreground sm:ml-3">Practice session</span>
          </div>
          <Badge variant="success">Instant feedback</Badge>
        </div>
        <div className="space-y-4 p-4 sm:space-y-5 sm:p-5">
          <div
            key={preview.prompt}
            className="animate-fade-in space-y-4 motion-reduce:animate-none sm:space-y-5"
          >
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="truncate">{preview.categoryName}</span>
              <Badge variant="muted">{preview.difficulty}</Badge>
            </div>
            <p className="text-sm font-medium leading-relaxed">{preview.prompt}</p>
            <div className="grid gap-2">
              {preview.options.map((option, optionIndex) => (
                <div
                  key={option}
                  className={cn(
                    'flex items-center gap-3 rounded-md border px-3 py-2.5 text-sm transition-colors duration-300',
                    optionIndex === preview.correctOption
                      ? 'border-success/40 bg-success-soft text-success'
                      : 'border-border bg-surface',
                  )}
                >
                  <span className="grid size-5 place-items-center rounded-full border border-current text-[10px] font-semibold">
                    {String.fromCharCode(65 + optionIndex)}
                  </span>
                  <span className="line-clamp-1">{option}</span>
                  {optionIndex === preview.correctOption && (
                    <Check className="ml-auto size-4" aria-hidden />
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-md bg-muted p-3 text-xs text-muted-foreground">
            <CircleHelp className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <span className="font-medium text-foreground">Why: </span>
              {preview.explanation}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-xs text-muted-foreground">
              Every answer comes with context, not just a mark.
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              {PREVIEWS.map((item, itemIndex) => (
                <button
                  key={item.prompt}
                  type="button"
                  aria-label={`Show preview question ${itemIndex + 1}`}
                  aria-pressed={itemIndex === index}
                  onClick={() => setIndex(itemIndex)}
                  className={cn(
                    'h-1.5 rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none',
                    itemIndex === index ? 'w-5 bg-primary' : 'w-1.5 bg-border hover:bg-primary/50',
                  )}
                />
              ))}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
