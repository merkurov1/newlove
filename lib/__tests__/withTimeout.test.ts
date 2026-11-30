import { withTimeout } from '@/lib/withTimeout';

describe('withTimeout', () => {
  it('returns a value that settles before the deadline', async () => {
    await expect(
      withTimeout(Promise.resolve('ready'), 1000, 'dependency')
    ).resolves.toBe('ready');
  });

  it('rejects with a bounded error when the dependency never answers', async () => {
    jest.useFakeTimers();

    try {
      const pending = withTimeout(
        new Promise<string>(() => undefined),
        5_000,
        'Supabase'
      );
      const assertion = expect(pending).rejects.toThrow(
        'Supabase timed out after 5000ms'
      );

      jest.advanceTimersByTime(5_000);
      await assertion;
    } finally {
      jest.useRealTimers();
    }
  });

  it('observes a late rejection after the timeout', async () => {
    jest.useFakeTimers();

    try {
      let rejectLate: (error: Error) => void = () => undefined;
      const late = new Promise<string>((_, reject) => {
        rejectLate = reject;
      });
      const pending = withTimeout(late, 1000, 'Supabase');
      const assertion = expect(pending).rejects.toThrow('timed out');

      jest.advanceTimersByTime(1000);
      rejectLate(new Error('late failure'));
      await assertion;
    } finally {
      jest.useRealTimers();
    }
  });
});
