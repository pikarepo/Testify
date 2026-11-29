"use client";

import { useMe, useQuizBlueprint } from "app-frontend";
import { ArrowRight, GraduationCap, Layers3, Search, Target } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-48 rounded-xl" />
        ))}
      </div>
    );
  }

  if (isError || categories.length === 0) {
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
    <div className="space-y-6">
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((category) => (
          <Card key={category.id} className="flex flex-col transition-shadow hover:shadow-md">
            <CardContent className="flex flex-1 flex-col space-y-4 pt-5">
              <div className="flex items-start justify-between gap-3">
                <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
                  <Layers3 className="size-5" />
                </span>
                <Badge variant="muted">{category.questionCount} questions</Badge>
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold">{category.name}</h3>
                <p className="text-sm text-muted-foreground">{category.description}</p>
              </div>
              <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
                <span>{category.weightPercent}% of test</span>
                <Link
                  href={`/practice?topic=${category.id}`}
                  className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-mr-2")}
                >
                  Practise <ArrowRight />
                </Link>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
