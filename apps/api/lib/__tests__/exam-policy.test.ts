import { describe, expect, test } from 'bun:test';
import { examPolicy, gradedTestDurationMinutes } from '../exam-policy';
import {
  defaultSecuritySettings,
  getSecuritySettings,
  setSecuritySettings,
} from '../security-settings';

describe('gradedTestDurationMinutes', () => {
  test('one minute per question', () => {
    expect(gradedTestDurationMinutes(100)).toBe(100);
    expect(gradedTestDurationMinutes(10)).toBe(10);
    expect(gradedTestDurationMinutes(1)).toBe(1);
  });

  test('the reported 100-question case is 100 minutes, not 45', () => {
    expect(gradedTestDurationMinutes(100)).not.toBe(45);
    expect(gradedTestDurationMinutes(100)).toBe(100);
  });

  test('degrades safely for empty or malformed counts', () => {
    expect(gradedTestDurationMinutes(0)).toBe(1);
    expect(gradedTestDurationMinutes(Number.NaN)).toBe(1);
    expect(gradedTestDurationMinutes(-5)).toBe(1);
  });

  test('the policy no longer carries a flat duration', () => {
    // 0 means "derive it from the question count"; it must not be a fixed
    // total that a stale EXAM_DURATION_MINUTES value could reintroduce.
    expect(examPolicy.durationMinutes).toBe(0);
    expect(examPolicy.secondsPerQuestion).toBe(60);
  });

  test('admin per-question setting scales the total: 100 MCQs at 60s = 100 min', () => {
    const before = getSecuritySettings();
    try {
      setSecuritySettings({ ...defaultSecuritySettings(), examSecondsPerQuestion: 30 });
      expect(gradedTestDurationMinutes(100)).toBe(50);
      expect(gradedTestDurationMinutes(10)).toBe(5);
      setSecuritySettings({ ...defaultSecuritySettings(), examSecondsPerQuestion: 120 });
      expect(gradedTestDurationMinutes(100)).toBe(200);
    } finally {
      setSecuritySettings(before);
    }
  });
});
