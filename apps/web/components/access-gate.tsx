"use client";

import { beginGoogleSignIn } from "app-frontend";
import { GraduationCap, LogIn, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Shown instead of a data view when the API will not return data: either the
 * visitor is signed out, or a student has not joined a class yet. Rendering
 * this (rather than a skeleton) keeps the screen from sitting in a loading
 * state that can never resolve.
 */
export function AccessGate({
  icon: Icon,
  title,
  description,
  action,
  next = "/",
}: {
  icon: LucideIcon;
  title: string;
  description: React.ReactNode;
  action: "signin" | "class";
  next?: "/" | "/admin";
}) {
  return (
    <div className="grid min-h-[55vh] place-items-center py-4">
      <Card className="mx-auto w-full max-w-2xl">
        <CardContent className="flex flex-col items-center gap-5 py-12 text-center">
          <span className="grid size-14 place-items-center rounded-xl bg-primary-soft text-primary">
            <Icon className="size-7" />
          </span>
          <div className="space-y-2">
            <h1 className="text-balance text-xl font-semibold tracking-tight sm:text-2xl">
              {title}
            </h1>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          </div>
          {action === "signin" ? (
            <Button size="lg" onClick={() => beginGoogleSignIn(next)}>
              <LogIn /> Sign in with Google
            </Button>
          ) : (
            <p className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground">
              <GraduationCap className="size-3.5" />
              Pick your semester and class to continue
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
