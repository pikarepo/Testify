"use client";

import { useCompleteGoogleSignIn } from "app-frontend";
import { useEffect, useRef } from "react";
import { useToast } from "@/components/toast-provider";

/** Consumes Supabase's token fragment wherever the provider redirects back. */
export function OAuthCallback() {
  const { mutate } = useCompleteGoogleSignIn();
  const { show } = useToast();
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    mutate(undefined, {
      onError: (error) => {
        const message =
          error instanceof Error && error.message
            ? error.message
            : "Google sign-in failed. Please try again.";
        show(message, "error");
      },
    });
  }, [mutate, show]);

  return null;
}
