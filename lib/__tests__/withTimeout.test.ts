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

  it('calls onTimeout so the caller can abort the underlying work', async () => {
    jest.useFakeTimers();

    try {
      const onTimeout = jest.fn();
      const pending = withTimeout(
        new Promise<string>(() => undefined),
        1_000,
        'Supabase',
        { onTimeout }
      );
      const assertion = expect(pending).rejects.toThrow('timed out');

      expect(onTimeout).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1_000);
      await assertion;
      expect(onTimeout).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not call onTimeout when the dependency settles first', async () => {
    const onTimeout = jest.fn();

    await expect(
      withTimeout(Promise.resolve('ready'), 1_000, 'Supabase', { onTimeout })
    ).resolves.toBe('ready');

    expect(onTimeout).not.toHaveBeenCalled();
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
