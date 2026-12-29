import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { Student, AfterschoolStudentSummary } from '../../core/models';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';
import { getSelectableYears } from '../../core/utils/date.util';

const WEEKDAY_NAMES_IT = [
  'Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'
];

@Component({
  selector: 'app-afterschool-student-summary',
  standalone: true,
  imports: [CommonModule, FormsModule, AppDatePipe],
  template: `
    <div class="p-4 sm:p-6 max-w-7xl mx-auto space-y-6 pb-12">

      <!-- Header -->
      <div class="bg-white rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div class="flex items-center space-x-2">
            <h1 class="text-xl sm:text-2xl font-bold text-slate-800">Riepilogo Studenti Doposcuola</h1>
            <span class="text-[10px] sm:text-xs bg-emerald-500/10 text-emerald-700 font-bold px-2.5 py-0.5 rounded-full border border-emerald-500/20">
              ADMIN & OFFICE
            </span>
          </div>
          <p class="text-xs sm:text-sm text-slate-500 mt-1">
            Dashboard filtrabile per studente e mese con presenze pagate, effettuate, pasti e report PDF per le famiglie
          </p>
        </div>
      </div>

      <!-- Barra Filtri: Studente + Mese/Anno -->
      <div class="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div class="lg:col-span-4 space-y-1.5">
          <label for="studentSearch" class="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Cerca Studente
          </label>
          <input
            id="studentSearch"
            type="text"
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTerm.set($event)"
            placeholder="Filtra per cognome o nome..."
            class="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
          />
        </div>

        <div class="lg:col-span-4 space-y-1.5">
          <label for="studentSelect" class="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Studente
          </label>
          <select
            id="studentSelect"
            [(ngModel)]="selectedStudentId"
            (ngModelChange)="loadSummary()"
            class="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="">— Seleziona uno studente —</option>
            @for (s of filteredStudents(); track s.id) {
              <option [value]="s.id">{{ s.last_name }} {{ s.first_name }} ({{ s.school || 'Scuola N/D' }})</option>
            }
          </select>
        </div>

        <div class="lg:col-span-4 space-y-1.5">
          <label class="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Mese e Anno
          </label>
          <div class="flex items-center space-x-1.5 bg-slate-50 p-1 rounded-xl border border-slate-300">
            <button
              type="button"
              (click)="previousMonth()"
              class="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-all cursor-pointer"
              title="Mese precedente"
              aria-label="Mese precedente"
            >
              ◀
            </button>

            <select
              [(ngModel)]="selectedMonth"
              (ngModelChange)="loadSummary()"
              class="flex-1 bg-transparent text-xs sm:text-sm font-semibold text-slate-700 py-1 px-2 border-0 focus:ring-0 cursor-pointer"
              aria-label="Seleziona mese"
            >
              @for (m of monthsList; track m.value) {
                <option [value]="m.value">{{ m.name }}</option>
              }
            </select>

            <select
              [(ngModel)]="selectedYear"
              (ngModelChange)="loadSummary()"
              class="bg-transparent text-xs sm:text-sm font-semibold text-slate-700 py-1 px-2 border-0 focus:ring-0 cursor-pointer"
              aria-label="Seleziona anno"
            >
              @for (y of yearsList; track y) {
                <option [value]="y">{{ y }}</option>
              }
            </select>

            <button
              type="button"
              (click)="nextMonth()"
              class="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-all cursor-pointer"
              title="Mese successivo"
              aria-label="Mese successivo"
            >
              ▶
            </button>
          </div>
        </div>
      </div>

      <!-- Feedback Error/Success -->
      @if (errorMessage()) {
        <div class="p-4 rounded-xl border bg-rose-50 text-rose-800 border-rose-200 text-sm flex items-center justify-between">
          <span>{{ errorMessage() }}</span>
          <button type="button" (click)="errorMessage.set(null)" class="font-bold text-rose-500 hover:text-rose-700 ml-4">✕</button>
        </div>
      }

      @if (loadingStudents()) {
        <div class="bg-white p-12 rounded-2xl text-center text-slate-400 border border-slate-200/80">
          Caricamento elenco studenti...
        </div>
      } @else if (!selectedStudentId) {
        <div class="bg-white p-12 rounded-2xl text-center text-slate-500 border border-dashed border-slate-300">
          Seleziona uno studente per visualizzare il riepilogo mensile e generare il report PDF.
        </div>
      } @else if (loadingSummary()) {
        <div class="bg-white p-12 rounded-2xl text-center text-slate-400 border border-slate-200/80">
          Caricamento riepilogo mensile...
        </div>
      } @else if (summary(); as data) {

        <!-- Box Anagrafica Studente & Tutore -->
        <div class="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="space-y-1">
            <h2 class="text-lg sm:text-xl font-extrabold text-slate-900">
              {{ data.student.last_name }} {{ data.student.first_name }}
            </h2>
            <p class="text-xs sm:text-sm text-slate-500">
              Scuola: <span class="font-semibold text-slate-700">{{ data.student.school || 'Non specificata' }}</span>
              · Periodo: <span class="font-semibold text-slate-700">{{ getMonthName(data.period.month) }} {{ data.period.year }}</span>
            </p>
          </div>

          @if (data.student.main_tutor; as tutor) {
            <div class="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs space-y-0.5">
              <div class="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Tutore principale</div>
              <div class="font-bold text-slate-800">{{ tutor.full_name }}</div>
              <div class="text-slate-500">
                {{ tutor.phone || 'Tel N/D' }}@if (tutor.email) { · {{ tutor.email }} }
              </div>
            </div>
          }
        </div>

        <!-- Alert Arretrati -->
        @if (data.financials.arrears_total > 0) {
          <div class="p-4 rounded-xl border bg-amber-50 text-amber-900 border-amber-300 text-xs sm:text-sm flex items-center justify-between gap-2">
            <div>
              <span class="font-bold">Attenzione:</span> risultano arretrati di mesi precedenti pari a
              <strong>{{ data.financials.arrears_total | currency:'EUR':'symbol':'1.2-2' }}</strong>.
            </div>
          </div>
        }

        <!-- Griglia KPI Numerici -->
        <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
          <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs border-l-4 border-l-emerald-500">
            <span class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">Presenze pagate</span>
            <p class="text-2xl sm:text-3xl font-extrabold text-emerald-700 mt-1">{{ data.metrics.paid_covered_days }}</p>
            <p class="text-[11px] text-slate-400 mt-0.5">Solo pacchetti saldati</p>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs border-l-4 border-l-amber-500">
            <span class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">Non saldate</span>
            <p class="text-2xl sm:text-3xl font-extrabold text-amber-600 mt-1">{{ data.metrics.unpaid_covered_days }}</p>
            <p class="text-[11px] text-slate-400 mt-0.5">Giorni in pacchetti aperti</p>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs border-l-4 border-l-blue-500">
            <span class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">Presenze effettuate</span>
            <p class="text-2xl sm:text-3xl font-extrabold text-blue-700 mt-1">{{ data.metrics.days_present }}</p>
            <p class="text-[11px] text-slate-400 mt-0.5">Su {{ data.metrics.total_covered_days }} gg coperti</p>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs border-l-4 border-l-orange-500">
            <span class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">Presenze extra</span>
            <p class="text-2xl sm:text-3xl font-extrabold text-orange-600 mt-1">{{ data.metrics.extra_days_count }}</p>
            <p class="text-[11px] text-slate-400 mt-0.5">Oltre la copertura</p>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs border-l-4 border-l-rose-500">
            <span class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">Assenze</span>
            <p class="text-2xl sm:text-3xl font-extrabold text-rose-600 mt-1">{{ data.metrics.days_absent }}</p>
            <p class="text-[11px] text-slate-400 mt-0.5">Registrate nel mese</p>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs border-l-4 border-l-indigo-500">
            <span class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">Pasti consumati / pagati</span>
            <p class="text-2xl sm:text-3xl font-extrabold text-indigo-700 mt-1">
              {{ data.metrics.meals_count }} / {{ data.metrics.meals_paid_count }}
            </p>
            <p class="text-[11px] mt-0.5 font-semibold" [class.text-emerald-600]="data.metrics.meals_paid" [class.text-slate-400]="!data.metrics.meals_paid">
              {{ data.metrics.meals_paid ? 'Pasti saldati' : 'Da completare' }}
            </p>
          </div>
        </div>

        <!-- Riepilogo Economico & Pannello Export PDF -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <!-- Riepilogo Economico + Pacchetti -->
          <div class="lg:col-span-2 bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-sm space-y-5">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 class="font-bold text-base text-slate-800">Riepilogo Economico e Pacchetti</h3>
              <span class="text-xs font-bold px-3 py-1 rounded-full"
                    [ngClass]="totalResidualWithArrears() > 0 ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'">
                Residuo: {{ totalResidualWithArrears() | currency:'EUR':'symbol':'1.2-2' }}
              </span>
            </div>

            <div class="overflow-x-auto border border-slate-200 rounded-xl">
              <table class="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr class="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] border-b border-slate-200">
                    <th class="py-2.5 px-4">Voce</th>
                    <th class="py-2.5 px-4 text-right">Dovuto</th>
                    <th class="py-2.5 px-4 text-right">Pagato</th>
                    <th class="py-2.5 px-4 text-right">Residuo</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  <tr>
                    <td class="py-2.5 px-4 font-semibold text-slate-800">Pacchetti mensili</td>
                    <td class="py-2.5 px-4 text-right">{{ data.financials.packages_total | currency:'EUR':'symbol':'1.2-2' }}</td>
                    <td class="py-2.5 px-4 text-right text-emerald-700 font-semibold">{{ data.financials.packages_paid_total | currency:'EUR':'symbol':'1.2-2' }}</td>
                    <td class="py-2.5 px-4 text-right font-semibold" [class.text-rose-600]="data.financials.packages_unpaid_total > 0">
                      {{ data.financials.packages_unpaid_total | currency:'EUR':'symbol':'1.2-2' }}
                    </td>
                  </tr>
                  <tr>
                    <td class="py-2.5 px-4 font-semibold text-slate-800">Presenze extra ({{ data.metrics.extra_days_count }} gg)</td>
                    <td class="py-2.5 px-4 text-right">{{ data.financials.extra_days_total | currency:'EUR':'symbol':'1.2-2' }}</td>
                    <td class="py-2.5 px-4 text-right text-emerald-700 font-semibold">{{ data.financials.extra_allocated | currency:'EUR':'symbol':'1.2-2' }}</td>
                    <td class="py-2.5 px-4 text-right font-semibold" [class.text-rose-600]="data.financials.extra_residual > 0">
                      {{ data.financials.extra_residual | currency:'EUR':'symbol':'1.2-2' }}
                    </td>
                  </tr>
                  <tr>
                    <td class="py-2.5 px-4 font-semibold text-slate-800">Pasti mensa ({{ data.metrics.meals_count }})</td>
                    <td class="py-2.5 px-4 text-right">{{ data.financials.meals_total | currency:'EUR':'symbol':'1.2-2' }}</td>
                    <td class="py-2.5 px-4 text-right text-emerald-700 font-semibold">{{ data.financials.meals_allocated | currency:'EUR':'symbol':'1.2-2' }}</td>
                    <td class="py-2.5 px-4 text-right font-semibold" [class.text-rose-600]="data.financials.meals_residual > 0">
                      {{ data.financials.meals_residual | currency:'EUR':'symbol':'1.2-2' }}
                    </td>
                  </tr>
                  @if (data.financials.arrears_total > 0) {
                    <tr class="bg-amber-50/60">
                      <td class="py-2.5 px-4 font-bold text-amber-900">Arretrati mesi precedenti</td>
                      <td class="py-2.5 px-4 text-right">—</td>
                      <td class="py-2.5 px-4 text-right">—</td>
                      <td class="py-2.5 px-4 text-right font-bold text-amber-800">{{ data.financials.arrears_total | currency:'EUR':'symbol':'1.2-2' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <!-- Pacchetti assegnati -->
            <div class="space-y-2">
              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Pacchetti assegnati nel mese</h4>
              @if (data.assigned_packages.length === 0) {
                <p class="text-xs text-slate-400 italic">Nessun pacchetto assegnato per il mese selezionato.</p>
              } @else {
                <div class="flex flex-wrap gap-2">
                  @for (pkg of data.assigned_packages; track pkg.id) {
                    <div class="px-3 py-2 rounded-xl border text-xs flex items-center gap-2"
                         [ngClass]="pkg.is_paid ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'bg-amber-50 text-amber-900 border-amber-200'">
                      <span class="font-bold">{{ pkg.package_name }}</span>
                      <span>{{ pkg.covered_days }} gg</span>
                      <span class="font-semibold">{{ pkg.amount_paid | currency:'EUR':'symbol':'1.2-2' }}</span>
                      <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold"
                            [ngClass]="pkg.is_paid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'">
                        {{ pkg.is_paid ? 'Pagato' : 'Da saldare' }}
                      </span>
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Pagamenti registrati nel mese -->
            <div class="space-y-2">
              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Pagamenti registrati nel mese</h4>
              @if (data.payments.length === 0) {
                <p class="text-xs text-slate-400 italic">Nessun pagamento registrato nel mese selezionato.</p>
              } @else {
                <ul class="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs sm:text-sm">
                  @for (pay of data.payments; track pay.id) {
                    <li class="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white hover:bg-slate-50">
                      <div>
                        <span class="font-mono font-bold text-slate-700">{{ pay.payment_date | appDate }}</span>
                        <span class="ml-2 text-slate-500">{{ pay.payment_method }}</span>
                        @if (pay.receipt_reference) {
                          <span class="ml-2 text-[11px] text-slate-400">Rif. {{ pay.receipt_reference }}</span>
                        }
                      </div>
                      <span class="font-bold text-emerald-700">{{ pay.total_amount | currency:'EUR':'symbol':'1.2-2' }}</span>
                    </li>
                  }
                </ul>
              }
            </div>
          </div>

          <!-- Pannello Esporta Report PDF -->
          <div class="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-sm space-y-4 h-fit">
            <div class="border-b border-slate-100 pb-3">
              <h3 class="font-bold text-base text-slate-800">Esporta Report PDF</h3>
              <p class="text-xs text-slate-500 mt-0.5">Genera un riepilogo A4 pronto da inviare alla famiglia</p>
            </div>

            <label class="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                [(ngModel)]="includeAmountsInPdf"
                class="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span class="text-xs sm:text-sm text-slate-700">
                <strong class="block text-slate-800">Includi importi in Euro</strong>
                Mostra pacchetti, extra, pasti pagati/residui e arretrati nel PDF.
              </span>
            </label>

            <div class="space-y-1.5">
              <label for="familyNotes" class="block text-xs font-semibold text-slate-600">
                Note per la famiglia (opzionale)
              </label>
              <textarea
                id="familyNotes"
                rows="4"
                maxlength="1500"
                [(ngModel)]="familyNotes"
                placeholder="Es. Grazie per la collaborazione. Eventuale saldo può essere versato entro il 10 del mese."
                class="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white resize-y"
              ></textarea>
              <p class="text-[11px] text-slate-400 text-right">{{ familyNotes.length }} / 1500</p>
            </div>

            <button
              type="button"
              (click)="exportPdf()"
              [disabled]="exportingPdf()"
              class="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#3857F1] hover:bg-blue-700 disabled:bg-slate-400 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
            >
              @if (exportingPdf()) {
                <span>Generazione PDF in corso...</span>
              } @else {
                <span>Esporta PDF</span>
              }
            </button>
          </div>
        </div>

        <!-- Tabella Giornaliera Presenze e Mensa -->
        <div class="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-sm space-y-4">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 class="font-bold text-base text-slate-800">Dettaglio Giornaliero Presenze e Mensa</h3>
            <span class="text-xs font-semibold text-slate-500">
              {{ data.daily_attendances.length }} giornate registrate
            </span>
          </div>

          <div class="overflow-x-auto border border-slate-200 rounded-xl">
            <table class="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr class="bg-slate-50 text-slate-600 font-semibold uppercase text-[11px] border-b border-slate-200">
                  <th class="py-3 px-4">Data</th>
                  <th class="py-3 px-4">Giorno</th>
                  <th class="py-3 px-4">Stato</th>
                  <th class="py-3 px-4 text-center">Mensa</th>
                  <th class="py-3 px-4">Note</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (day of data.daily_attendances; track day.date) {
                  <tr class="hover:bg-slate-50/60 transition-colors">
                    <td class="py-2.5 px-4 font-mono font-bold text-slate-800">{{ day.date | appDate }}</td>
                    <td class="py-2.5 px-4 text-slate-600">{{ getWeekdayLabel(day.date) }}</td>
                    <td class="py-2.5 px-4">
                      <span class="px-2.5 py-0.5 rounded-full text-xs font-bold"
                            [ngClass]="day.status === 'PRESENT' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'">
                        {{ day.status === 'PRESENT' ? 'Presente' : 'Assente' }}
                      </span>
                    </td>
                    <td class="py-2.5 px-4 text-center">
                      <span class="px-2 py-0.5 rounded-full text-xs font-semibold"
                            [ngClass]="day.canteen_used ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-slate-100 text-slate-500'">
                        {{ day.canteen_used ? 'Sì' : 'No' }}
                      </span>
                    </td>
                    <td class="py-2.5 px-4 text-slate-600">{{ day.notes || '—' }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="5" class="py-8 text-center text-slate-400">
                      Nessuna presenza o assenza registrata per questo studente nel mese selezionato.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </div>
  `
})
export class AfterschoolStudentSummaryComponent implements OnInit {
  private readonly apiService = inject(ApiService);

  monthsList = [
    { value: 1, name: 'Gennaio' }, { value: 2, name: 'Febbraio' }, { value: 3, name: 'Marzo' },
    { value: 4, name: 'Aprile' }, { value: 5, name: 'Maggio' }, { value: 6, name: 'Giugno' },
    { value: 7, name: 'Luglio' }, { value: 8, name: 'Agosto' }, { value: 9, name: 'Settembre' },
    { value: 10, name: 'Ottobre' }, { value: 11, name: 'Novembre' }, { value: 12, name: 'Dicembre' }
  ];
  yearsList = getSelectableYears();

  students = signal<Student[]>([]);
  searchTerm = signal<string>('');
  selectedStudentId = '';
  selectedMonth = new Date().getMonth() + 1;
  selectedYear = new Date().getFullYear();

  includeAmountsInPdf = true;
  familyNotes = '';

  loadingStudents = signal<boolean>(false);
  loadingSummary = signal<boolean>(false);
  exportingPdf = signal<boolean>(false);
  errorMessage = signal<string | null>(null);
  summary = signal<AfterschoolStudentSummary | null>(null);

  filteredStudents = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const list = this.students();
    if (!q) return list;
    return list.filter((s) =>
      `${s.last_name} ${s.first_name} ${s.school || ''}`.toLowerCase().includes(q)
    );
  });

  totalResidualWithArrears = computed(() => {
    const f = this.summary()?.financials;
    if (!f) return 0;
    return Number((
      (f.packages_unpaid_total || 0) +
      (f.extra_residual || 0) +
      (f.meals_residual || 0) +
      (f.arrears_total || 0)
    ).toFixed(2));
  });

  ngOnInit(): void {
    this.loadStudents();
  }

  loadStudents(): void {
    this.loadingStudents.set(true);
    this.errorMessage.set(null);
    this.apiService.getStudents().subscribe({
      next: (list) => {
        const sorted = [...(list || [])].sort((a, b) => {
          const cmp = (a.last_name || '').localeCompare(b.last_name || '');
          return cmp !== 0 ? cmp : (a.first_name || '').localeCompare(b.first_name || '');
        });
        this.students.set(sorted);
        this.loadingStudents.set(false);
        if (sorted.length > 0 && !this.selectedStudentId) {
          this.selectedStudentId = String(sorted[0].id);
          this.loadSummary();
        }
      },
      error: () => {
        this.errorMessage.set('Impossibile caricare l\'elenco degli studenti.');
        this.loadingStudents.set(false);
      }
    });
  }

  loadSummary(): void {
    if (!this.selectedStudentId) {
      this.summary.set(null);
      return;
    }

    this.loadingSummary.set(true);
    this.errorMessage.set(null);
    this.apiService.getAfterschoolStudentSummary(
      this.selectedStudentId,
      Number(this.selectedYear),
      Number(this.selectedMonth)
    ).subscribe({
      next: (data) => {
        this.summary.set(data);
        this.loadingSummary.set(false);
      },
      error: () => {
        this.summary.set(null);
        this.errorMessage.set('Errore nel caricamento del riepilogo mensile dello studente.');
        this.loadingSummary.set(false);
      }
    });
  }

  previousMonth(): void {
    let m = Number(this.selectedMonth) - 1;
    let y = Number(this.selectedYear);
    if (m < 1) {
      m = 12;
      y -= 1;
    }
    this.selectedMonth = m;
    this.selectedYear = y;
    this.loadSummary();
  }

  nextMonth(): void {
    let m = Number(this.selectedMonth) + 1;
    let y = Number(this.selectedYear);
    if (m > 12) {
      m = 1;
      y += 1;
    }
    this.selectedMonth = m;
    this.selectedYear = y;
    this.loadSummary();
  }

  exportPdf(): void {
    if (!this.selectedStudentId) return;

    this.exportingPdf.set(true);
    this.errorMessage.set(null);
    const trimmedNotes = this.familyNotes.trim();

    this.apiService.downloadAfterschoolStudentSummaryPdf({
      student_id: this.selectedStudentId,
      year: Number(this.selectedYear),
      month: Number(this.selectedMonth),
      include_amounts: this.includeAmountsInPdf,
      family_notes: trimmedNotes
    }).subscribe({
      next: (blob) => {
        const current = this.summary();
        const safeLast = (current?.student.last_name || 'studente').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const safeFirst = (current?.student.first_name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const namePart = safeFirst ? `${safeLast}-${safeFirst}` : safeLast;
        const filename = `riepilogo-doposcuola-${namePart}-${this.selectedYear}-${String(this.selectedMonth).padStart(2, '0')}.pdf`;

        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        URL.revokeObjectURL(url);
        this.exportingPdf.set(false);
      },
      error: () => {
        this.errorMessage.set('Impossibile generare il report PDF. Riprova.');
        this.exportingPdf.set(false);
      }
    });
  }

  getMonthName(month: number): string {
    return this.monthsList.find(m => m.value === Number(month))?.name || `Mese ${month}`;
  }

  getWeekdayLabel(isoDate: string): string {
    if (!isoDate) return '—';
    const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return '—';
    return WEEKDAY_NAMES_IT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] || '—';
  }
}
