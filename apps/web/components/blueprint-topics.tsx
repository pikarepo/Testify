"use client";

import { useMe, useQuizBlueprint } from "app-frontend";
import { ArrowRight, GraduationCap, Search, Target } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { groupTopicsByChapter } from "@/lib/topics";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

export function BlueprintTopics({ searchable = false }: { searchable?: boolean }) {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const { data, isLoading, isError } = useQuizBlueprint();
  const [query, setQuery] = useState("");

  const categories = (data?.categories ?? []).filter((category) =>
    `${category.name} ${category.description}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const groups = groupTopicsByChapter(categories);

  if (!signedIn) {
    return (
      <AccessGate
        icon={Target}
        action="signin"
        title="Sign in to browse topics"
        description="Topic areas, question counts and weights come from your class question bank. Sign in with Google to see them."
      />
    );
  }

  if (profile?.role === "student" && !profile.classId) {
    return (
      <AccessGate
        icon={GraduationCap}
        action="class"
        title="Choose your class"
        description="Topics are assigned to your class. Pick your semester and class to browse the question bank."
      />
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 rounded-lg" />
        ))}
      </div>
    );
  }

  if (isError || groups.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          {isError
            ? "Topic areas will appear here once the question service is available."
            : "No topic areas match your search."}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {searchable && (
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search topics..."
            aria-label="Search topics"
            className="pl-9"
          />
        </div>
      )}

      {groups.map((group) => (
        <section key={group.chapter} className="rounded-lg border border-border bg-card p-3">
          <div className="mb-2 flex items-start justify-between gap-2">
            <h2 className="min-w-0 text-[11px] font-semibold uppercase leading-snug tracking-wide text-muted-foreground">
              {group.chapter}
            </h2>
            <Badge variant="muted" className="shrink-0 text-[10px]">
              {group.topics.length} topics
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
            {group.topics.map((topic) => (
              <div
                key={topic.id}
                className="flex min-h-14 flex-col justify-between gap-1.5 rounded-md border border-border p-2.5"
              >
                <p
                  className="break-words text-[11px] font-medium leading-snug"
                  title={topic.name}
                >
                  {topic.topicName}
                </p>
                <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
                  <span>{topic.questionCount} qs</span>
                  <Link
                    href={`/practice?topic=${topic.id}`}
                    aria-label={`Practise ${topic.topicName}`}
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "sm" }),
                      "-mr-1 h-6 px-1.5 text-[10px]",
                    )}
                  >
                    Practise <ArrowRight />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
