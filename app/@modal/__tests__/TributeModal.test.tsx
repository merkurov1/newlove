import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TributeModal from '@/app/@modal/(.)tribute/page';

const back = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ back }),
  usePathname: () => '/tribute',
}));

jest.mock('@/lib/templeLogger', () => ({
  logTempleEvent: jest.fn(async () => true),
}));

jest.mock('@/app/tribute/TributeExperience', () => ({
  __esModule: true,
  default: ({ embedded }: { embedded?: boolean }) => (
    <div data-testid="tribute-experience">embedded:{String(embedded)}</div>
  ),
}));

describe('Tribute modal shell', () => {
  beforeEach(() => {
    back.mockClear();
    window.sessionStorage.clear();
    document.body.className = '';
  });

  it('renders one shared dialog with the embedded Tribute surface', () => {
    const { container } = render(<TributeModal />);

    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Tribute ritual' })).toHaveAttribute(
      'aria-modal',
      'true'
    );
    expect(screen.getByTestId('tribute-experience')).toHaveTextContent('embedded:true');
    expect(container.querySelector('.temple-modal')).toBeTruthy();
    expect(container.querySelector('.temple-topbar')).toBeNull();
    expect(document.body).toHaveClass('ritual-modal-open');
  });

  it('closes from the shared header control', async () => {
    render(<TributeModal />);

    fireEvent.click(screen.getByRole('button', { name: /Temple/i }));

    await waitFor(() => expect(back).toHaveBeenCalledTimes(1), {
      timeout: 1500,
    });
  });
});
