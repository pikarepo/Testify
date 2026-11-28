"use client";

import { beginGoogleSignIn, useMe } from "app-frontend";
import {
  ClipboardList,
  LayoutDashboard,
  LibraryBig,
  LockKeyhole,
  Settings2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { AdminAttempts } from "@/components/admin/admin-attempts";
import { AdminCatalogView } from "@/components/admin/admin-catalog-view";
import { AdminOverview } from "@/components/admin/admin-overview";
import { AdminSettings } from "@/components/admin/admin-settings";
import { AdminStudents } from "@/components/admin/admin-students";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

type Tab = "overview" | "students" | "attempts" | "catalog" | "settings";

const tabs: Array<{ id: Tab; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "students", label: "Students", icon: Users },
  { id: "attempts", label: "Attempts", icon: ClipboardList },
  { id: "catalog", label: "Catalog", icon: LibraryBig },
  { id: "settings", label: "Settings", icon: Settings2 },
];

export function AdminView() {
  const [tab, setTab] = useState<Tab>("overview");
  const signedIn = useSignedIn();
  const { data: profile, isLoading } = useMe();

  if (!signedIn) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardContent className="flex flex-col items-center gap-5 py-12 text-center">
          <span className="grid size-14 place-items-center rounded-xl bg-primary-soft text-primary">
            <LockKeyhole className="size-7" />
          </span>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Instructor access only</h1>
            <p className="text-sm text-muted-foreground">
              Sign in with an instructor account to open this workspace.
            </p>
          </div>
          <Button size="lg" onClick={() => beginGoogleSignIn("/admin")}>
            Sign in as instructor
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (profile?.role !== "admin") {
    return (
      <Card className="mx-auto max-w-xl">
        <CardContent className="flex flex-col items-center gap-5 py-12 text-center">
          <span className="grid size-14 place-items-center rounded-xl bg-destructive-soft text-destructive">
            <LockKeyhole className="size-7" />
          </span>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Access denied</h1>
            <p className="text-sm text-muted-foreground">
              Your account does not have instructor privileges.
            </p>
          </div>
          <Badge variant="muted">Signed in as {profile?.email}</Badge>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">Instructor workspace</p>
          <h1 className="text-3xl font-semibold tracking-tight">Admin dashboard</h1>
        </div>
        <Badge variant="primary">Administrator</Badge>
      </header>

      <nav className="flex flex-wrap gap-2 border-b border-border pb-3" aria-label="Admin sections">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            aria-current={tab === item.id ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              tab === item.id
                ? "bg-primary-soft text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <item.icon className="size-4" />
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "overview" && <AdminOverview />}
      {tab === "students" && <AdminStudents />}
      {tab === "attempts" && <AdminAttempts />}
      {tab === "catalog" && <AdminCatalogView />}
      {tab === "settings" && <AdminSettings />}
    </div>
  );
}
