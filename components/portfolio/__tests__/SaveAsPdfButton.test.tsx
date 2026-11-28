import { fireEvent, render, screen } from '@testing-library/react';

import { PORTFOLIO_PDF_FILENAME, PORTFOLIO_PDF_PATH } from '@/lib/portfolio/pdf-meta';

import SaveAsPdfButton from '../SaveAsPdfButton';

describe('SaveAsPdfButton', () => {
  let clicked: HTMLAnchorElement | null;
  let clickSpy: jest.SpyInstance;
  let userAgentDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    clicked = null;
    clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      clicked = document.body.lastElementChild as HTMLAnchorElement;
    });
    window.print = jest.fn();
  });

  afterEach(() => {
    clickSpy.mockRestore();
    if (userAgentDescriptor) {
      Object.defineProperty(window.navigator, 'userAgent', userAgentDescriptor);
      userAgentDescriptor = undefined;
    }
  });

  it('requests the standalone PDF route and never calls window.print', () => {
    render(<SaveAsPdfButton />);

    fireEvent.click(screen.getByRole('button', { name: 'Save this portfolio as a PDF' }));

    expect(window.print).not.toHaveBeenCalled();
    expect(clicked).not.toBeNull();
    expect(clicked?.getAttribute('href')).toBe(PORTFOLIO_PDF_PATH);
    expect(clicked?.getAttribute('download')).toBe(PORTFOLIO_PDF_FILENAME);
    expect(clicked?.getAttribute('target')).toBeNull();
    expect(clicked?.isConnected).toBe(false);
  });

  it('opens the PDF in a new tab on iPadOS so Safari can share/save it', () => {
    userAgentDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value:
        'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    });

    render(<SaveAsPdfButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Save this portfolio as a PDF' }));

    expect(window.print).not.toHaveBeenCalled();
    expect(clicked?.getAttribute('href')).toBe(`${PORTFOLIO_PDF_PATH}?inline=1`);
    expect(clicked?.getAttribute('target')).toBe('_blank');
    expect(clicked?.hasAttribute('download')).toBe(false);
  });
});
