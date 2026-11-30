const items = [
  { label: "Answer choices", value: "4" },
  { label: "Answer feedback", value: "Instant" },
  { label: "Practice modes", value: "2" },
  { label: "Progress reports", value: "By topic" },
];

/** The blueprint counts are auth-only, so the public band shows fixed product facts. */
export function LandingStats() {
  return (
    <section className="border-b border-border px-15 bg-surface">
      <dl className="container-page grid grid-cols-2 gap-x-6 gap-y-8 py-8 sm:grid-cols-4 sm:divide-x sm:divide-border sm:py-10">
        {items.map((item) => (
          <div key={item.label} className="sm:px-8 sm:first:pl-0 sm:last:pr-0">
            <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
              {item.value}
            </dd>
            <dt className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">
              {item.label}
            </dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
