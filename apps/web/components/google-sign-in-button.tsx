'use client';

import { beginGoogleSignIn } from 'app-frontend';
import { Button, type ButtonProps } from '@/components/ui/button';

interface GoogleSignInButtonProps extends ButtonProps {
  next?: '/' | '/admin';
}

/** Starts Google OAuth immediately, without routing through a login page. */
export function GoogleSignInButton({
  children = 'Sign in with Google',
  next = '/',
  onClick,
  ...props
}: GoogleSignInButtonProps) {
  return (
    <Button
      {...props}
      onClick={(event) => {
        onClick?.(event);
        beginGoogleSignIn(next);
      }}
    >
      {children}
    </Button>
  );
}
