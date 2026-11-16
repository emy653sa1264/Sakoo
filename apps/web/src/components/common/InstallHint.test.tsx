import { act, fireEvent, render, screen } from '@testing-library/react';
import { InstallHint, INSTALL_HINT_KEY } from './InstallHint';

const IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

function setUA(ua: string) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ua);
}
function setStandalone(on: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q: string) =>
      ({
        matches: on && q.includes('standalone'),
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        onchange: null,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('InstallHint', () => {
  it('iOS Safari, not standalone → shows the share-sheet hint', () => {
    setUA(IOS_UA);
    setStandalone(false);
    render(<InstallHint />);
    expect(screen.getByText('برای نصب: دکمهٔ اشتراک‌گذاری ← Add to Home Screen')).toBeInTheDocument();
  });

  it('standalone → hidden', () => {
    setUA(IOS_UA);
    setStandalone(true);
    const { container } = render(<InstallHint />);
    expect(container).toBeEmptyDOMElement();
  });

  it('previously dismissed → hidden', () => {
    setUA(IOS_UA);
    setStandalone(false);
    localStorage.setItem(INSTALL_HINT_KEY, '1');
    const { container } = render(<InstallHint />);
    expect(container).toBeEmptyDOMElement();
  });

  it('dismiss button hides it and remembers', () => {
    setUA(IOS_UA);
    setStandalone(false);
    render(<InstallHint />);
    fireEvent.click(screen.getByRole('button', { name: 'بستن' }));
    expect(screen.queryByText(/Add to Home Screen/)).not.toBeInTheDocument();
    expect(localStorage.getItem(INSTALL_HINT_KEY)).toBe('1');
  });

  it('Android: shows «نصب اپلیکیشن» after beforeinstallprompt and calls prompt()', async () => {
    setUA(ANDROID_UA);
    setStandalone(false);
    render(<InstallHint />);
    expect(screen.queryByRole('button', { name: 'نصب اپلیکیشن' })).not.toBeInTheDocument();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const evt = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    act(() => {
      window.dispatchEvent(evt);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'نصب اپلیکیشن' }));
    });
    expect(prompt).toHaveBeenCalledOnce();
  });
});
