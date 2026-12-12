import type { SecuritySettings } from 'app-shared';
import { env } from './env';

/**
 * Last known security settings. Requests read this synchronously so the
 * rate limiter does not hit Postgres on every call. The settings service
 * refreshes it at startup, after an admin save, and every 30 seconds.
 */
export function defaultSecuritySettings(): SecuritySettings {
  return {
    allowedEmailDomains: [...env.allowedEmailDomains],
    examSecondsPerQuestion: 60,
    examMaxAttempts: 3,
    examPassPercentage: 50,
    examLateGraceSeconds: 60,
    rateLimit: {
      enabled: env.rateLimitEnabled,
      windowMs: env.rateLimitWindowMs,
      max: env.rateLimitMax,
      ipMax: env.rateLimitIpMax,
      overallMax: env.rateLimitOverallMax,
      authMax: env.rateLimitAuthMax,
      loginMax: env.rateLimitLoginMax,
      submitMax: env.rateLimitSubmitMax,
    },
  };
}

let current = defaultSecuritySettings();

export function getSecuritySettings(): SecuritySettings {
  return current;
}

export function setSecuritySettings(settings: SecuritySettings): void {
  current = settings;
}

export function normalizeSecuritySettings(settings: SecuritySettings): SecuritySettings {
  const domains = [
    ...new Set(
      settings.allowedEmailDomains
        .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
        .filter(Boolean),
    ),
  ];

  return {
    ...settings,
    allowedEmailDomains: domains,
    examSecondsPerQuestion: Math.max(5, Math.min(600, Math.trunc(settings.examSecondsPerQuestion))),
    examMaxAttempts: Math.max(1, Math.min(99, Math.trunc(settings.examMaxAttempts))),
    examPassPercentage: Math.max(0, Math.min(100, Math.trunc(settings.examPassPercentage))),
    examLateGraceSeconds: Math.max(0, Math.min(300, Math.trunc(settings.examLateGraceSeconds))),
  };
}

/**
 * Exact-domain allowlist. An empty list means no restriction. Admin bypass is
 * handled by the auth middleware so a misconfigured list cannot lock out the
 * person who manages it.
 */
export function isEmailDomainAllowed(
  email: string,
  domains: string[] = current.allowedEmailDomains,
): boolean {
  if (domains.length === 0) return true;

  const at = email.lastIndexOf('@');
  if (at < 0) return false;

  return domains.includes(email.slice(at + 1).toLowerCase());
}
