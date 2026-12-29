import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { AttendanceRecord, Student } from '../../core/models';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';

@Component({
  selector: 'app-attendance-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, AppDatePipe],
  template: `
    <div class="p-3 sm:p-6 md:p-10 max-w-7xl mx-auto space-y-4 sm:space-y-6 pb-6 md:pb-0">
      
      <!-- Header Banner / Control Bar -->
      <div class="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 shadow-sm border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
        <div>
          <div class="flex items-center space-x-3">
            <div class="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shadow-inner shrink-0">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6 sm:w-7 sm:h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            </div>
            <div>
              <h1 class="text-xl sm:text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">Segna Presenze</h1>
              <p class="text-xs sm:text-sm font-semibold text-emerald-700 capitalize mt-0.5">{{ selectedDate() | appDate:'full' }}</p>
            </div>
          </div>
        </div>

        <!-- Controls: Data Picker, Add Student (Office only), Save Button -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full md:w-auto">
          <div class="relative w-full sm:w-auto">
            <input
              type="date"
              [ngModel]="selectedDate()"
              (ngModelChange)="onDateChange($event)"
              class="w-full sm:w-auto min-w-[200px] px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-colors shadow-sm cursor-pointer"
            />
          </div>

          <div class="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            @if (canManageStudents()) {
              <button
                (click)="showStudentModal.set(true)"
                class="w-full sm:w-auto px-3.5 py-2.5 sm:px-4 sm:py-2.5 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 text-xs sm:text-sm font-bold rounded-xl sm:rounded-2xl flex items-center justify-center space-x-1.5 sm:space-x-2 transition-all border border-slate-200/80 shadow-sm min-h-[44px]"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4" />
                </svg>
                <span>Aggiungi Studente</span>
              </button>
            }

            <button
              (click)="saveBulk()"
              [disabled]="isSaving() || !hasShift()"
              class="flex-1 sm:flex-initial px-4 sm:px-6 py-2 sm:py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold rounded-xl sm:rounded-2xl shadow-lg shadow-emerald-600/25 flex items-center justify-center space-x-1.5 sm:space-x-2 transition-all active:scale-95 min-h-[42px]"
            >
              @if (isSaving()) {
                <svg class="animate-spin -ml-1 mr-1.5 sm:mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Salvataggio...</span>
              } @else {
                <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7" />
                </svg>
                <span>Salva Presenze</span>
              }
            </button>
          </div>
        </div>
      </div>

      <!-- Banner Nessun Turno Assegnato (TEACHER off-shift) -->
      @if (!hasShift()) {
        <div class="p-6 sm:p-8 bg-amber-50 border border-amber-200 rounded-2xl sm:rounded-3xl text-center space-y-2 shadow-sm">
          <div class="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto text-xl font-bold">📅</div>
          <h2 class="text-base sm:text-lg font-extrabold text-amber-900">Nessun turno assegnato per questa data</h2>
          <p class="text-xs sm:text-sm text-amber-800/80">Non risultano turni di docenza assegnati per la giornata selezionata.</p>
        </div>
      } @else {
        <!-- Summary Counts Bar -->
        @if (records().length > 0) {
          <div class="flex flex-wrap items-center gap-2 sm:gap-3">
            <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
              <span>✓ Presenti:</span>
              <span class="font-black">{{ presentCount() }}</span>
            </span>
            <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-bold">
              <span>✕ Assenti:</span>
              <span class="font-black">{{ absentCount() }}</span>
            </span>
            <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold">
              <span>⏳ Da confermare:</span>
              <span class="font-black">{{ unconfirmedCount() }}</span>
            </span>
          </div>
        }

        <!-- Riepilogo Mensa & Allergie del Giorno -->
        @if (mealAllergiesStudents().length > 0) {
          <div class="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 shadow-xs space-y-1.5">
            <div class="font-extrabold text-xs sm:text-sm flex items-center gap-1.5">
              <span>⚠️ Riepilogo Mensa & Allergie del Giorno ({{ mealAllergiesStudents().length }})</span>
            </div>
            <div class="flex flex-wrap gap-2 text-xs">
              @for (st of mealAllergiesStudents(); track st.student_id) {
                <span class="px-2.5 py-1 rounded-xl bg-white border border-rose-200 font-semibold">
                  {{ st.last_name }} {{ st.first_name }}: <span class="text-rose-700 font-bold">{{ st.allergeni_note }}</span>
                </span>
              }
            </div>
          </div>
        }

        <!-- Quick Search Bar (Mobile e Desktop) -->
        @if (records().length > 0) {
          <div class="relative">
            <input
              type="text"
              [(ngModel)]="searchQuery"
              placeholder="Cerca studente nella lista del giorno..."
              class="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs"
            />
            @if (searchQuery) {
              <button (click)="searchQuery = ''" class="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 text-sm font-bold">&times;</button>
            }
          </div>
        }

        <!-- Toast Feedback Salva -->
        @if (saveSuccessMessage()) {
          <div class="p-3.5 sm:p-4 bg-emerald-500 text-white rounded-2xl flex items-center justify-between shadow-xl shadow-emerald-500/20">
            <div class="flex items-center space-x-3">
              <div class="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/20 flex items-center justify-center font-bold text-xs sm:text-sm">✓</div>
              <span class="font-bold text-xs sm:text-sm">{{ saveSuccessMessage() }}</span>
            </div>
            <button (click)="saveSuccessMessage.set(null)" class="text-white hover:text-emerald-100 font-bold text-lg p-1">&times;</button>
          </div>
        }

        <!-- VISTA MOBILE: Cards Touch-Friendly per Smartphone (md:hidden) -->
        <div class="block md:hidden space-y-3">
          @for (item of filteredRecords(); track item.student_id; let idx = $index) {
            @let status = getRecordStatus(item);
            @let origIdx = getOriginalIndex(item);
            <div
              class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/90 transition-all"
              [class.border-emerald-400]="status === 'PRESENT'"
              [class.bg-emerald-50/15]="status === 'PRESENT'"
              [class.border-rose-300]="status === 'ABSENT'"
            >
              <!-- Card Header: Nome, Scuola, Badge Pacchetto, Telefono -->
              <div class="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div class="flex items-center space-x-3">
                  <div class="w-10 h-10 rounded-2xl flex items-center justify-center font-extrabold text-xs shrink-0 shadow-2xs"
                       [class]="status === 'PRESENT' ? 'bg-emerald-100 text-emerald-800' : (status === 'ABSENT' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800')">
                    {{ item.first_name.charAt(0) }}{{ item.last_name.charAt(0) }}
                  </div>
                  <div>
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-sm font-bold text-slate-900">{{ item.last_name }} {{ item.first_name }}</span>
                      @if (item.package_alert_state === 'OVER_PACKAGE') {
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                          Extra {{ item.days_present_month ?? 0 }}/{{ item.covered_days_month ?? 0 }}
                        </span>
                      } @else if (item.package_alert_state === 'NO_PACKAGE' && !isTeacher()) {
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-700 border border-slate-300">
                          Nessun pacchetto
                        </span>
                      }
                      <span
                        class="px-2 py-0.5 rounded-full text-[10px] font-bold border"
                        [class]="(item.pickup_delegates?.length ?? 0) > 0 ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-slate-50 text-slate-400 border-slate-200'"
                      >
                        🛡️ {{ item.pickup_delegates?.length ?? 0 }} delegati
                      </span>
                    </div>
                    <p class="text-xs text-slate-500">{{ item.school || 'Scuola non indicata' }}</p>
                  </div>
                </div>

                <div class="flex items-center space-x-2">
                  @if (item.main_tutor_phone) {
                    <a
                      [href]="'tel:' + item.main_tutor_phone"
                      class="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 shrink-0 border border-emerald-200/60 active:scale-95"
                      title="Chiama tutore"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                      </svg>
                    </a>
                  }
                  @if (canManageStudents()) {
                    <button
                      type="button"
                      (click)="removeStudent(item.student_id)"
                      class="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 shrink-0 border border-rose-200/60 active:scale-95"
                      title="Rimuovi studente dalla giornata"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  }
                </div>
              </div>

              <!-- Allergy Highlight -->
              @if (item.allergeni_note) {
                <div class="mt-2.5 px-3 py-2 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center gap-2">
                  <span>⚠️</span>
                  <span>Allergie: {{ item.allergeni_note }}</span>
                </div>
              }

              <!-- 3-State Selector Mobile -->
              <div class="grid grid-cols-3 gap-1.5 pt-3">
                <button
                  type="button"
                  (click)="setStatus(origIdx, 'PLANNED')"
                  [class]="status === 'PLANNED' ? 'bg-amber-500 text-white shadow-sm ring-2 ring-amber-400/30' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
                  class="min-h-[44px] py-2 px-1.5 rounded-xl font-bold transition-all text-xs active:scale-95"
                >
                  Previsto
                </button>
                <button
                  type="button"
                  (click)="setStatus(origIdx, 'PRESENT')"
                  [class]="status === 'PRESENT' ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/30' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
                  class="min-h-[44px] py-2 px-1.5 rounded-xl font-bold transition-all text-xs active:scale-95"
                >
                  Presente
                </button>
                <button
                  type="button"
                  (click)="setStatus(origIdx, 'ABSENT')"
                  [class]="status === 'ABSENT' ? 'bg-rose-600 text-white shadow-sm ring-2 ring-rose-500/30' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
                  class="min-h-[44px] py-2 px-1.5 rounded-xl font-bold transition-all text-xs active:scale-95"
                >
                  Assente
                </button>
              </div>

              <!-- Pasto Toggle + Ritiro & Emergenze Button Mobile -->
              <div class="grid grid-cols-2 gap-2 pt-2">
                @if (canManageMeals()) {
                  <button
                    type="button"
                    (click)="toggleMeal(origIdx)"
                    [disabled]="status !== 'PRESENT'"
                    [class]="item.has_meal && status === 'PRESENT' ? 'bg-amber-500 text-white shadow-sm' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 disabled:opacity-45 disabled:cursor-not-allowed'"
                    class="min-h-[44px] py-2 px-2 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 text-xs active:scale-95"
                  >
                    <span>🍲</span>
                    <span>{{ item.has_meal && status === 'PRESENT' ? 'Pasto Sì' : 'Pasto No' }}</span>
                  </button>
                } @else {
                  <div
                    [class]="item.has_meal && status === 'PRESENT' ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-slate-100 text-slate-400 border border-slate-200'"
                    class="min-h-[44px] py-2 px-2 rounded-xl font-bold flex items-center justify-center gap-1.5 text-xs select-none"
                  >
                    <span>🍲</span>
                    <span>{{ item.has_meal && status === 'PRESENT' ? 'Pasto Sì' : 'Pasto No' }}</span>
                  </div>
                }

                <button
                  type="button"
                  (click)="toggleSafetyDrawer(item.student_id)"
                  class="min-h-[44px] py-2 px-2 rounded-xl font-bold text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 flex items-center justify-center gap-1 transition-colors"
                >
                  <span>🛡️</span>
                  <span>Ritiro & Emergenze</span>
                </button>
              </div>

              <!-- Expandable Ritiro & Emergenze Panel Mobile -->
              @if (isSafetyExpanded(item.student_id)) {
                <div class="mt-2.5 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs space-y-2 text-slate-700">
                  <div>
                    <span class="font-extrabold text-indigo-950 block">Tutore Principale</span>
                    <span>{{ item.main_tutor_name || 'Non indicato' }}</span>
                    @if (item.main_tutor_phone) {
                      <a [href]="'tel:' + item.main_tutor_phone" class="ml-2 text-emerald-700 font-mono font-bold">{{ item.main_tutor_phone }}</a>
                    }
                  </div>
                  @if (item.emergency_contact?.name || item.emergency_contact?.phone) {
                    <div>
                      <span class="font-extrabold text-indigo-950 block">Contatto Emergenza</span>
                      <span>{{ item.emergency_contact?.name || 'N/D' }}</span>
                      @if (item.emergency_contact?.relation) {
                        <span class="text-slate-500"> ({{ item.emergency_contact?.relation }})</span>
                      }
                      @if (item.emergency_contact?.phone) {
                        <a [href]="'tel:' + item.emergency_contact?.phone" class="ml-2 text-rose-700 font-mono font-bold">{{ item.emergency_contact?.phone }}</a>
                      }
                    </div>
                  }
                  <div>
                    <span class="font-extrabold text-indigo-950 block">Delegati al Ritiro</span>
                    @if ((item.pickup_delegates || []).length > 0) {
                      <ul class="space-y-1 mt-1">
                        @for (del of item.pickup_delegates; track del.id) {
                          <li class="bg-white/80 px-2.5 py-1.5 rounded-lg border border-indigo-100">
                            <span class="font-bold text-slate-900">{{ del.cognome }} {{ del.nome }}</span>
                            @if (del.relazione) {
                              <span class="text-slate-500"> ({{ del.relazione }})</span>
                            }
                            <span class="block text-[11px] text-slate-600">Doc: {{ del.documento_tipo || 'Doc' }} {{ del.documento_numero }}</span>
                          </li>
                        }
                      </ul>
                    } @else {
                      <span class="text-slate-500">Nessun delegato registrato</span>
                    }
                  </div>
                </div>
              }

              <!-- Note Input Mobile -->
              <div class="mt-2.5">
                <input
                  type="text"
                  [(ngModel)]="item.notes"
                  placeholder="Note opzionali..."
                  class="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-500 placeholder:text-slate-400"
                />
              </div>
            </div>
          } @empty {
            <div class="p-8 bg-white rounded-2xl text-center text-slate-400 font-medium border border-slate-200 space-y-2">
              <p>Nessuno studente inserito per questa data.</p>
              @if (canManageStudents()) {
                <p class="text-xs text-emerald-700 font-semibold">Usa il pulsante "+ Aggiungi Studente" per inserire gli studenti presenti oggi.</p>
              } @else {
                <p class="text-xs text-slate-500">Gli studenti verranno caricati dalla segreteria (Office).</p>
              }
            </div>
          }
        </div>

        <!-- VISTA DESKTOP / TABLET: Tabella Tradizionale (hidden md:block) -->
        <div class="hidden md:block bg-white rounded-3xl shadow-sm border border-slate-200/80 overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-50 border-b border-slate-200/80 text-slate-600 text-xs font-bold uppercase tracking-wider">
                  <th class="py-4 px-6">Studente</th>
                  <th class="py-4 px-6">Scuola / Tutore</th>
                  <th class="py-4 px-6 text-center">Stato Presenza</th>
                  <th class="py-4 px-6 text-center">Pasto</th>
                  <th class="py-4 px-6">Note</th>
                  <th class="py-4 px-4 text-center">Sicurezza</th>
                  @if (canManageStudents()) {
                    <th class="py-4 px-4 text-center w-12">Azioni</th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 text-sm">
                @for (item of filteredRecords(); track item.student_id; let idx = $index) {
                  @let status = getRecordStatus(item);
                  @let origIdx = getOriginalIndex(item);
                  <tr class="hover:bg-slate-50/70 transition-colors" [class.bg-emerald-50/20]="status === 'PRESENT'">
                    
                    <!-- Nome, Avatar, Allergie, Badge Pacchetto -->
                    <td class="py-4 px-6 font-bold text-slate-800">
                      <div class="flex items-start space-x-3.5">
                        <div class="w-9 h-9 rounded-2xl flex items-center justify-center font-extrabold text-xs shrink-0 shadow-sm"
                             [class]="status === 'PRESENT' ? 'bg-emerald-100 text-emerald-800' : (status === 'ABSENT' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800')">
                          {{ item.first_name.charAt(0) }}{{ item.last_name.charAt(0) }}
                        </div>
                        <div class="space-y-1">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-base text-slate-900">{{ item.last_name }} {{ item.first_name }}</span>
                            @if (item.package_alert_state === 'OVER_PACKAGE') {
                              <span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                                Extra {{ item.days_present_month ?? 0 }}/{{ item.covered_days_month ?? 0 }}
                              </span>
                            } @else if (item.package_alert_state === 'NO_PACKAGE' && !isTeacher()) {
                              <span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-slate-100 text-slate-700 border border-slate-300">
                                Nessun pacchetto
                              </span>
                            }
                            <span
                              class="px-2 py-0.5 rounded-full text-[11px] font-bold border"
                              [class]="(item.pickup_delegates?.length ?? 0) > 0 ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-slate-50 text-slate-400 border-slate-200'"
                            >
                              🛡️ {{ item.pickup_delegates?.length ?? 0 }} delegati
                            </span>
                          </div>
                          @if (item.allergeni_note) {
                            <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold">
                              <span>⚠️ Allergie: {{ item.allergeni_note }}</span>
                            </div>
                          }
                        </div>
                      </div>
                    </td>

                    <!-- Info Scuola & Telefono -->
                    <td class="py-4 px-6 text-slate-600 text-xs">
                      <div class="font-medium text-slate-800">{{ item.school || 'Non indicata' }}</div>
                      @if (item.main_tutor_phone) {
                        <a [href]="'tel:' + item.main_tutor_phone" class="text-slate-400 font-mono mt-0.5 block hover:text-emerald-600">{{ item.main_tutor_phone }}</a>
                      }
                    </td>

                    <!-- 3-State Selector Desktop -->
                    <td class="py-4 px-6 text-center">
                      <div class="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
                        <button
                          type="button"
                          (click)="setStatus(origIdx, 'PLANNED')"
                          [class]="status === 'PLANNED' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'"
                          class="px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all"
                        >
                          Previsto
                        </button>
                        <button
                          type="button"
                          (click)="setStatus(origIdx, 'PRESENT')"
                          [class]="status === 'PRESENT' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'"
                          class="px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all"
                        >
                          Presente
                        </button>
                        <button
                          type="button"
                          (click)="setStatus(origIdx, 'ABSENT')"
                          [class]="status === 'ABSENT' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200'"
                          class="px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all"
                        >
                          Assente
                        </button>
                      </div>
                    </td>

                    <!-- Pasto Toggle Desktop (Abilitato per Office/Admin/Teacher quando PRESENT) -->
                    <td class="py-4 px-6 text-center">
                      @if (canManageMeals()) {
                        <button
                          type="button"
                          (click)="toggleMeal(origIdx)"
                          [disabled]="status !== 'PRESENT'"
                          [class]="item.has_meal && status === 'PRESENT' ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 disabled:opacity-45 disabled:cursor-not-allowed'"
                          class="px-3 py-1.5 rounded-xl font-bold transition-all inline-flex items-center justify-center gap-1 text-xs active:scale-95"
                          title="Modifica pasto"
                        >
                          <span>🍲</span>
                          <span>{{ item.has_meal && status === 'PRESENT' ? 'Pasto Sì' : 'Pasto No' }}</span>
                        </button>
                      } @else {
                        <div
                          [class]="item.has_meal && status === 'PRESENT' ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-slate-100 text-slate-400 border border-slate-200'"
                          class="inline-flex items-center px-2.5 py-1 rounded-xl text-xs font-bold select-none"
                        >
                          🍲 {{ item.has_meal && status === 'PRESENT' ? 'Pasto Sì' : 'Pasto No' }}
                        </div>
                      }
                    </td>

                    <!-- Note Input -->
                    <td class="py-4 px-6">
                      <input
                        type="text"
                        [(ngModel)]="item.notes"
                        placeholder="Note opzionali..."
                        class="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all placeholder:text-slate-400"
                      />
                    </td>

                    <!-- Ritiro & Emergenze Toggle -->
                    <td class="py-4 px-4 text-center">
                      <button
                        type="button"
                        (click)="toggleSafetyDrawer(item.student_id)"
                        class="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 transition-colors whitespace-nowrap"
                      >
                        🛡️ Ritiro & Emergenze
                      </button>
                    </td>

                    <!-- Azioni (solo per Office/Admin) -->
                    @if (canManageStudents()) {
                      <td class="py-4 px-4 text-center">
                        <button
                          type="button"
                          (click)="removeStudent(item.student_id)"
                          class="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-all"
                          title="Rimuovi studente dalla giornata"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </td>
                    }
                  </tr>

                  @if (isSafetyExpanded(item.student_id)) {
                    <tr class="bg-indigo-50/50">
                      <td [attr.colspan]="canManageStudents() ? 7 : 6" class="px-6 py-4">
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-700">
                          <div>
                            <span class="font-extrabold text-indigo-950 block mb-1">Tutore Principale</span>
                            <span>{{ item.main_tutor_name || 'Non indicato' }}</span>
                            @if (item.main_tutor_phone) {
                              <a [href]="'tel:' + item.main_tutor_phone" class="block text-emerald-700 font-mono font-bold mt-0.5">{{ item.main_tutor_phone }}</a>
                            }
                          </div>
                          <div>
                            <span class="font-extrabold text-indigo-950 block mb-1">Contatto Emergenza</span>
                            @if (item.emergency_contact?.name || item.emergency_contact?.phone) {
                              <span>{{ item.emergency_contact?.name || 'N/D' }}</span>
                              @if (item.emergency_contact?.relation) {
                                <span class="text-slate-500"> ({{ item.emergency_contact?.relation }})</span>
                              }
                              @if (item.emergency_contact?.phone) {
                                <a [href]="'tel:' + item.emergency_contact?.phone" class="block text-rose-700 font-mono font-bold mt-0.5">{{ item.emergency_contact?.phone }}</a>
                              }
                            } @else {
                              <span class="text-slate-400">Non indicato</span>
                            }
                          </div>
                          <div>
                            <span class="font-extrabold text-indigo-950 block mb-1">Delegati al Ritiro</span>
                            @if ((item.pickup_delegates || []).length > 0) {
                              <ul class="space-y-1">
                                @for (del of item.pickup_delegates; track del.id) {
                                  <li class="bg-white px-2.5 py-1.5 rounded-lg border border-indigo-100">
                                    <span class="font-bold text-slate-900">{{ del.cognome }} {{ del.nome }}</span>
                                    @if (del.relazione) {
                                      <span class="text-slate-500"> ({{ del.relazione }})</span>
                                    }
                                    <span class="block text-[11px] text-slate-600">Doc: {{ del.documento_tipo || 'Doc' }} {{ del.documento_numero }}</span>
                                  </li>
                                }
                              </ul>
                            } @else {
                              <span class="text-slate-400">Nessun delegato registrato</span>
                            }
                          </div>
                        </div>
                      </td>
                    </tr>
                  }
                } @empty {
                  <tr>
                    <td [attr.colspan]="canManageStudents() ? 7 : 6" class="py-16 text-center text-slate-400 font-medium">
                      Nessuno studente inserito per questa data.
                      @if (canManageStudents()) {
                        <span class="block mt-1 text-xs text-emerald-700">Clicca su "+ Aggiungi Studente" per registrare presenze per questa giornata.</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      <!-- Modale Aggiungi Studente (Visibile solo per utenti Office/Admin) -->
      @if (showStudentModal() && canManageStudents()) {
        <div class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div class="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-8 shadow-2xl border border-slate-100 space-y-4 sm:space-y-5 animate-fade-in">
            <div class="flex items-center justify-between pb-3 sm:pb-4 border-b border-slate-100">
              <h3 class="text-lg sm:text-xl font-extrabold text-slate-900">Aggiungi Studente alla Giornata</h3>
              <button (click)="showStudentModal.set(false)" class="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold flex items-center justify-center">&times;</button>
            </div>

            <p class="text-xs text-slate-500">
              Seleziona uno studente dall'anagrafica per aggiungerlo all'elenco di oggi:
            </p>

            <div class="relative">
              <input
                type="text"
                [(ngModel)]="modalSearchQuery"
                placeholder="Cerca studente..."
                class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div class="max-h-60 sm:max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl sm:rounded-2xl">
              @for (student of filteredAvailableStudents(); track student.id) {
                <div class="p-3 sm:p-3.5 hover:bg-emerald-50/50 flex items-center justify-between transition-colors">
                  <div>
                    <p class="text-xs sm:text-sm font-bold text-slate-900">{{ student.last_name }} {{ student.first_name }}</p>
                    <p class="text-[11px] text-slate-400">{{ student.school || 'Nessuna scuola specificata' }}</p>
                  </div>
                  <button
                    (click)="addStudentToAttendance(student)"
                    class="min-h-[44px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all"
                  >
                    + Aggiungi
                  </button>
                </div>
              } @empty {
                <div class="p-8 text-center text-xs text-slate-400">Nessuno studente disponibile trovato.</div>
              }
            </div>

            <div class="pt-2 flex justify-end">
              <button
                (click)="showStudentModal.set(false)"
                class="min-h-[44px] w-full sm:w-auto px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold rounded-xl transition-colors"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      }

    </div>
  `
})
export class AttendanceDashboardComponent implements OnInit {
  private api = inject(ApiService);
  readonly authService = inject(AuthService);

  readonly selectedDate = signal<string>(new Date().toISOString().split('T')[0]);
  readonly hasShift = signal<boolean>(true);
  readonly records = signal<AttendanceRecord[]>([]);
  readonly allStudents = signal<Student[]>([]);
  readonly isSaving = signal<boolean>(false);
  readonly saveSuccessMessage = signal<string | null>(null);
  readonly showStudentModal = signal<boolean>(false);
  readonly expandedSafetyIds = signal<Set<string | number>>(new Set());
  searchQuery = '';
  modalSearchQuery = '';

  // Permessi RBAC
  readonly canManageStudents = computed(() => this.authService.canManageAttendanceStudents());
  readonly canManageMeals = computed(() => this.authService.canManageAttendanceMeals());
  readonly isTeacher = computed(() => this.authService.isTeacher());

  readonly presentCount = computed(() => this.records().filter(r => this.getRecordStatus(r) === 'PRESENT').length);
  readonly absentCount = computed(() => this.records().filter(r => this.getRecordStatus(r) === 'ABSENT').length);
  readonly unconfirmedCount = computed(() => this.records().filter(r => this.getRecordStatus(r) === 'PLANNED').length);
  readonly mealAllergiesStudents = computed(() =>
    this.records().filter(r =>
      this.getRecordStatus(r) === 'PRESENT' &&
      Boolean(r.has_meal) &&
      Boolean(r.allergeni_note && r.allergeni_note.trim())
    )
  );
  private initialBaseDaysMap = new Map<string | number, number>();

  readonly formattedDate = computed(() => {
    const d = new Date(this.selectedDate());
    return d.toLocaleDateString('it-IT', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  });

  readonly availableStudents = computed(() => {
    const existingIds = new Set(this.records().map(r => r.student_id));
    return this.allStudents().filter(s => !existingIds.has(s.id));
  });

  filteredAvailableStudents(): Student[] {
    const q = this.modalSearchQuery.toLowerCase().trim();
    if (!q) return this.availableStudents();
    return this.availableStudents().filter(s =>
      s.first_name.toLowerCase().includes(q) ||
      s.last_name.toLowerCase().includes(q) ||
      (s.school && s.school.toLowerCase().includes(q))
    );
  }

  filteredRecords(): AttendanceRecord[] {
    const q = this.searchQuery.toLowerCase().trim();
    if (!q) return this.records();
    return this.records().filter(r =>
      r.first_name.toLowerCase().includes(q) ||
      r.last_name.toLowerCase().includes(q) ||
      (r.school && r.school.toLowerCase().includes(q))
    );
  }

  getOriginalIndex(item: AttendanceRecord): number {
    return this.records().findIndex(r => r.student_id === item.student_id);
  }

  ngOnInit(): void {
    this.loadData();
    if (this.canManageStudents()) {
      this.api.getStudents().subscribe(students => this.allStudents.set(students));
    }
  }

  loadData(): void {
    this.api.getExpectedAttendances(this.selectedDate()).subscribe(data => {
      this.hasShift.set(data.has_shift);
      this.initialBaseDaysMap.clear();
      for (const r of data.records) {
        if (r.days_present_month !== undefined) {
          const isInitiallyPresent = this.getRecordStatus(r) === 'PRESENT';
          this.initialBaseDaysMap.set(r.student_id, Math.max(0, Number(r.days_present_month) - (isInitiallyPresent ? 1 : 0)));
        }
      }
      this.records.set(data.records);
    });
  }

  onDateChange(newDate: string): void {
    this.selectedDate.set(newDate);
    this.loadData();
  }

  getRecordStatus(item: AttendanceRecord): 'PLANNED' | 'PRESENT' | 'ABSENT' {
    if (item.status === 'PLANNED' || item.status === 'PRESENT' || item.status === 'ABSENT') {
      return item.status;
    }
    return item.is_present ? 'PRESENT' : 'PLANNED';
  }

  setStatus(index: number, status: 'PLANNED' | 'PRESENT' | 'ABSENT'): void {
    if (index < 0) return;
    const current = [...this.records()];
    const record = { ...current[index] };
    const prevStatus = this.getRecordStatus(record);
    record.status = status;
    record.is_present = status === 'PRESENT';
    if (status !== 'PRESENT') {
      record.has_meal = false;
    }

    if (record.days_present_month !== undefined) {
      let base = this.initialBaseDaysMap.get(record.student_id);
      if (base === undefined) {
        base = Math.max(0, Number(record.days_present_month) - (prevStatus === 'PRESENT' ? 1 : 0));
        this.initialBaseDaysMap.set(record.student_id, base);
      }
      const effectiveDays = base + (status === 'PRESENT' ? 1 : 0);
      record.days_present_month = effectiveDays;
      if (record.covered_days_month !== undefined && record.package_alert_state !== 'NO_PACKAGE') {
        record.package_alert_state = effectiveDays > record.covered_days_month ? 'OVER_PACKAGE' : 'OK';
      }
    }

    current[index] = record;
    this.records.set(current);
  }

  togglePresence(index: number): void {
    if (index < 0) return;
    const currentStatus = this.getRecordStatus(this.records()[index]);
    this.setStatus(index, currentStatus === 'PRESENT' ? 'ABSENT' : 'PRESENT');
  }

  toggleMeal(index: number): void {
    if (!this.canManageMeals() || index < 0) return;
    const current = [...this.records()];
    const record = { ...current[index] };
    if (this.getRecordStatus(record) !== 'PRESENT') return;
    record.has_meal = !record.has_meal;
    current[index] = record;
    this.records.set(current);
  }

  toggleSafetyDrawer(studentId: string | number): void {
    const next = new Set(this.expandedSafetyIds());
    if (next.has(studentId)) {
      next.delete(studentId);
    } else {
      next.add(studentId);
    }
    this.expandedSafetyIds.set(next);
  }

  isSafetyExpanded(studentId: string | number): boolean {
    return this.expandedSafetyIds().has(studentId);
  }

  addStudentToAttendance(student: Student): void {
    if (!this.canManageStudents()) return;
    const newRecord: AttendanceRecord = {
      student_id: student.id,
      first_name: student.first_name,
      last_name: student.last_name,
      school: student.school || '',
      main_tutor_phone: student.main_tutor_phone,
      status: 'PRESENT',
      is_present: true,
      has_meal: false
    };
    this.records.update(prev => [...prev, newRecord]);
    this.showStudentModal.set(false);
    this.modalSearchQuery = '';
  }

  removeStudent(studentId: number | string): void {
    if (!this.canManageStudents()) return;
    this.api.deleteAttendance(this.selectedDate(), studentId).subscribe({
      next: () => {
        this.records.update(prev => prev.filter(r => r.student_id !== studentId));
      },
      error: (err) => {
        console.error('Errore durante la rimozione dello studente:', err);
        alert('Errore durante la rimozione dello studente: ' + (err?.error?.error || err.message || 'Errore di rete'));
      }
    });
  }

  saveBulk(): void {
    this.isSaving.set(true);
    this.saveSuccessMessage.set(null);
    this.api.saveAttendancesBulk(this.selectedDate(), this.records()).subscribe({
      next: res => {
        this.isSaving.set(false);
        this.saveSuccessMessage.set(`Presenze salvate con successo per ${res.count} studenti!`);
        this.loadData();
        setTimeout(() => this.saveSuccessMessage.set(null), 5000);
      },
      error: err => {
        this.isSaving.set(false);
        alert('Errore durante il salvataggio: ' + (err.message || 'Errore di rete'));
      }
    });
  }
}
