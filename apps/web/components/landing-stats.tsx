"use client";

import { useQuizBlueprint } from "app-frontend";
import { Skeleton } from "@/components/ui/skeleton";

export function LandingStats() {
  const { data, isLoading } = useQuizBlueprint();

  const items = [
    {
      label: "Questions available",
      value: data ? data.totalQuestions.toLocaleString() : "—",
    },
    {
      label: "Topic areas",
      value: data ? String(data.categories.length) : "—",
    },
    { label: "Answer choices", value: "4" },
    { label: "Instant feedback", value: "Always" },
  ];

  return (
    <section className="border-b border-border bg-surface">
      <div className="container-page grid gap-6 py-10 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.label}>
            {isLoading ? (
              <Skeleton className="h-9 w-24" />
            ) : (
              <p className="text-3xl font-semibold tracking-tight">{item.value}</p>
            )}
            <p className="mt-1 text-sm font-medium">{item.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
