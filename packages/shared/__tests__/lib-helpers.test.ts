import { describe, expect, test } from 'bun:test';
import { EMAIL_DOMAIN_PATTERN, normalizeEmailDomain } from '../email-domain';
import { normalizeOptionKey } from '../lib/validations/question-validation';

describe('normalizeOptionKey', () => {
  test('returns the same key for equal numbers written in different forms', () => {
    expect(normalizeOptionKey('5')).toBe('number:5');
    expect(normalizeOptionKey(' 5.0 ')).toBe('number:5');
    expect(normalizeOptionKey('.5')).toBe(normalizeOptionKey('0.5'));
    expect(normalizeOptionKey('1e3')).toBe('number:1000');
    expect(normalizeOptionKey('+5')).toBe(normalizeOptionKey('5'));
  });

  test('normalizes negative zero to zero', () => {
    expect(normalizeOptionKey('-0')).toBe('number:0');
    expect(normalizeOptionKey('-0.0')).toBe('number:0');
  });

  test('folds case and collapses whitespace for text options', () => {
    expect(normalizeOptionKey('Hello  World')).toBe('text:hello world');
    expect(normalizeOptionKey('  HELLO\tworld ')).toBe('text:hello world');
  });

  test('keeps non-numeric text distinct from numbers', () => {
    expect(normalizeOptionKey('5a')).toBe('text:5a');
    expect(normalizeOptionKey('Infinity')).toBe('text:infinity');
    expect(normalizeOptionKey('NaN')).toBe('text:nan');
  });

  test('returns an empty key for null, undefined and non-string input', () => {
    expect(normalizeOptionKey(null)).toBe('text:');
    expect(normalizeOptionKey(undefined)).toBe('text:');
  });

  test('returns an empty text key for empty or whitespace-only input', () => {
    expect(normalizeOptionKey('')).toBe('text:');
    expect(normalizeOptionKey('   ')).toBe('text:');
  });
});

describe('normalizeEmailDomain', () => {
  test('trims whitespace, lowercases, and removes one leading @', () => {
    expect(normalizeEmailDomain(' @Example.COM ')).toBe('example.com');
    expect(normalizeEmailDomain('Plain.COM')).toBe('plain.com');
  });

  test('removes only the first leading @', () => {
    expect(normalizeEmailDomain('@@x.com')).toBe('@x.com');
  });

  test('returns an empty string for null, undefined and non-string input', () => {
    expect(normalizeEmailDomain(null)).toBe('');
    expect(normalizeEmailDomain(undefined)).toBe('');
    expect(normalizeEmailDomain(42)).toBe('');
  });

  test('returns an empty string for empty input', () => {
    expect(normalizeEmailDomain('')).toBe('');
    expect(normalizeEmailDomain('  ')).toBe('');
  });
});

describe('EMAIL_DOMAIN_PATTERN', () => {
  test('accepts ordinary and multi-level domains', () => {
    expect(EMAIL_DOMAIN_PATTERN.test('example.com')).toBe(true);
    expect(EMAIL_DOMAIN_PATTERN.test('sub.example.co.uk')).toBe(true);
    expect(EMAIL_DOMAIN_PATTERN.test('a-b.example-1.pk')).toBe(true);
  });

  test('rejects domains with no dot, short final label, or bad characters', () => {
    expect(EMAIL_DOMAIN_PATTERN.test('localhost')).toBe(false);
    expect(EMAIL_DOMAIN_PATTERN.test('a.b')).toBe(false);
    expect(EMAIL_DOMAIN_PATTERN.test('bad_domain.com')).toBe(false);
    expect(EMAIL_DOMAIN_PATTERN.test('exam ple.com')).toBe(false);
    expect(EMAIL_DOMAIN_PATTERN.test('@example.com')).toBe(false);
    expect(EMAIL_DOMAIN_PATTERN.test('example.com ')).toBe(false);
  });

  test('rejects labels that start or end with a hyphen', () => {
    expect(EMAIL_DOMAIN_PATTERN.test('-bad.com')).toBe(false);
    expect(EMAIL_DOMAIN_PATTERN.test('bad-.com')).toBe(false);
  });
});
