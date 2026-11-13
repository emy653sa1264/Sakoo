import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, stubApi } from '@/test-utils';
import { InstallPrompt } from './InstallPrompt';
import { InstallProvider } from './install';
import { OnlineBanner } from './OnlineBanner';
import { UpdatePrompt } from './UpdatePrompt';
import { UpdateRequiredGate } from './UpdateRequiredGate';

const sw = vi.hoisted(() => ({ needRefresh: false, setNeedRefresh: vi.fn(), update: vi.fn() }));
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [sw.needRefresh, sw.setNeedRefresh],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: sw.update,
  }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sw.needRefresh = false;
  sw.setNeedRefresh.mockClear();
  sw.update.mockClear();
});

describe('UpdatePrompt', () => {
  it('is hidden until a new version waits', () => {
    render(<UpdatePrompt />);
    expect(screen.queryByText('نسخهٔ جدید آماده است')).not.toBeInTheDocument();
  });

  it('appears on needRefresh and applies the update on click', () => {
    sw.needRefresh = true;
    render(<UpdatePrompt />);
    expect(screen.getByText('نسخهٔ جدید آماده است')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'به‌روزرسانی' }));
    expect(sw.update).toHaveBeenCalledWith(true);
  });

  it('can be dismissed', () => {
    sw.needRefresh = true;
    render(<UpdatePrompt />);
    fireEvent.click(screen.getByRole('button', { name: 'بعداً' }));
    expect(sw.setNeedRefresh).toHaveBeenCalledWith(false);
  });
});

describe('UpdateRequiredGate', () => {
  const gate = () => render(<UpdateRequiredGate><p>app</p></UpdateRequiredGate>);

  it('blocks with a reload button when minSupportedBuild is above the current build', async () => {
    stubApi({ 'GET /api/app/version-policy': () => json(200, { minSupportedBuild: __APP_BUILD__ + 1 }) });
    gate();
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(screen.queryByText('app')).not.toBeInTheDocument();
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    fireEvent.click(screen.getByRole('button', { name: 'بارگذاری دوباره' }));
    expect(reload).toHaveBeenCalled();
  });

  it('passes on an equal build', async () => {
    const api = stubApi({ 'GET /api/app/version-policy': () => json(200, { minSupportedBuild: __APP_BUILD__ }) });
    gate();
    await waitFor(() => expect(api.count('GET /api/app/version-policy')).toBe(1));
    expect(screen.getByText('app')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it.each([
    ['server error', () => json(500, { code: 'X', message: 'x' })],
    ['malformed answer', () => json(200, { minSupportedBuild: 'big' })],
    ['network failure', () => Promise.reject(new TypeError('offline'))],
  ])('fails open on %s', async (_n, handler) => {
    const api = stubApi({ 'GET /api/app/version-policy': handler as never });
    gate();
    await waitFor(() => expect(api.count('GET /api/app/version-policy')).toBe(1));
    await act(async () => {});
    expect(screen.getByText('app')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('InstallPrompt', () => {
  const setup = () =>
    render(
      <InstallProvider>
        <InstallPrompt />
      </InstallProvider>,
    );

  it('renders nothing when the browser offers no install', () => {
    const { container } = setup();
    expect(container).toBeEmptyDOMElement();
  });

  it('captures beforeinstallprompt, shows a button and triggers the native prompt once', async () => {
    setup();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const ev = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    act(() => {
      window.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'نصب برنامه' }));
    await waitFor(() => expect(prompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'نصب برنامه' })).not.toBeInTheDocument());
  });

  it('hides the button after appinstalled', () => {
    setup();
    act(() => {
      window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: 'accepted' }) }));
    });
    expect(screen.getByRole('button', { name: 'نصب برنامه' })).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(screen.queryByRole('button', { name: 'نصب برنامه' })).not.toBeInTheDocument();
  });

  it('shows the add-to-home-screen hint on iOS', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Safari');
    setup();
    expect(screen.getByText(/افزودن به صفحهٔ اصلی/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'نصب برنامه' })).not.toBeInTheDocument();
  });
});

describe('OnlineBanner', () => {
  const setOnline = (v: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(v);

  it('is hidden online and reacts to offline/online events', () => {
    setOnline(true);
    render(<OnlineBanner />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('status')).toHaveTextContent('اتصال اینترنت برقرار نیست');
    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
