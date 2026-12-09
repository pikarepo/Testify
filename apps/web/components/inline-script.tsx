export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      // biome-ignore lint/security/noDangerouslySetInnerHtml: inline scripts are static, trusted strings passed by first-party server components.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
