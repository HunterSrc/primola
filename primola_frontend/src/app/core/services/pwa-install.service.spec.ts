import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { PwaInstallService, BeforeInstallPromptEvent } from './pwa-install.service';

describe('PwaInstallService', () => {
  const originalMatchMedia = window.matchMedia;
  const originalUserAgent = navigator.userAgent;

  const mockMatchMedia = (matches: boolean) => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(display-mode: standalone)' ? matches : false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }))
    });
  };

  const mockUserAgent = (ua: string) => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () => ua
    });
  };

  beforeEach(() => {
    window.localStorage.clear();
    mockMatchMedia(false);
    mockUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36');
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      value: false
    });
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    mockUserAgent(originalUserAgent);
    vi.restoreAllMocks();
  });

  it('should not show banner initially on Android without beforeinstallprompt', () => {
    const service = new PwaInstallService();
    expect(service.isStandalone()).toBe(false);
    expect(service.canInstall()).toBe(false);
    expect(service.isIosInstallable()).toBe(false);
    expect(service.showBanner()).toBe(false);
  });

  it('should capture beforeinstallprompt and trigger native prompt on Android', async () => {
    const service = new PwaInstallService();
    const promptFn = vi.fn().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent;
    event.prompt = promptFn;
    event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(service.canInstall()).toBe(true);
    expect(service.showBanner()).toBe(true);

    const outcome = await service.promptInstall();
    expect(promptFn).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('accepted');
    expect(service.canInstall()).toBe(false);
    expect(service.isStandalone()).toBe(true);
    expect(service.showBanner()).toBe(false);
  });

  it('should detect standalone mode and hide banner', () => {
    mockMatchMedia(true);
    const service = new PwaInstallService();

    expect(service.isStandalone()).toBe(true);
    expect(service.showBanner()).toBe(false);
  });

  it('should detect iOS Safari when not standalone', () => {
    mockUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    const service = new PwaInstallService();

    expect(service.isIosInstallable()).toBe(true);
    expect(service.showBanner()).toBe(true);
  });

  it('should not show iOS instructions on Chrome for iOS', () => {
    mockUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1');
    const service = new PwaInstallService();

    expect(service.isIosInstallable()).toBe(false);
    expect(service.showBanner()).toBe(false);
  });

  it('should persist dismissed state in localStorage', () => {
    mockUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    const service = new PwaInstallService();

    expect(service.showBanner()).toBe(true);
    service.dismiss();
    expect(service.isDismissed()).toBe(true);
    expect(service.showBanner()).toBe(false);

    const reloadedService = new PwaInstallService();
    expect(reloadedService.isDismissed()).toBe(true);
    expect(reloadedService.showBanner()).toBe(false);
  });
});
