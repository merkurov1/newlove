const mockHtml2Canvas = jest.fn();

jest.mock('html2canvas', () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockHtml2Canvas(...args),
}));

import { downloadCertificateElement } from '../download';

function canvasWithBlob() {
  return {
    toBlob: (callback: (blob: Blob | null) => void) =>
      callback(new Blob(['png'], { type: 'image/png' })),
    toDataURL: () => 'data:image/png;base64,abc',
  };
}

function canvasWithDataUrl() {
  return {
    toDataURL: () => 'data:image/png;base64,abc',
  };
}

describe('certificate download', () => {
  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  const originalCanShare = Object.getOwnPropertyDescriptor(
    navigator,
    'canShare'
  );

  beforeEach(() => {
    mockHtml2Canvas.mockReset();
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: jest.fn(() => 'blob:absolution'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: jest.fn(),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();

    if (originalShare) {
      Object.defineProperty(navigator, 'share', originalShare);
    } else {
      delete (navigator as unknown as { share?: unknown }).share;
    }

    if (originalCanShare) {
      Object.defineProperty(navigator, 'canShare', originalCanShare);
    } else {
      delete (navigator as unknown as { canShare?: unknown }).canShare;
    }
  });

  it('uses the native share sheet with a real PNG file', async () => {
    const share = jest.fn(async () => {});
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: share,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => true,
    });
    mockHtml2Canvas.mockResolvedValue(canvasWithBlob());

    await expect(
      downloadCertificateElement(document.createElement('div'), 'certificate.png')
    ).resolves.toBe('shared');

    expect(share).toHaveBeenCalledTimes(1);
    const data = share.mock.calls[0][0] as ShareData;
    expect(data.files?.[0]).toBeInstanceOf(File);
    expect(data.files?.[0]?.name).toBe('certificate.png');
  });

  it('falls back to an anchor download when sharing is unavailable', async () => {
    delete (navigator as unknown as { share?: unknown }).share;
    delete (navigator as unknown as { canShare?: unknown }).canShare;
    mockHtml2Canvas.mockResolvedValue(canvasWithBlob());

    await expect(
      downloadCertificateElement(document.createElement('div'), 'certificate.png')
    ).resolves.toBe('downloaded');

    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('supports old canvases without toBlob', async () => {
    delete (navigator as unknown as { share?: unknown }).share;
    mockHtml2Canvas.mockResolvedValue(canvasWithDataUrl());

    await expect(
      downloadCertificateElement(document.createElement('div'), 'certificate.png')
    ).resolves.toBe('downloaded');

    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });

  it('reports a failed export without claiming a download', async () => {
    mockHtml2Canvas.mockRejectedValue(new Error('canvas failed'));

    await expect(
      downloadCertificateElement(document.createElement('div'), 'certificate.png')
    ).resolves.toBe('failed');
  });
});
