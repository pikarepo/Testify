"use client";

import { BookOpen, GraduationCap } from "lucide-react";
import { AccessGate } from "@/components/access-gate";
import { BlueprintTopics } from "@/components/blueprint-topics";
import { Badge } from "@/components/ui/badge";
import { useMe } from "app-frontend";
import { useSignedIn } from "@/lib/use-auth-view";

export function TopicsView() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();

  if (!signedIn) return <AccessGate icon={BookOpen} action="signin" title="Sign in to browse topics" description="Your class topics and question counts are available after sign-in." />;
  if (profile?.role === "student" && !profile.classId) return <AccessGate icon={GraduationCap} action="class" title="Choose your class" description="Topics are scoped to your enrolled class. Select your class to continue." />;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <Badge variant="primary">Question bank</Badge>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Topics</h1>
        <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
          Browse chapters and topics from your class question bank. Use them to start focused practice sets.
        </p>
      </header>
      <BlueprintTopics searchable />
    </div>
  );
}
