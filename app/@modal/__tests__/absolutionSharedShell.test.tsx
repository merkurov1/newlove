import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AbsolutionModalRoute from '@/app/@modal/(.)absolution/page';
import { resetRevealSourceForTests } from '@/lib/temple/modalReveal';

const back = jest.fn();
const logTempleEvent = jest.fn(async () => true);

jest.mock('next/navigation', () => ({
  useRouter: () => ({ back }),
  usePathname: () => '/absolution',
}));

jest.mock('@/lib/templeLogger', () => ({
  logTempleEvent: (...args: unknown[]) => logTempleEvent(...args),
}));

jest.mock('@/app/absolution/AbsolutionClient', () => ({
  __esModule: true,
  default: ({ variant }: { variant?: string }) => (
    <div data-testid="absolution-experience">variant:{variant}</div>
  ),
}));

describe('Absolution intercepted route', () => {
  beforeEach(() => {
    back.mockClear();
    logTempleEvent.mockClear();
    window.sessionStorage.clear();
    document.body.className = '';
    resetRevealSourceForTests();
  });

  it('composes the one shared RitualModal shell and one header', async () => {
    const { container } = render(<AbsolutionModalRoute />);

    expect(screen.getByTestId('temple-modal')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /Absolution/ })).toBeInTheDocument();
    expect(screen.getByTestId('absolution-experience')).toHaveTextContent(
      'variant:modal'
    );

    // There is no second dialog, overlay or header inside the shell.
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(container.querySelectorAll('.temple-modal__header')).toHaveLength(1);
    expect(container.querySelector('.absolution-modal')).toBeNull();
    expect(container.querySelector('.absolution-modal__dialog')).toBeNull();
    expect(container.querySelectorAll('[data-testid="absolution-experience"]')).toHaveLength(1);

    expect(screen.getByRole('link', { name: /Full page/ })).toHaveAttribute(
      'href',
      '/absolution'
    );

    await waitFor(() =>
      expect(screen.getByTestId('temple-modal')).toHaveAttribute(
        'data-state',
        'open'
      )
    );
  });

  it('keeps the ceremony in the shared scroll slot and closes with Escape', async () => {
    const { container, unmount } = render(<AbsolutionModalRoute />);

    const content = container.querySelector('.temple-modal__content');

    expect(content).not.toBeNull();
    expect(content).toHaveAttribute('data-ritual-scene', 'scroll');

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.getByTestId('temple-modal')).toHaveAttribute(
      'data-state',
      'closed'
    );

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1), {
      timeout: 1500,
    });

    unmount();
  });
});
