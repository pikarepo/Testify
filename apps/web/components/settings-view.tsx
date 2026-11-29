"use client";

import { useLogout, useMe } from "app-frontend";
import { LogOut, Monitor, Moon, Sun } from "lucide-react";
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
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
        <p className="text-muted-foreground">Personalise your go-quiz workspace.</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Appearance</CardTitle>
          <CardDescription>Choose how go-quiz looks on this device.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {themes.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTheme(item.id)}
              aria-pressed={theme === item.id}
              className={cn(
                "flex flex-col items-center gap-3 rounded-lg border p-5 text-sm font-medium transition-colors",
                theme === item.id
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border hover:bg-muted",
              )}
            >
              <item.icon className="size-6" />
              {item.label}
            </button>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Account</CardTitle>
          <CardDescription>
            {signedIn
              ? "You are signed in and your attempts are being saved."
              : "Sign in to save attempts and unlock reports."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {signedIn && profile ? (
            <>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2">
                  <span className="shrink-0 text-muted-foreground">Name</span>
                  <span className="min-w-0 truncate text-right font-medium">
                    {profile.fullName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2">
                  <span className="shrink-0 text-muted-foreground">Email</span>
                  <span className="min-w-0 truncate text-right font-medium">
                    {profile.email}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2">
                  <span className="shrink-0 text-muted-foreground">Role</span>
                  <Badge variant={profile.role === "admin" ? "primary" : "secondary"}>
                    {profile.role}
                  </Badge>
                </div>
              </div>
              <Button
                variant="destructive"
                onClick={() => logout.mutate()}
                disabled={logout.isPending}
              >
                <LogOut /> Sign out
              </Button>
            </>
          ) : (
            <GoogleSignInButton>
              Sign in with Google
            </GoogleSignInButton>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
