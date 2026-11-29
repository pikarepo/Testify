"use client";

import { useLogout, useMe } from "app-frontend";
import { BookOpen, GraduationCap, LogOut, Monitor, Moon, Shield, Sun, UserRound } from "lucide-react";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { useTheme } from "@/components/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

const themes = [
  { id: "light" as const, label: "Light", icon: Sun },
  { id: "dark" as const, label: "Dark", icon: Moon },
  { id: "system" as const, label: "System", icon: Monitor },
];

export function SettingsView() {
  const { theme, setTheme } = useTheme();
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const logout = useLogout();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
        <p className="text-sm text-muted-foreground sm:text-base">Manage your account, appearance, and student workspace preferences.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Account</CardTitle>
            <CardDescription>
              {signedIn ? "Your profile and enrollment details." : "Sign in to access your student workspace."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {signedIn && profile ? (
              <>
                <div className="flex items-center gap-3 rounded-xl border border-border bg-surface/60 p-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                    <UserRound className="size-6" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{profile.fullName || "Student"}</p>
                    <p className="truncate text-sm text-muted-foreground">{profile.email}</p>
                  </div>
                  <Badge variant={profile.role === "admin" ? "primary" : "secondary"} className="ml-auto shrink-0">
                    {profile.role}
                  </Badge>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border p-3">
                    <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      <GraduationCap className="size-3.5" /> Class enrollment
                    </div>
                    <p className="mt-2 text-sm font-medium">
                      {profile.classId ? "Enrolled in a class" : "No class selected"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {profile.classId ? "Your dashboard and question bank are scoped to your class." : "Select a class to unlock student features."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      <Shield className="size-3.5" /> Access
                    </div>
                    <p className="mt-2 text-sm font-medium">{profile.role === "admin" ? "Administrator" : "Student account"}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {profile.role === "admin" ? "You can manage catalog, users, and assignments." : "You can practice, take tests, and review results."}
                    </p>
                  </div>
                </div>

                <Button variant="destructive" onClick={() => logout.mutate()} disabled={logout.isPending}>
                  <LogOut /> Sign out
                </Button>
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Sign in with Google to save attempts, track progress, and access your class.</p>
                <GoogleSignInButton>Sign in with Google</GoogleSignInButton>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Appearance</CardTitle>
              <CardDescription>Choose how go-quiz looks on this device.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {themes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTheme(item.id)}
                  aria-pressed={theme === item.id}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border p-3 text-sm font-medium transition-colors",
                    theme === item.id ? "border-primary bg-primary-soft text-primary" : "border-border hover:bg-muted",
                  )}
                >
                  <item.icon className="size-5" />
                  <span className="flex-1 text-left">{item.label}</span>
                  {theme === item.id && <Badge variant="primary">Active</Badge>}
                </button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Student workspace</CardTitle>
              <CardDescription>Quick reminders for your learning flow.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <div className="flex gap-3 rounded-lg bg-muted/60 p-3">
                <BookOpen className="mt-0.5 size-4 shrink-0 text-primary" />
                <p>Use <span className="font-medium text-foreground">Practice</span> for instant feedback, and <span className="font-medium text-foreground">Graded test</span> for timed assessments.</p>
              </div>
              <div className="flex gap-3 rounded-lg bg-muted/60 p-3">
                <GraduationCap className="mt-0.5 size-4 shrink-0 text-primary" />
                <p>Your dashboard, subjects, and question bank are based on your enrolled class and assigned midterms.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
