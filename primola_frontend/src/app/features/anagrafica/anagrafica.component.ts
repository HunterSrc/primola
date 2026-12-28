import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { FormBuilder, FormGroup, FormArray, ReactiveFormsModule, FormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { Student } from '../../core/models';
import {
  getCurrentArciSocialYear,
  getArciExpiryDate,
  getSelectableArciYears
} from '../../core/utils/arci-card.util';
import {
  nonPlaceholderValidator,
  tutorPhoneValidator,
  getTutorValidationErrorMessage
} from '../../core/utils/tutor-validation.util';

@Component({
  selector: 'app-anagrafica',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, RouterModule],
  template: `
    <div class="p-3 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-4 sm:space-y-6 pb-6 md:pb-0">
      
      <!-- Titolo & Tab Navigation -->
      <div class="bg-white rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 class="text-xl sm:text-2xl font-bold text-slate-800">Anagrafica Studenti</h1>
          <p class="text-xs sm:text-sm text-slate-500">Gestisci iscrizioni, orari settimanali e contatti dei tutori</p>
        </div>

        <div class="flex items-center space-x-2 bg-slate-100 p-1.5 rounded-xl border border-slate-200 w-full sm:w-auto">
          <button
            (click)="activeTab.set('LIST')"
            [class.bg-white]="activeTab() === 'LIST'"
            [class.shadow-sm]="activeTab() === 'LIST'"
            [class.text-emerald-700]="activeTab() === 'LIST'"
            [class.font-bold]="activeTab() === 'LIST'"
            class="min-h-[44px] flex-1 sm:flex-initial px-3 sm:px-4 py-2 text-xs md:text-sm rounded-lg text-slate-600 transition-all flex items-center justify-center space-x-1.5 sm:space-x-2 cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <span>Lista ({{ students().length }})</span>
          </button>

          <button
            (click)="activeTab.set('NEW')"
            [class.bg-white]="activeTab() === 'NEW'"
            [class.shadow-sm]="activeTab() === 'NEW'"
            [class.text-emerald-700]="activeTab() === 'NEW'"
            [class.font-bold]="activeTab() === 'NEW'"
            class="min-h-[44px] flex-1 sm:flex-initial px-3 sm:px-4 py-2 text-xs md:text-sm rounded-lg text-slate-600 transition-all flex items-center justify-center space-x-1.5 sm:space-x-2 cursor-pointer"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
            <span>Nuovo Studente</span>
          </button>
        </div>
      </div>

      <!-- Feedback Banner Salva -->
      @if (successMessage()) {
        <div class="p-3.5 sm:p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center justify-between shadow-sm text-xs sm:text-sm">
          <div class="flex items-center space-x-2">
            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
            </svg>
            <span class="font-medium">{{ successMessage() }}</span>
          </div>
          <button (click)="successMessage.set(null)" class="text-emerald-700 hover:text-emerald-900 font-bold p-1">&times;</button>
        </div>
      }

      <!-- TAB 1: FORM NUOVO STUDENTE -->
      @if (activeTab() === 'NEW') {
        <form [formGroup]="studentForm" (ngSubmit)="onSubmit()" class="space-y-4 sm:space-y-6">
          
          <!-- Sezione 1: Dati Anagrafici Studente -->
          <div class="bg-white rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
            <h2 class="text-base sm:text-lg font-bold text-slate-800 flex items-center space-x-2">
              <span class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-bold shrink-0">1</span>
              <span>Dati Principali dello Studente</span>
            </h2>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Nome *</label>
                <input
                  type="text"
                  formControlName="first_name"
                  placeholder="Es. Marco"
                  class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Cognome *</label>
                <input
                  type="text"
                  formControlName="last_name"
                  placeholder="Es. Rossi"
                  class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Scuola di Provenienza</label>
                <input
                  type="text"
                  formControlName="school"
                  placeholder="Es. I.C. Manzoni"
                  class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Classe e Sezione</label>
                <input
                  type="text"
                  formControlName="class_section"
                  placeholder="Es. 1°E"
                  class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Data di Nascita</label>
                <input
                  type="date"
                  formControlName="birth_date"
                  class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Indirizzo di Residenza</label>
                <input
                  type="text"
                  formControlName="indirizzo_residenza"
                  placeholder="Es. Via Puccini, 26"
                  class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Luogo di Residenza</label>
                <input
                  type="text"
                  formControlName="luogo_residenza"
                  placeholder="Es. Imola"
                  class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <!-- Settimana Tipo Opzionale (Lun-Ven) -->
            <div class="pt-3 border-t border-slate-100">
              <label class="block text-xs font-semibold text-slate-600 uppercase mb-2">Settimana Tipo Doposcuola (Opzionale)</label>
              <div class="flex flex-wrap gap-2">
                <label class="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" formControlName="sub_lun" class="w-4 h-4 rounded text-emerald-600" />
                  <span>Lunedì</span>
                </label>
                <label class="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" formControlName="sub_mar" class="w-4 h-4 rounded text-emerald-600" />
                  <span>Martedì</span>
                </label>
                <label class="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" formControlName="sub_mer" class="w-4 h-4 rounded text-emerald-600" />
                  <span>Mercoledì</span>
                </label>
                <label class="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" formControlName="sub_gio" class="w-4 h-4 rounded text-emerald-600" />
                  <span>Giovedì</span>
                </label>
                <label class="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" formControlName="sub_ven" class="w-4 h-4 rounded text-emerald-600" />
                  <span>Venerdì</span>
                </label>
              </div>
            </div>
          </div>

          <!-- Sezione 2: Allergeni e Preferenze Alimentari -->
          <div class="bg-white rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
            <h2 class="text-base sm:text-lg font-bold text-slate-800 flex items-center space-x-2">
              <span class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-xs font-bold shrink-0">2</span>
              <span>Allergeni e Preferenze Alimentari</span>
            </h2>

            <div>
              <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Note Allergie, Intolleranze o Diete</label>
              <textarea
                formControlName="allergies_notes"
                rows="3"
                placeholder="Es. Celiachia, allergia alle arachidi, intolleranza al lattosio, dieta vegetariana..."
                class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              ></textarea>
            </div>
          </div>

          <!-- Sezione 3: Vaccinazioni, Tessera ARCI & Secondo Contatto Emergenza -->
          <div class="bg-white rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
            <h2 class="text-base sm:text-lg font-bold text-slate-800 flex items-center space-x-2">
              <span class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center text-xs font-bold shrink-0">3</span>
              <span>Vaccinazioni, Tessera ARCI e Emergenze</span>
            </h2>

            <div>
              <label class="block text-xs font-semibold text-slate-600 uppercase mb-1">Vaccinazioni e Altre Informazioni</label>
              <textarea
                formControlName="vaccinations_notes"
                rows="2"
                placeholder="Es. Stato vaccinale, autorizzazioni o altre note utili..."
                class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              ></textarea>
            </div>

            <!-- Tessera ARCI -->
            <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <label class="inline-flex items-center space-x-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input type="checkbox" formControlName="possiede_tessera" class="w-4 h-4 rounded text-emerald-600" />
                <span>Possiede Tessera ARCI</span>
              </label>

              @if (studentForm.get('possiede_tessera')?.value) {
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-slate-500 mb-1">Numero Tessera</label>
                    <input type="text" formControlName="numero_tessera_arci" placeholder="Es. 123456" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-slate-500 mb-1">Anno Sociale</label>
                    <select formControlName="anno_tessera_arci" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm">
                      @for (yr of selectableArciYears; track yr) {
                        <option [value]="yr">{{ yr }}</option>
                      }
                    </select>
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-slate-500 mb-1">Scadenza Fissa (30/09)</label>
                    <input type="text" [value]="formattedArciExpiry()" readonly class="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-sm text-slate-600 font-mono cursor-not-allowed" />
                  </div>
                </div>
              }
            </div>

            <!-- Secondo Contatto Emergenza -->
            <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <p class="text-xs font-bold text-slate-700 uppercase">Secondo Contatto di Emergenza (Opzionale)</p>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1">Nome e Cognome</label>
                  <input type="text" formControlName="emergency_contact_name" placeholder="Es. Zia Anna" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1">Telefono</label>
                  <input type="tel" formControlName="emergency_contact_phone" placeholder="+39 340..." class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1">Relazione</label>
                  <input type="text" formControlName="emergency_contact_relation" placeholder="Es. Nonna / Zio" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                </div>
              </div>
            </div>
          </div>

          <!-- Sezione 4: Tutori e Contatti di Emergenza -->
          <div class="bg-white rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 class="text-base sm:text-lg font-bold text-slate-800 flex items-center space-x-2">
                <span class="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-bold shrink-0">4</span>
                <span>Tutori e Contatti di Riferimento</span>
              </h2>
              <button
                type="button"
                (click)="addTutor()"
                class="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 border border-slate-200"
              >
                <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                </svg>
                <span>Aggiungi Altro Tutore</span>
              </button>
            </div>

            @if (tutorValidationError()) {
              <div class="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium">
                {{ tutorValidationError() }}
              </div>
            }

            <div formArrayName="tutors" class="space-y-4">
              @for (tutorGroup of tutors.controls; track $index; let idx = $index) {
                <div [formGroupName]="idx" class="p-4 bg-slate-50 rounded-xl border border-slate-200 relative">
                  <div class="flex items-center justify-between mb-3">
                    <span class="text-xs font-bold text-slate-600 uppercase">Tutore #{{ idx + 1 }}</span>
                    @if (tutors.length > 1) {
                      <button
                        type="button"
                        (click)="removeTutor(idx)"
                        class="text-rose-600 hover:text-rose-800 text-xs font-semibold flex items-center space-x-1"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                        <span>Rimuovi</span>
                      </button>
                    }
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
                    <div>
                      <label class="block text-xs font-medium text-slate-500 mb-1">Nome *</label>
                      <input type="text" formControlName="first_name" placeholder="Nome" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                    </div>

                    <div>
                      <label class="block text-xs font-medium text-slate-500 mb-1">Cognome *</label>
                      <input type="text" formControlName="last_name" placeholder="Cognome" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                    </div>

                    <div>
                      <label class="block text-xs font-medium text-slate-500 mb-1">Telefono *</label>
                      <input type="tel" formControlName="phone" placeholder="+39 340..." class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                    </div>

                    <div>
                      <label class="block text-xs font-medium text-slate-500 mb-1">Email</label>
                      <input type="email" formControlName="email" placeholder="email@esempio.it" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                    </div>

                    <div>
                      <label class="block text-xs font-medium text-slate-500 mb-1">Relazione</label>
                      <input type="text" formControlName="relationship" placeholder="Madre / Padre / Tutore" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm" />
                    </div>
                  </div>

                  <div class="mt-3 flex items-center space-x-2">
                    <input type="checkbox" formControlName="is_main" id="is_main_{{idx}}" class="w-4 h-4 rounded text-emerald-600 border-slate-300" />
                    <label [for]="'is_main_' + idx" class="text-xs font-semibold text-slate-700">Contatto principale per avvisi e presenze</label>
                  </div>
                </div>
              }
            </div>
          </div>

          <!-- Pulsante Salvataggio -->
          <div class="flex justify-end">
            <button
              type="submit"
              [disabled]="studentForm.invalid || isSubmitting()"
              class="w-full sm:w-auto px-8 py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold rounded-xl shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center space-x-2 min-h-[48px]"
            >
              <span>Salva Studente in Anagrafica</span>
            </button>
          </div>

        </form>
      }

      <!-- TAB 2: LISTA ISCRITTI -->
      @if (activeTab() === 'LIST') {
        <div class="space-y-3">
          <!-- Search box, ARCI filter & Incomplete filter -->
          <div class="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="text"
                placeholder="Cerca studente per nome o cognome..."
                [(ngModel)]="searchQuery"
                class="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm w-full sm:w-80 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <button
                type="button"
                (click)="toggleIncompleteFilter()"
                [class.bg-rose-50]="onlyIncomplete()"
                [class.border-rose-300]="onlyIncomplete()"
                [class.text-rose-700]="onlyIncomplete()"
                class="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center space-x-2 cursor-pointer transition-colors"
              >
                <span>Solo anagrafiche incomplete</span>
                <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">{{ incompleteCount() }}</span>
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 text-xs">
              <span class="text-[11px] font-semibold text-slate-500 mr-1">Filtro ARCI:</span>
              <button
                type="button"
                (click)="arciFilter.set('ALL')"
                [class]="arciFilter() === 'ALL' ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'"
                class="px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer"
              >
                Tutte
              </button>
              <button
                type="button"
                (click)="arciFilter.set('NONE')"
                [class]="arciFilter() === 'NONE' ? 'bg-slate-800 text-white border-slate-800' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'"
                class="px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer"
              >
                Senza Tessera ARCI
              </button>
              <button
                type="button"
                (click)="arciFilter.set('EXPIRING_OR_EXPIRED')"
                [class]="arciFilter() === 'EXPIRING_OR_EXPIRED' ? 'bg-amber-600 text-white border-amber-600' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'"
                class="px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer"
              >
                In scadenza/Scadute
              </button>
              <button
                type="button"
                (click)="arciFilter.set('VALID')"
                [class]="arciFilter() === 'VALID' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'"
                class="px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer"
              >
                Valida
              </button>
            </div>
          </div>

          <!-- VISTA MOBILE: Elenco a Card (md:hidden) -->
          <div class="block md:hidden space-y-3">
            @for (student of filteredStudents(); track student.id) {
              <div
                (click)="editStudent(student.id)"
                class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 hover:border-emerald-300 transition-all cursor-pointer active:bg-slate-50"
              >
                <div class="flex items-start justify-between">
                  <div>
                    <div class="flex items-center flex-wrap gap-1.5">
                      <h3 class="text-sm font-bold text-slate-900">{{ student.last_name }} {{ student.first_name }}</h3>
                      @if (student.is_anagrafica_incompleta) {
                        <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                          Anagrafica incompleta
                        </span>
                      }
                      @if (student.allergies_notes) {
                        <span [title]="student.allergies_notes" class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          Allergie / Diete
                        </span>
                      }
                      <span [class]="'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ' + arciBadge(student).classes">
                        {{ arciBadge(student).text }}
                      </span>
                      <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-indigo-50 text-indigo-700 border-indigo-200">
                        🛡️ {{ student.delegates_count ?? 0 }} delegati
                      </span>
                      <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                            [class]="consentsCount(student) === 3 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'">
                        📝 {{ consentsCount(student) }}/3 consensi
                      </span>
                    </div>
                    <p class="text-xs text-slate-500 mt-0.5">
                      {{ student.school || 'Scuola non indicata' }}@if (student.class_section) { • {{ student.class_section }}}
                    </p>
                  </div>

                  <span class="min-h-[44px] inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 text-xs font-semibold">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                    </svg>
                    <span>Modifica</span>
                  </span>
                </div>

                <!-- Contatto Tutore -->
                <div class="mt-3 flex items-center justify-between pt-2.5 border-t border-slate-100">
                  <div class="text-xs text-slate-600 font-medium">
                    {{ student.main_tutor_name || student.tutors?.[0]?.first_name || 'Nessun tutore' }}
                  </div>

                  <div class="text-right text-xs flex flex-col items-end">
                    @if (student.main_tutor_phone || student.tutors?.[0]?.phone) {
                      <a
                        [href]="'tel:' + (student.main_tutor_phone || student.tutors?.[0]?.phone)"
                        (click)="$event.stopPropagation()"
                        class="min-h-[44px] inline-flex items-center px-2 text-emerald-700 font-mono font-medium hover:underline"
                      >
                        📞 {{ student.main_tutor_phone || student.tutors?.[0]?.phone }}
                      </a>
                    } @else {
                      <span class="text-slate-400">Nessun tel.</span>
                    }
                    @if (student.main_tutor_email || student.tutors?.[0]?.email) {
                      <a
                        [href]="'mailto:' + (student.main_tutor_email || student.tutors?.[0]?.email)"
                        (click)="$event.stopPropagation()"
                        class="px-2 text-slate-500 hover:text-emerald-700 hover:underline truncate max-w-[200px]"
                      >
                        {{ student.main_tutor_email || student.tutors?.[0]?.email }}
                      </a>
                    }
                  </div>
                </div>
              </div>
            } @empty {
              <div class="p-8 bg-white rounded-2xl text-center text-slate-400 font-medium border border-slate-200">
                Nessuno studente trovato.
              </div>
            }
          </div>

          <!-- VISTA DESKTOP: Tabella Tradizionale (hidden md:block) -->
          <div class="hidden md:block bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 text-slate-600 text-xs font-semibold uppercase tracking-wider border-b border-slate-200">
                    <th class="py-3.5 px-6">Studente</th>
                    <th class="py-3.5 px-6">Scuola</th>
                    <th class="py-3.5 px-6">Tutore Principale</th>
                    <th class="py-3.5 px-6 text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 text-sm">
                  @for (student of filteredStudents(); track student.id) {
                    <tr
                      (click)="editStudent(student.id)"
                      class="hover:bg-emerald-50/40 transition-colors cursor-pointer group"
                      title="Clicca sulla riga per modificare lo studente"
                    >
                      <td class="py-4 px-6 font-semibold text-slate-800">
                        <div class="flex items-center flex-wrap gap-1.5">
                          <span class="group-hover:text-emerald-700 transition-colors">{{ student.last_name }} {{ student.first_name }}</span>
                          @if (student.is_anagrafica_incompleta) {
                            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                              Anagrafica incompleta
                            </span>
                          }
                          @if (student.allergies_notes) {
                            <span [title]="student.allergies_notes" class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                              Allergie / Diete
                            </span>
                          }
                          <span [class]="'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ' + arciBadge(student).classes">
                            {{ arciBadge(student).text }}
                          </span>
                          <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-indigo-50 text-indigo-700 border-indigo-200">
                            🛡️ {{ student.delegates_count ?? 0 }} delegati
                          </span>
                          <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                                [class]="consentsCount(student) === 3 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'">
                            📝 {{ consentsCount(student) }}/3 consensi
                          </span>
                        </div>
                      </td>
                      <td class="py-4 px-6 text-slate-500 text-xs">
                        {{ student.school || 'Non specificata' }}@if (student.class_section) { • {{ student.class_section }}}
                      </td>
                      <td class="py-4 px-6 text-xs text-slate-600">
                        <p class="font-medium text-slate-800">{{ student.main_tutor_name || student.tutors?.[0]?.first_name || 'Nessuno' }}</p>
                        <p class="text-slate-400">{{ student.main_tutor_phone || student.tutors?.[0]?.phone || '-' }}</p>
                        @if (student.main_tutor_email || student.tutors?.[0]?.email) {
                          <a
                            [href]="'mailto:' + (student.main_tutor_email || student.tutors?.[0]?.email)"
                            (click)="$event.stopPropagation()"
                            class="text-emerald-700 hover:underline block"
                          >
                            {{ student.main_tutor_email || student.tutors?.[0]?.email }}
                          </a>
                        }
                      </td>
                      <td class="py-4 px-6 text-right" (click)="$event.stopPropagation()">
                        <button
                          (click)="editStudent(student.id)"
                          class="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 text-xs font-semibold shadow-xs transition-all cursor-pointer"
                          title="Modifica scheda studente"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                          </svg>
                          <span>Modifica</span>
                        </button>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="4" class="py-12 text-center text-slate-400 font-medium">Nessuno studente trovato.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

    </div>
  `
})
export class AnagraficaComponent implements OnInit {
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private router = inject(Router);

  readonly activeTab = signal<'NEW' | 'LIST'>('LIST');
  readonly students = signal<Student[]>([]);
  readonly isSubmitting = signal<boolean>(false);
  readonly successMessage = signal<string | null>(null);
  readonly onlyIncomplete = signal<boolean>(false);
  readonly arciFilter = signal<'ALL' | 'NONE' | 'EXPIRING_OR_EXPIRED' | 'VALID'>('ALL');
  readonly tutorValidationError = signal<string | null>(null);
  readonly selectableArciYears = getSelectableArciYears();
  searchQuery = '';

  private readonly defaultArciYear = getCurrentArciSocialYear();

  studentForm: FormGroup = this.fb.group({
    first_name: ['', Validators.required],
    last_name: ['', Validators.required],
    school: [''],
    class_section: [''],
    allergies_notes: [''],
    vaccinations_notes: [''],
    birth_date: [''],
    indirizzo_residenza: [''],
    luogo_residenza: [''],
    sub_lun: [false],
    sub_mar: [false],
    sub_mer: [false],
    sub_gio: [false],
    sub_ven: [false],
    weekly_meals: [0],
    emergency_contact_name: [''],
    emergency_contact_phone: [''],
    emergency_contact_relation: [''],
    possiede_tessera: [false],
    numero_tessera_arci: [''],
    anno_tessera_arci: [this.defaultArciYear],
    data_scadenza_tessera: [getArciExpiryDate(this.defaultArciYear)],
    tutors: this.fb.array([])
  });

  constructor() {
    this.studentForm.get('anno_tessera_arci')?.valueChanges.subscribe(year => {
      const resolved = getArciExpiryDate(year || this.defaultArciYear);
      this.studentForm.get('data_scadenza_tessera')?.setValue(resolved, { emitEvent: false });
    });
  }

  get tutors(): FormArray {
    return this.studentForm.get('tutors') as FormArray;
  }

  ngOnInit(): void {
    this.addTutor(true); // Almeno un tutore di default
    this.loadStudents();
  }

  addTutor(isMain: boolean = false): void {
    const tutorGroup = this.fb.group({
      first_name: ['', [Validators.required, nonPlaceholderValidator()]],
      last_name: ['', [Validators.required, nonPlaceholderValidator()]],
      phone: ['', [Validators.required, tutorPhoneValidator()]],
      email: ['', Validators.email],
      relationship: ['Genitore'],
      is_main: [isMain]
    });
    this.tutors.push(tutorGroup);
  }

  removeTutor(index: number): void {
    this.tutors.removeAt(index);
  }

  loadStudents(): void {
    this.api.getStudents().subscribe(list => this.students.set(list));
  }

  editStudent(studentId: string | number): void {
    this.router.navigate(['/anagrafica', studentId, 'edit']);
  }

  incompleteCount(): number {
    return this.students().filter(s => Boolean(s.is_anagrafica_incompleta)).length;
  }

  toggleIncompleteFilter(): void {
    this.onlyIncomplete.update(v => !v);
  }

  formattedArciExpiry(): string {
    const iso = String(this.studentForm.get('data_scadenza_tessera')?.value || '');
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '30/09';
  }

  consentsCount(student: Student): number {
    const cs = student.consents_summary;
    if (!cs) return 0;
    return [cs.PHOTO_VIDEO, cs.EXITS_TRANSPORT, cs.PRIVACY].filter(Boolean).length;
  }

  arciBadge(student: Student): { text: string; classes: string } {
    if (student.card_status === 'VALIDA' || student.card_status === 'VALID') {
      return { text: 'ARCI Valida', classes: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    }
    if (student.card_status === 'IN_SCADENZA' || student.card_status === 'EXPIRING_SOON') {
      return { text: 'ARCI in scadenza', classes: 'bg-amber-100 text-amber-800 border-amber-200' };
    }
    if (student.card_status === 'SCADUTA' || student.card_status === 'EXPIRED') {
      return { text: 'ARCI Scaduta', classes: 'bg-rose-100 text-rose-800 border-rose-200' };
    }
    if (student.card_status === 'NESSUNA_TESSERA' || student.card_status === 'NONE') {
      return { text: 'Senza Tessera ARCI', classes: 'bg-slate-100 text-slate-600 border-slate-200' };
    }
    if (student.possiede_tessera) {
      return { text: 'ARCI Valida', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }
    return { text: 'Senza Tessera ARCI', classes: 'bg-slate-100 text-slate-600 border-slate-200' };
  }

  filteredStudents(): Student[] {
    let list = this.students();
    if (this.onlyIncomplete()) {
      list = list.filter(s => Boolean(s.is_anagrafica_incompleta));
    }
    const af = this.arciFilter();
    if (af === 'NONE') {
      list = list.filter(s => s.card_status === 'NESSUNA_TESSERA' || s.card_status === 'NONE' || (!s.card_status && !s.possiede_tessera));
    } else if (af === 'EXPIRING_OR_EXPIRED') {
      list = list.filter(s => s.card_status === 'IN_SCADENZA' || s.card_status === 'SCADUTA' || s.card_status === 'EXPIRING_SOON' || s.card_status === 'EXPIRED');
    } else if (af === 'VALID') {
      list = list.filter(s => s.card_status === 'VALIDA' || s.card_status === 'VALID' || (!s.card_status && Boolean(s.possiede_tessera)));
    }
    const q = this.searchQuery.toLowerCase().trim();
    if (!q) return list;
    return list.filter(s =>
      s.first_name.toLowerCase().includes(q) ||
      s.last_name.toLowerCase().includes(q) ||
      (s.school && s.school.toLowerCase().includes(q)) ||
      (s.class_section && s.class_section.toLowerCase().includes(q)) ||
      (s.indirizzo_residenza && s.indirizzo_residenza.toLowerCase().includes(q)) ||
      (s.luogo_residenza && s.luogo_residenza.toLowerCase().includes(q))
    );
  }

  onSubmit(): void {
    const tutorErr = getTutorValidationErrorMessage(
      this.tutors.controls.map(ctrl => ({
        first_name: ctrl.get('first_name')?.value,
        last_name: ctrl.get('last_name')?.value,
        phone: ctrl.get('phone')?.value,
        emailInvalid: Boolean(ctrl.get('email')?.invalid)
      }))
    );
    if (tutorErr) {
      this.tutorValidationError.set(tutorErr);
      return;
    }
    this.tutorValidationError.set(null);

    if (this.studentForm.invalid) return;
    this.isSubmitting.set(true);

    const anno = this.studentForm.get('anno_tessera_arci')?.value || this.defaultArciYear;
    const formValue = {
      ...this.studentForm.value,
      weekly_meals: 0,
      data_scadenza_tessera: getArciExpiryDate(anno)
    };

    this.api.createStudent(formValue).subscribe({
      next: created => {
        this.isSubmitting.set(false);
        this.successMessage.set(`Studente ${created.first_name} ${created.last_name} registrato con successo!`);
        this.studentForm.reset({
          sub_lun: false,
          sub_mar: false,
          sub_mer: false,
          sub_gio: false,
          sub_ven: false,
          weekly_meals: 0,
          possiede_tessera: false,
          anno_tessera_arci: this.defaultArciYear,
          data_scadenza_tessera: getArciExpiryDate(this.defaultArciYear)
        });
        this.tutors.clear();
        this.addTutor(true);
        this.loadStudents();
      },
      error: err => {
        this.isSubmitting.set(false);
        alert('Errore durante il salvataggio: ' + err.message);
      }
    });
  }
}
