import { Component, inject } from '@angular/core';
import { PwaInstallService } from '../../../core/services/pwa-install.service';

@Component({
  selector: 'app-pwa-install-banner',
  standalone: true,
  template: `
    @if (pwa.showBanner()) {
      <div
        role="region"
        aria-label="Installa applicazione Primola"
        class="fixed inset-x-0 bottom-0 z-50 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none"
      >
        <div
          class="pointer-events-auto mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-blue-100 bg-white/95 px-3.5 py-2.5 shadow-lg shadow-slate-900/10 backdrop-blur-sm"
        >
          <img
            src="icons/icon-192x192.png"
            alt="Primola"
            class="h-10 w-10 shrink-0 rounded-xl border border-slate-100 object-contain bg-white"
          />

          <div class="min-w-0 flex-1">
            @if (pwa.canInstall()) {
              <p class="truncate text-sm font-semibold text-slate-900">Installa Primola</p>
              <p class="truncate text-xs text-slate-500">Accesso rapido dalla schermata Home</p>
            } @else {
              <p class="text-xs font-medium leading-snug text-slate-800">
                Installa Primola: tocca
                <span class="font-semibold text-[#3857F1]">Condividi</span>
                e poi «Aggiungi alla schermata Home»
              </p>
            }
          </div>

          @if (pwa.canInstall()) {
            <button
              type="button"
              (click)="install()"
              class="shrink-0 rounded-xl bg-[#3857F1] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 active:scale-95"
            >
              Installa
            </button>
          }

          <button
            type="button"
            (click)="pwa.dismiss()"
            aria-label="Chiudi avviso installazione"
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fill-rule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clip-rule="evenodd"
              />
            </svg>
          </button>
        </div>
      </div>
    }
  `
})
export class PwaInstallBannerComponent {
  readonly pwa = inject(PwaInstallService);

  async install(): Promise<void> {
    await this.pwa.promptInstall();
  }
}
