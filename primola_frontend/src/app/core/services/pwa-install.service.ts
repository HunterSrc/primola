import { Injectable, computed, signal } from '@angular/core';

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISSED_STORAGE_KEY = 'primola_pwa_install_dismissed';

@Injectable({
  providedIn: 'root'
})
export class PwaInstallService {
  private readonly deferredPrompt = signal<BeforeInstallPromptEvent | null>(null);
  private readonly isStandaloneState = signal<boolean>(false);
  private readonly isIosInstallableState = signal<boolean>(false);
  private readonly isDismissedState = signal<boolean>(false);

  readonly canInstall = computed(() => this.deferredPrompt() !== null);
  readonly isStandalone = this.isStandaloneState.asReadonly();
  readonly isIosInstallable = this.isIosInstallableState.asReadonly();
  readonly isDismissed = this.isDismissedState.asReadonly();

  readonly showBanner = computed(
    () =>
      !this.isStandaloneState() &&
      !this.isDismissedState() &&
      (this.canInstall() || this.isIosInstallableState())
  );

  constructor() {
    this.init();
  }

  init(): void {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return;
    }

    this.isStandaloneState.set(this.detectStandalone());
    this.isDismissedState.set(this.readDismissed());
    this.isIosInstallableState.set(this.detectIosSafari());

    window.addEventListener('beforeinstallprompt', this.handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', this.handleAppInstalled);
  }

  private readonly handleBeforeInstallPrompt = (event: Event): void => {
    event.preventDefault();
    this.deferredPrompt.set(event as BeforeInstallPromptEvent);
  };

  private readonly handleAppInstalled = (): void => {
    this.deferredPrompt.set(null);
    this.isStandaloneState.set(true);
  };

  async promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    const promptEvent = this.deferredPrompt();
    if (!promptEvent) {
      return 'unavailable';
    }

    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    this.deferredPrompt.set(null);

    if (outcome === 'accepted') {
      this.isStandaloneState.set(true);
    }

    return outcome;
  }

  dismiss(): void {
    this.isDismissedState.set(true);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(DISMISSED_STORAGE_KEY, '1');
      } catch {
        // Ignora errori di accesso a localStorage (es. navigazione privata restrittiva)
      }
    }
  }

  private detectStandalone(): boolean {
    const matchesDisplayMode =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    return matchesDisplayMode || iosStandalone;
  }

  private detectIosSafari(): boolean {
    const ua = navigator.userAgent || '';
    const isIos =
      /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
    return isIos && isSafari && !this.detectStandalone();
  }

  private readDismissed(): boolean {
    try {
      return window.localStorage.getItem(DISMISSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }
}
