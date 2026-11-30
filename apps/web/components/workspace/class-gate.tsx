"use client";

import { useLogout, useMe } from "app-frontend";
import { GraduationCap } from "lucide-react";
import { useEffect, useRef } from "react";

import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";

/**
 * Non-interactive gate for students without an administrator-assigned class.
 * Students never choose a semester or classroom here (or anywhere else).
 */
export function ClassGate() {
  const { data: profile } = useMe();
  const logout = useLogout();
  const dialogRef = useRef<HTMLDivElement>(null);
  const visible = profile?.role === "student" && !profile.classId;

  useEffect(() => {
    if (!visible) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-background p-safe">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Class assignment required"
        tabIndex={-1}
        className="mx-auto flex min-h-full w-full max-w-sm items-center justify-center py-8 focus:outline-none"
      >
        <div className="w-full rounded-xl border border-border bg-card p-6 text-center shadow-card">
          <Brand className="mx-auto text-xl" />
          <span className="mx-auto mt-4 grid size-10 place-items-center rounded-xl bg-warning-soft text-warning">
            <GraduationCap className="size-5" aria-hidden />
          </span>
          <h1 className="t-page mt-3">Class assignment required</h1>
          <p className="t-body mt-1.5 text-pretty text-muted-foreground">
            Your account is not assigned to a classroom yet. Ask an administrator to assign your
            class — subjects, assignments and your current midterm are then set up automatically.
          </p>
          <Button
            variant="outline"
            className="mt-4 h-9 min-h-9 w-full rounded-lg text-fluid-2xs"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
          >
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
