import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuditService, AuditEntityType, AuditLogEntry } from '../../core/services/audit.service';

@Component({
  selector: 'app-audit-logs',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-bold text-slate-800">Registro Modifiche (Audit Log)</h1>
          <p class="text-sm text-slate-500">Storico cronologico delle operazioni critiche su presenze, pagamenti, anagrafica e utenti</p>
        </div>
        <button
          type="button"
          (click)="loadLogs()"
          class="inline-flex items-center justify-center px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
        >
          Aggiorna
        </button>
      </div>

      <!-- Filtri -->
      <div class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/80 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
        <div class="sm:col-span-2">
          <label class="block text-xs font-semibold text-slate-600 mb-1">Entità</label>
          <select
            [(ngModel)]="entityType"
            (ngModelChange)="loadLogs()"
            name="entityType"
            class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
          >
            <option value="ALL">Tutte le entità</option>
            <option value="ATTENDANCE">Presenze (ATTENDANCE)</option>
            <option value="PAYMENT">Pagamenti Doposcuola (PAYMENT)</option>
            <option value="STUDENT">Studenti Doposcuola (STUDENT)</option>
            <option value="COURSE_STUDENT">Studenti Corsi (COURSE_STUDENT)</option>
            <option value="COURSE_PAYMENT">Pagamenti Corsi (COURSE_PAYMENT)</option>
            <option value="USER">Utenti & Ruoli (USER)</option>
          </select>
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-600 mb-1">Dal</label>
          <input
            type="date"
            [(ngModel)]="startDate"
            (ngModelChange)="loadLogs()"
            name="startDate"
            class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
          />
        </div>

        <div>
          <label class="block text-xs font-semibold text-slate-600 mb-1">Al</label>
          <input
            type="date"
            [(ngModel)]="endDate"
            (ngModelChange)="loadLogs()"
            name="endDate"
            class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#3857F1]"
          />
        </div>
      </div>

      @if (errorMessage()) {
        <div class="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {{ errorMessage() }}
        </div>
      }

      <!-- Tabella / Lista -->
      <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
        @if (loading()) {
          <div class="p-12 text-center text-slate-400">Caricamento registro modifiche...</div>
        } @else if (logs().length === 0) {
          <div class="p-12 text-center text-slate-400">Nessun evento registrato per i filtri selezionati.</div>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-50/70 border-b border-slate-200/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th class="py-3 px-4">Data / Ora</th>
                  <th class="py-3 px-4">Operatore</th>
                  <th class="py-3 px-4">Ruolo</th>
                  <th class="py-3 px-4">Entità / Azione</th>
                  <th class="py-3 px-4">Riepilogo</th>
                  <th class="py-3 px-4 text-right">Dettagli</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 text-sm">
                @for (log of logs(); track log.id) {
                  <tr class="hover:bg-slate-50/60 transition-colors">
                    <td class="py-3 px-4 text-xs text-slate-500 font-mono whitespace-nowrap">
                      {{ log.created_at | date:'dd/MM/yyyy HH:mm:ss' }}
                    </td>
                    <td class="py-3 px-4 font-medium text-slate-800">
                      {{ log.actor_name || 'Sistema' }}
                    </td>
                    <td class="py-3 px-4">
                      @if (log.actor_role) {
                        <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700">
                          {{ log.actor_role }}
                        </span>
                      } @else {
                        <span class="text-slate-400">-</span>
                      }
                    </td>
                    <td class="py-3 px-4 whitespace-nowrap">
                      <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 mr-1.5">
                        {{ log.entity_type }}
                      </span>
                      <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800">
                        {{ log.action }}
                      </span>
                    </td>
                    <td class="py-3 px-4 text-slate-700">
                      {{ log.summary }}
                    </td>
                    <td class="py-3 px-4 text-right">
                      @if (hasDetails(log)) {
                        <button
                          type="button"
                          (click)="toggleExpand(log.id)"
                          class="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#3857F1] hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          {{ isExpanded(log.id) ? 'Nascondi' : 'Mostra' }}
                        </button>
                      } @else {
                        <span class="text-xs text-slate-300">-</span>
                      }
                    </td>
                  </tr>
                  @if (isExpanded(log.id) && hasDetails(log)) {
                    <tr class="bg-slate-50/90">
                      <td colspan="6" class="px-4 py-3">
                        <pre class="text-xs font-mono text-slate-700 bg-white p-3 rounded-xl border border-slate-200 overflow-x-auto">{{ formatDetails(log.details) }}</pre>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </div>
  `
})
export class AuditLogsComponent implements OnInit {
  private auditService = inject(AuditService);

  logs = signal<AuditLogEntry[]>([]);
  loading = signal(true);
  errorMessage = signal<string | null>(null);
  expandedIds = signal<Set<string>>(new Set());

  entityType: AuditEntityType = 'ALL';
  startDate = '';
  endDate = '';

  ngOnInit(): void {
    this.loadLogs();
  }

  loadLogs(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.auditService
      .getAuditLogs({
        entityType: this.entityType,
        startDate: this.startDate || undefined,
        endDate: this.endDate || undefined
      })
      .subscribe({
        next: data => {
          this.logs.set(data);
          this.loading.set(false);
        },
        error: err => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.error || 'Errore nel caricamento del registro modifiche.');
        }
      });
  }

  toggleExpand(id: string): void {
    this.expandedIds.update(set => {
      const next = new Set(set);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  isExpanded(id: string): boolean {
    return this.expandedIds().has(id);
  }

  hasDetails(log: AuditLogEntry): boolean {
    return !!log.details && Object.keys(log.details).length > 0;
  }

  formatDetails(details: Record<string, any> | null | undefined): string {
    return JSON.stringify(details ?? {}, null, 2);
  }
}
