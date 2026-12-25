import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import HomeRooms from '../HomeRooms';

jest.mock('next/image', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    const { fill: _fill, sizes: _sizes, ...rest } = props;
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...rest} />;
  },
}));

beforeAll(() => {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: true,
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function ask(question: string) {
  fireEvent.change(screen.getByLabelText('Ask Pierrot'), {
    target: { value: question },
  });
  fireEvent.click(screen.getByLabelText('Send'));
}

describe('HomeRooms host panel', () => {
  it('shows the live answer with one main action', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        reply: 'Скоро откроем. Оставьте почту — напишу.',
        cta: { label: 'Открыть Кухню', href: '/kitchen', kind: 'internal' },
      }),
    })) as never;

    render(<HomeRooms />);
    await ask('Что с кухней?');

    await waitFor(() =>
      expect(screen.getByText('Скоро откроем. Оставьте почту — напишу.')).toBeInTheDocument()
    );
    expect(screen.getByRole('link', { name: /Открыть Кухню/ })).toHaveAttribute('href', '/kitchen');
  });

  it('falls back to keyword routing when the live answer fails', async () => {
    global.fetch = jest.fn(async () => {
      throw new Error('offline');
    }) as never;

    render(<HomeRooms />);
    await ask('show me the temple');

    await waitFor(() =>
      expect(screen.getByText(/Digital Temple\. The Sanctuary of Love\./)).toBeInTheDocument()
    );
  });
});
