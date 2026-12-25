import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  BoardService,
  BoardMessage,
  BoardFilter,
  BoardTargetScope,
  BoardWorkflowStatus,
  CreateBoardMessageRequest
} from '../../core/services/board.service';
import { AuthService } from '../../core/services/auth.service';
import { ApiService } from '../../core/services/api.service';
import { User } from '../../core/models';

@Component({
  selector: 'app-board',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-bold text-slate-800">Bacheca Comunicazioni</h1>
          <p class="text-sm text-slate-500">
            @if (isStaff()) {
              Avvisi interni per il team, segnalazioni dai docenti e comunicazioni di turno
            } @else {
              Avvisi dalla segreteria e segnalazioni operative
            }
          </p>
        </div>

        <button
          type="button"
          (click)="toggleComposer()"
          class="inline-flex items-center justify-center px-4 py-2.5 bg-[#3857F1] hover:bg-blue-700 text-white font-semibold rounded-xl shadow-sm shadow-blue-500/20 transition-all text-sm cursor-pointer"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
          </svg>
          {{ showComposer() ? 'Chiudi Modulo' : (isStaff() ? 'Nuovo Avviso' : 'Segnala alla Segreteria') }}
        </button>
      </div>

      <!-- Form Nuovo Messaggio / Segnalazione -->
      @if (showComposer()) {
        <form (ngSubmit)="submitMessage()" class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 space-y-4">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 class="text-base font-bold text-slate-800">
              {{ isStaff() ? 'Invia Avviso in Bacheca' : 'Nuova Segnalazione alla Segreteria' }}
            </h2>
            @if (!isStaff()) {
              <span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                Destinatario: Segreteria (Da gestire)
              </span>
            }
          </div>

          @if (isStaff()) {
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Destinatari</label>
                <select
                  [(ngModel)]="targetScope"
                  name="targetScope"
                  class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
                >
                  <option value="ALL_STAFF">Tutto lo Staff</option>
                  <option value="OFFICE_ONLY">Solo Segreteria / Admin</option>
                  <option value="SINGLE_USER">Utente Singolo</option>
                  <option value="SHIFT_DATE">Docenti in Turno (Data)</option>
                </select>
              </div>

              @if (targetScope === 'SINGLE_USER') {
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Seleziona Utente</label>
                  <select
                    [(ngModel)]="targetUserId"
                    name="targetUserId"
                    required
                    class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
                  >
                    <option value="">-- Scegli utente --</option>
                    @for (u of users(); track u.id) {
                      <option [value]="u.id">{{ u.first_name }} {{ u.last_name }} ({{ u.email }})</option>
                    }
                  </select>
                </div>
              }

              @if (targetScope === 'SHIFT_DATE') {
                <div>
                  <label class="block text-xs font-semibold text-slate-600 mb-1">Data Turno</label>
                  <input
                    type="date"
                    [(ngModel)]="targetShiftDate"
                    name="targetShiftDate"
                    required
                    class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
                  />
                </div>
              }

              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Stato Iniziale</label>
                <select
                  [(ngModel)]="workflowStatus"
                  name="workflowStatus"
                  class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
                >
                  <option value="INFO">Informativo</option>
                  <option value="DA_GESTIRE">Da gestire</option>
                </select>
              </div>
            </div>
          }

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Oggetto <span class="text-rose-500">*</span></label>
            <input
              type="text"
              [(ngModel)]="title"
              name="title"
              required
              maxlength="200"
              placeholder="Es. Cambio turno, segnalazione materiale o avviso urgente"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
            />
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Messaggio <span class="text-rose-500">*</span></label>
            <textarea
              [(ngModel)]="body"
              name="body"
              required
              rows="3"
              placeholder="Scrivi i dettagli della comunicazione..."
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
            ></textarea>
          </div>

          @if (formError()) {
            <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {{ formError() }}
            </div>
          }

          <div class="flex justify-end gap-2">
            <button
              type="button"
              (click)="showComposer.set(false)"
              class="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Annulla
            </button>
            <button
              type="submit"
              [disabled]="submitting() || !title.trim() || !body.trim()"
              class="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-[#3857F1] hover:bg-blue-700 disabled:opacity-50 transition-all shadow-sm"
            >
              {{ submitting() ? 'Invio...' : 'Pubblica' }}
            </button>
          </div>
        </form>
      }

      <!-- Filter Tabs -->
      <div class="bg-white rounded-2xl p-3 shadow-sm border border-slate-200/80 flex items-center gap-2 overflow-x-auto">
        <button
          type="button"
          (click)="setFilter('ALL')"
          class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer"
          [ngClass]="activeFilter() === 'ALL' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
        >
          Tutte
        </button>
        <button
          type="button"
          (click)="setFilter('UNREAD')"
          class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
          [ngClass]="activeFilter() === 'UNREAD' ? 'bg-[#3857F1] text-white' : 'bg-blue-50 text-blue-700 hover:bg-blue-100'"
        >
          <span>Non lette</span>
          @if (unreadCount() > 0) {
            <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-white/90 text-[#3857F1]">
              {{ unreadCount() }}
            </span>
          }
        </button>
        <button
          type="button"
          (click)="setFilter('DA_GESTIRE')"
          class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer"
          [ngClass]="activeFilter() === 'DA_GESTIRE' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-800 hover:bg-amber-100'"
        >
          <span>Da gestire</span>
          @if (daGestireCount() > 0) {
            <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-white/90 text-amber-800">
              {{ daGestireCount() }}
            </span>
          }
        </button>
        <button
          type="button"
          (click)="setFilter('RISOLTO')"
          class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer"
          [ngClass]="activeFilter() === 'RISOLTO' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'"
        >
          Risolte
        </button>
      </div>

      <!-- Error State -->
      @if (errorMessage()) {
        <div class="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {{ errorMessage() }}
        </div>
      }

      <!-- Messages List -->
      @if (loading()) {
        <div class="bg-white rounded-2xl p-12 text-center text-slate-400 border border-slate-200/80">
          Caricamento comunicazioni in corso...
        </div>
      } @else if (filteredMessages().length === 0) {
        <div class="bg-white rounded-2xl p-12 text-center text-slate-400 border border-slate-200/80">
          Nessuna comunicazione presente in questa vista.
        </div>
      } @else {
        <div class="space-y-3">
          @for (msg of filteredMessages(); track msg.id) {
            <article
              class="bg-white rounded-2xl p-5 border shadow-sm transition-all"
              [ngClass]="{
                'border-blue-300 ring-1 ring-blue-100': !msg.is_read,
                'border-slate-200/80': msg.is_read
              }"
            >
              <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div class="space-y-1.5 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    @if (!msg.is_read) {
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-blue-100 text-blue-700">
                        Nuovo
                      </span>
                    }
                    <span
                      class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                      [ngClass]="{
                        'bg-amber-100 text-amber-800': msg.workflow_status === 'DA_GESTIRE',
                        'bg-emerald-100 text-emerald-800': msg.workflow_status === 'RISOLTO',
                        'bg-slate-100 text-slate-700': msg.workflow_status === 'INFO'
                      }"
                    >
                      {{ statusLabel(msg.workflow_status) }}
                    </span>
                    <span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-50 text-indigo-700">
                      {{ scopeLabel(msg) }}
                    </span>
                  </div>

                  <h3 class="text-base font-bold text-slate-800">{{ msg.title }}</h3>
                  <p class="text-sm text-slate-600 whitespace-pre-line">{{ msg.body }}</p>

                  <div class="text-xs text-slate-400 pt-1 flex flex-wrap items-center gap-3">
                    <span>Da: <strong class="text-slate-600">{{ msg.author_name || 'Sistema' }}</strong></span>
                    <span>{{ msg.created_at | date:'dd/MM/yyyy HH:mm' }}</span>
                    @if (msg.resolved_at) {
                      <span class="text-emerald-600">Risolto il {{ msg.resolved_at | date:'dd/MM/yyyy HH:mm' }}</span>
                    }
                  </div>
                </div>

                <!-- Actions -->
                <div class="flex flex-wrap sm:flex-col items-end gap-2 shrink-0">
                  @if (!msg.is_read) {
                    <button
                      type="button"
                      (click)="markRead(msg)"
                      class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
                    >
                      Segna come letto
                    </button>
                  }

                  @if (isStaff()) {
                    @if (msg.workflow_status !== 'DA_GESTIRE') {
                      <button
                        type="button"
                        (click)="changeWorkflowStatus(msg, 'DA_GESTIRE')"
                        class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 transition-colors cursor-pointer"
                      >
                        Da gestire
                      </button>
                    }
                    @if (msg.workflow_status !== 'RISOLTO') {
                      <button
                        type="button"
                        (click)="changeWorkflowStatus(msg, 'RISOLTO')"
                        class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer"
                      >
                        Risolto
                      </button>
                    }
                  }
                </div>
              </div>
            </article>
          }
        </div>
      }
    </div>
  `
})
export class BoardComponent implements OnInit {
  private boardService = inject(BoardService);
  private apiService = inject(ApiService);
  authService = inject(AuthService);

  messages = signal<BoardMessage[]>([]);
  users = signal<User[]>([]);
  activeFilter = signal<BoardFilter>('ALL');
  loading = signal(true);
  errorMessage = signal<string | null>(null);

  // Composer state
  showComposer = signal(false);
  submitting = signal(false);
  formError = signal<string | null>(null);

  targetScope: BoardTargetScope = 'ALL_STAFF';
  targetUserId = '';
  targetShiftDate = '';
  workflowStatus: BoardWorkflowStatus = 'INFO';
  title = '';
  body = '';

  isStaff = computed(() => this.authService.isAdmin() || this.authService.isOffice());

  unreadCount = computed(() => this.messages().filter(m => !m.is_read).length);
  daGestireCount = computed(() => this.messages().filter(m => m.workflow_status === 'DA_GESTIRE').length);

  filteredMessages = computed(() => {
    const f = this.activeFilter();
    const list = this.messages();
    if (f === 'UNREAD') return list.filter(m => !m.is_read);
    if (f === 'DA_GESTIRE') return list.filter(m => m.workflow_status === 'DA_GESTIRE');
    if (f === 'RISOLTO') return list.filter(m => m.workflow_status === 'RISOLTO');
    return list;
  });

  ngOnInit(): void {
    this.loadMessages();
    this.boardService.getUnreadSummary().subscribe({ error: () => {} });
    if (this.isStaff()) {
      this.apiService.getUsers().subscribe({
        next: data => this.users.set(data),
        error: () => {}
      });
    }
  }

  loadMessages(): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.boardService.getMessages().subscribe({
      next: list => {
        this.messages.set(list);
        this.loading.set(false);
      },
      error: err => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.error || 'Errore nel caricamento della bacheca.');
      }
    });
  }

  setFilter(filter: BoardFilter): void {
    this.activeFilter.set(filter);
  }

  toggleComposer(): void {
    this.showComposer.update(v => !v);
    this.formError.set(null);
  }

  submitMessage(): void {
    if (!this.title.trim() || !this.body.trim()) return;

    const staff = this.isStaff();
    if (staff && this.targetScope === 'SINGLE_USER' && !this.targetUserId) {
      this.formError.set('Seleziona un utente destinatario.');
      return;
    }
    if (staff && this.targetScope === 'SHIFT_DATE' && !this.targetShiftDate) {
      this.formError.set('Seleziona la data del turno.');
      return;
    }

    const payload: CreateBoardMessageRequest = staff
      ? {
          target_scope: this.targetScope,
          target_user_id: this.targetScope === 'SINGLE_USER' ? this.targetUserId : null,
          target_shift_date: this.targetScope === 'SHIFT_DATE' ? this.targetShiftDate : null,
          title: this.title.trim(),
          body: this.body.trim(),
          workflow_status: this.workflowStatus
        }
      : {
          target_scope: 'OFFICE_ONLY',
          title: this.title.trim(),
          body: this.body.trim(),
          workflow_status: 'DA_GESTIRE'
        };

    this.submitting.set(true);
    this.formError.set(null);

    this.boardService.createMessage(payload).subscribe({
      next: created => {
        this.submitting.set(false);
        this.messages.update(list => [created, ...list]);
        this.title = '';
        this.body = '';
        this.targetUserId = '';
        this.targetShiftDate = '';
        this.showComposer.set(false);
      },
      error: err => {
        this.submitting.set(false);
        this.formError.set(err?.error?.error || 'Errore durante la pubblicazione del messaggio.');
      }
    });
  }

  markRead(msg: BoardMessage): void {
    this.boardService.markAsRead(msg.id).subscribe({
      next: () => {
        this.messages.update(list =>
          list.map(m => (m.id === msg.id ? { ...m, is_read: true } : m))
        );
      },
      error: err => {
        this.errorMessage.set(err?.error?.error || 'Errore durante la segnatura come letto.');
      }
    });
  }

  changeWorkflowStatus(msg: BoardMessage, status: BoardWorkflowStatus): void {
    this.boardService.updateStatus(msg.id, status).subscribe({
      next: updated => {
        this.messages.update(list =>
          list.map(m =>
            m.id === msg.id
              ? { ...m, workflow_status: updated?.workflow_status ?? status, resolved_at: updated?.resolved_at ?? m.resolved_at }
              : m
          )
        );
        this.boardService.getUnreadSummary().subscribe({ error: () => {} });
      },
      error: err => {
        this.errorMessage.set(err?.error?.error || 'Errore durante l\'aggiornamento dello stato.');
      }
    });
  }

  statusLabel(status: BoardWorkflowStatus): string {
    switch (status) {
      case 'DA_GESTIRE':
        return 'Da gestire';
      case 'RISOLTO':
        return 'Risolto';
      default:
        return 'Info';
    }
  }

  scopeLabel(msg: BoardMessage): string {
    switch (msg.target_scope) {
      case 'ALL_STAFF':
        return 'Tutto lo Staff';
      case 'OFFICE_ONLY':
        return 'Segreteria / Admin';
      case 'SINGLE_USER':
        return msg.target_user_name ? `Per: ${msg.target_user_name}` : 'Utente Singolo';
      case 'SHIFT_DATE':
        return msg.target_shift_date ? `Turno: ${msg.target_shift_date}` : 'Turno';
    }
  }
}
