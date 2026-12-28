import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormBuilder, FormGroup, FormArray, ReactiveFormsModule, FormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/services/api.service';
import { ConsentType, Student, StudentConsent, StudentDelegate } from '../../core/models';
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

interface ConsentDraft {
  is_signed: boolean;
  signed_date: string;
  notes: string;
}

const CONSENT_TYPES_ORDER: ConsentType[] = ['PHOTO_VIDEO', 'EXITS_TRANSPORT', 'PRIVACY'];

const CONSENT_LABELS: Record<ConsentType, { title: string; subtitle: string }> = {
  PHOTO_VIDEO: {
    title: 'Foto e Video',
    subtitle: 'Autorizzazione riprese fotografiche e video per attività educative'
  },
  EXITS_TRANSPORT: {
    title: 'Uscite e Trasporto',
    subtitle: 'Autorizzazione uscite sul territorio e trasporto'
  },
  PRIVACY: {
    title: 'Privacy e Trattamento Dati',
    subtitle: 'Informativa e consenso al trattamento dei dati personali'
  }
};

@Component({
  selector: 'app-student-edit',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, RouterModule],
  template: `
    <div class="p-3 sm:p-6 md:p-8 max-w-5xl mx-auto space-y-4 sm:space-y-6 pb-6 md:pb-0">
      
      <!-- Top Navigation & Breadcrumb -->
      <div class="flex items-center justify-between">
        <button
          (click)="goBack()"
          class="inline-flex items-center space-x-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-emerald-700 bg-white px-3.5 py-2 sm:px-4 sm:py-2 rounded-xl border border-slate-200 shadow-sm transition-all hover:bg-slate-50 cursor-pointer min-h-[40px]"
        >
          <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          <span>Torna alla Lista</span>
        </button>

        <div class="flex items-center gap-2">
          @if (isIncompleteRecord()) {
            <span class="text-xs font-semibold px-3 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
              Anagrafica incompleta
            </span>
          }
          <span class="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60">
            ID: {{ studentId() }}
          </span>
        </div>
      </div>

      <!-- CARD 1: Main Edit Card -->
      <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
        
        <!-- Header -->
        <div class="p-4 sm:p-6 border-b border-slate-200/80 bg-gradient-to-r from-slate-50 via-white to-emerald-50/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 class="text-xl sm:text-2xl font-bold text-slate-800">
              Modifica Studente
            </h1>
            <p class="text-xs sm:text-sm text-slate-500 mt-0.5">Aggiorna dati anagrafici, allergie, emergenze, tessera ARCI e contatti tutori</p>
          </div>

          @if (savedNotification()) {
            <div class="flex items-center space-x-2 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium animate-fade-in">
              <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-emerald-600 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
              </svg>
              <span>{{ savedNotification() }}</span>
            </div>
          }
        </div>

        @if (isLoading()) {
          <div class="p-12 text-center text-slate-500 flex flex-col items-center justify-center space-y-3">
            <svg class="animate-spin h-8 w-8 text-emerald-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            <p class="text-sm font-medium">Caricamento scheda studente...</p>
          </div>
        } @else {
          <form [formGroup]="editForm" (ngSubmit)="onSubmit()" class="p-4 sm:p-6 md:p-8 space-y-6 sm:space-y-8">
            
            <!-- Allergie in evidenza -->
            @if (editForm.get('allergies_notes')?.value) {
              <div class="p-3.5 sm:p-4 rounded-xl bg-amber-50 border-2 border-amber-300 text-amber-900 flex items-start space-x-3">
                <span class="text-lg leading-none">⚠️</span>
                <div>
                  <p class="text-xs font-bold uppercase tracking-wider text-amber-800">Allergie / Intolleranze / Diete Segnalate</p>
                  <p class="text-sm font-medium mt-0.5">{{ editForm.get('allergies_notes')?.value }}</p>
                </div>
              </div>
            }

            <!-- Sezione Dati Studente -->
            <div class="space-y-4">
              <h2 class="text-sm sm:text-base font-bold text-slate-700 flex items-center space-x-2 border-b pb-2">
                <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
                <span>Anagrafica Studente</span>
              </h2>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5">
                <div>
                  <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Nome *</label>
                  <input
                    type="text"
                    formControlName="first_name"
                    class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Cognome *</label>
                  <input
                    type="text"
                    formControlName="last_name"
                    class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Scuola Frequentata</label>
                  <input
                    type="text"
                    formControlName="school"
                    class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Classe e Sezione</label>
                  <input
                    type="text"
                    formControlName="class_section"
                    placeholder="Es. 1°E"
                    class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Data di Nascita</label>
                  <input
                    type="date"
                    formControlName="birth_date"
                    class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Luogo di Nascita</label>
                  <input
                    type="text"
                    formControlName="birth_place"
                    class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Indirizzo di Residenza</label>
                  <input
                    type="text"
                    formControlName="indirizzo_residenza"
                    placeholder="Es. Via Puccini, 26"
                    class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                  />
                </div>

                <div>
                  <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Luogo di Residenza</label>
                  <input
                    type="text"
                    formControlName="luogo_residenza"
                    placeholder="Es. Imola"
                    class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                  />
                  @if (editForm.get('residence')?.value && editForm.get('residence')?.value !== 'N/D' && !editForm.get('indirizzo_residenza')?.value && !editForm.get('luogo_residenza')?.value) {
                    <p class="mt-1 text-[11px] text-slate-500">Residenza precedente: {{ editForm.get('residence')?.value }}</p>
                  }
                </div>
              </div>

              <!-- Settimana Tipo Opzionale -->
              <div class="pt-3 border-t border-slate-100">
                <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2">Settimana Tipo Doposcuola (Opzionale, Lun–Ven)</label>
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

            <!-- Sezione Allergeni e Preferenze Alimentari -->
            <div class="space-y-4">
              <h2 class="text-sm sm:text-base font-bold text-slate-700 flex items-center space-x-2 border-b pb-2">
                <span class="w-2 h-2 rounded-full bg-amber-500"></span>
                <span>Allergeni e Preferenze Alimentari</span>
              </h2>

              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Note Allergie, Intolleranze o Diete</label>
                <textarea
                  formControlName="allergies_notes"
                  rows="3"
                  placeholder="Es. Celiachia, allergia alle arachidi, intolleranza al lattosio, dieta vegetariana..."
                  class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                ></textarea>
              </div>
            </div>

            <!-- Sezione Vaccinazioni e Note Varie -->
            <div class="space-y-4">
              <h2 class="text-sm sm:text-base font-bold text-slate-700 flex items-center space-x-2 border-b pb-2">
                <span class="w-2 h-2 rounded-full bg-sky-500"></span>
                <span>Vaccinazioni e Note Varie</span>
              </h2>

              <div>
                <label class="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Vaccinazioni e Altre Informazioni</label>
                <textarea
                  formControlName="vaccinations_notes"
                  rows="3"
                  placeholder="Es. Stato vaccinale, autorizzazioni o altre note utili..."
                  class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50/50 text-sm"
                ></textarea>
              </div>
            </div>

            <!-- Sezione Tessera ARCI (Scadenza automatica 30/09) -->
            <div class="space-y-4">
              <h2 class="text-sm sm:text-base font-bold text-slate-700 flex items-center space-x-2 border-b pb-2">
                <span class="w-2 h-2 rounded-full bg-indigo-500"></span>
                <span>Tessera ARCI</span>
              </h2>

              <div class="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
                <label class="inline-flex items-center space-x-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input type="checkbox" formControlName="possiede_tessera" class="w-4 h-4 rounded text-emerald-600" />
                  <span>Possiede Tessera ARCI</span>
                </label>

                @if (editForm.get('possiede_tessera')?.value) {
                  <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Numero Tessera</label>
                      <input type="text" formControlName="numero_tessera_arci" placeholder="Es. 123456" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white" />
                    </div>
                    <div>
                      <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Anno Sociale</label>
                      <select formControlName="anno_tessera_arci" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                        @for (yr of selectableArciYears; track yr) {
                          <option [value]="yr">{{ yr }}</option>
                        }
                      </select>
                    </div>
                    <div>
                      <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Scadenza Bloccata (30/09)</label>
                      <input
                        type="text"
                        [value]="formattedArciExpiry()"
                        readonly
                        class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-slate-100 text-slate-600 font-mono cursor-not-allowed"
                      />
                    </div>
                  </div>
                }
              </div>
            </div>

            <!-- Sezione Secondo Contatto Emergenza -->
            <div class="space-y-4">
              <h2 class="text-sm sm:text-base font-bold text-slate-700 flex items-center space-x-2 border-b pb-2">
                <span class="w-2 h-2 rounded-full bg-rose-500"></span>
                <span>Secondo Contatto di Emergenza</span>
              </h2>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Nome e Cognome</label>
                  <input type="text" formControlName="emergency_contact_name" placeholder="Es. Maria Bianchi" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-slate-50/50" />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Telefono</label>
                  <input type="tel" formControlName="emergency_contact_phone" placeholder="+39 333..." class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-slate-50/50" />
                </div>
                <div>
                  <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Relazione</label>
                  <input type="text" formControlName="emergency_contact_relation" placeholder="Es. Nonna / Zia" class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-slate-50/50" />
                </div>
              </div>
            </div>

            <!-- Sezione Tutori / Contatti -->
            <div class="space-y-4">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-2 gap-2">
                <h2 class="text-sm sm:text-base font-bold text-slate-700 flex items-center space-x-2">
                  <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>Contatti Tutori / Genitori ({{ tutors.length }})</span>
                </h2>
                <button
                  type="button"
                  (click)="addTutor()"
                  class="text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg flex items-center justify-center space-x-1 cursor-pointer w-full sm:w-auto"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" class="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                    <path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd" />
                  </svg>
                  <span>Aggiungi Tutore</span>
                </button>
              </div>

              @if (tutorValidationError()) {
                <div class="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium">
                  {{ tutorValidationError() }}
                </div>
              }

              <div formArrayName="tutors" class="space-y-4">
                @for (tutorGroup of tutors.controls; track $index) {
                  <div [formGroupName]="$index" class="p-3.5 sm:p-4 bg-slate-50/70 border border-slate-200 rounded-xl relative space-y-3">
                    <div class="flex items-center justify-between">
                      <div class="flex items-center space-x-2">
                        <span class="text-xs font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">#{{ $index + 1 }}</span>
                        <label class="inline-flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input type="checkbox" formControlName="is_main" (change)="setMainTutor($index)" class="w-4 h-4 text-emerald-600 rounded" />
                          <span>Principale Emergenze</span>
                        </label>
                      </div>

                      @if (tutors.length > 1) {
                        <button
                          type="button"
                          (click)="removeTutor($index)"
                          class="text-red-500 hover:text-red-700 text-xs font-medium cursor-pointer p-1"
                        >
                          Rimuovi
                        </button>
                      }
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Nome *</label>
                        <input
                          type="text"
                          formControlName="first_name"
                          class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Cognome *</label>
                        <input
                          type="text"
                          formControlName="last_name"
                          class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Telefono *</label>
                        <input
                          type="tel"
                          formControlName="phone"
                          class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Email</label>
                        <input
                          type="email"
                          formControlName="email"
                          placeholder="email@esempio.it"
                          class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>
                      <div>
                        <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Relazione</label>
                        <select
                          formControlName="relationship"
                          class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        >
                          <option value="Genitore">Genitore</option>
                          <option value="Madre">Madre</option>
                          <option value="Padre">Padre</option>
                          <option value="Nonno/a">Nonno/a</option>
                          <option value="Altro">Altro referente</option>
                        </select>
                      </div>
                    </div>
                  </div>
                }
              </div>
            </div>

            <!-- Action Buttons -->
            <div class="pt-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-center justify-end gap-2 sm:gap-3">
              <button
                type="button"
                (click)="goBack()"
                class="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 text-sm cursor-pointer min-h-[44px] flex items-center justify-center"
              >
                Annulla
              </button>

              <button
                type="submit"
                [disabled]="editForm.invalid || isSaving()"
                class="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm shadow-sm transition-all flex items-center justify-center space-x-2 cursor-pointer min-h-[44px]"
              >
                @if (isSaving()) {
                  <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  <span>Salvataggio in corso...</span>
                } @else {
                  <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Salva Modifiche</span>
                }
              </button>
            </div>

          </form>
        }
      </div>

      <!-- CARD 2: Persone Autorizzate al Ritiro (Deleghe con documento) -->
      @if (!isLoading()) {
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-6 space-y-4">
          <div class="flex items-center justify-between border-b pb-3">
            <div>
              <h2 class="text-base sm:text-lg font-bold text-slate-800">Persone Autorizzate al Ritiro</h2>
              <p class="text-xs text-slate-500">Salvataggio autonomo rispetto alla scheda anagrafica principale</p>
            </div>
            <span class="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">{{ delegates().length }} delegati</span>
          </div>

          @if (delegateMessage()) {
            <div class="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium">{{ delegateMessage() }}</div>
          }
          @if (delegateError()) {
            <div class="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium">{{ delegateError() }}</div>
          }

          <!-- Lista delegati -->
          @if (delegates().length > 0) {
            <div class="space-y-2">
              @for (del of delegates(); track del.id) {
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  @if (editingDelegateId() === del.id) {
                    <div [formGroup]="editDelegateForm" class="space-y-2.5">
                      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input type="text" formControlName="nome" placeholder="Nome *" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white" />
                        <input type="text" formControlName="cognome" placeholder="Cognome *" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white" />
                        <input type="text" formControlName="relazione" placeholder="Relazione" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white" />
                        <input type="tel" formControlName="telefono" placeholder="Telefono" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white" />
                        <select formControlName="documento_tipo" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white">
                          <option value="CI">Carta d'Identità</option>
                          <option value="PATENTE">Patente</option>
                          <option value="PASSAPORTO">Passaporto</option>
                        </select>
                        <input type="text" formControlName="documento_numero" placeholder="Numero Documento *" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs sm:text-sm bg-white" />
                      </div>
                      <div class="flex justify-end gap-2">
                        <button
                          type="button"
                          (click)="cancelEditDelegate()"
                          class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                        >
                          Annulla
                        </button>
                        <button
                          type="button"
                          (click)="saveEditDelegate(del.id)"
                          [disabled]="editDelegateForm.invalid || isSavingDelegate()"
                          class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold cursor-pointer"
                        >
                          Salva
                        </button>
                      </div>
                    </div>
                  } @else {
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div class="text-xs sm:text-sm">
                        <p class="font-bold text-slate-800">{{ del.nome }} {{ del.cognome }} @if (del.relazione) { <span class="font-normal text-slate-500">({{ del.relazione }})</span> }</p>
                        <p class="text-xs text-slate-500">
                          Doc: {{ del.documento_tipo || 'CI' }} {{ del.documento_numero }}
                          @if (del.telefono) { • Tel: {{ del.telefono }} }
                        </p>
                      </div>
                      <div class="flex items-center gap-2 self-end sm:self-center">
                        <button
                          type="button"
                          (click)="startEditDelegate(del)"
                          class="px-3 py-1.5 rounded-lg border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-semibold cursor-pointer"
                        >
                          Modifica
                        </button>
                        <button
                          type="button"
                          (click)="removeDelegate(del.id)"
                          class="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                        >
                          Rimuovi
                        </button>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
          } @else {
            <p class="text-xs text-slate-400 italic">Nessun delegato al ritiro registrato.</p>
          }

          <!-- Form nuovo delegato -->
          <div [formGroup]="delegateForm" class="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
            <p class="text-xs font-bold text-slate-700 uppercase">Aggiungi Persona Delegata</p>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input type="text" formControlName="nome" placeholder="Nome *" class="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white" />
              <input type="text" formControlName="cognome" placeholder="Cognome *" class="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white" />
              <input type="text" formControlName="relazione" placeholder="Relazione (es. Nonno)" class="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white" />
              <input type="tel" formControlName="telefono" placeholder="Telefono" class="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white" />
              <select formControlName="documento_tipo" class="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                <option value="CI">Carta d'Identità</option>
                <option value="PATENTE">Patente</option>
                <option value="PASSAPORTO">Passaporto</option>
              </select>
              <input type="text" formControlName="documento_numero" placeholder="Numero Documento *" class="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white" />
            </div>
            <div class="flex justify-end">
              <button
                type="button"
                (click)="addDelegate()"
                [disabled]="delegateForm.invalid || isSavingDelegate()"
                class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold cursor-pointer"
              >
                Aggiungi Delegato
              </button>
            </div>
          </div>
        </div>

        <!-- CARD 3: Consensi Firmati & PDF -->
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-6 space-y-4">
          <div class="border-b pb-3">
            <h2 class="text-base sm:text-lg font-bold text-slate-800">Consensi Firmati & Moduli PDF</h2>
            <p class="text-xs text-slate-500">Carica, visualizza o rimuovi i moduli firmati in formato PDF (salvataggio autonomo)</p>
          </div>

          @if (consentMessage()) {
            <div class="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium">{{ consentMessage() }}</div>
          }
          @if (consentError()) {
            <div class="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium">{{ consentError() }}</div>
          }

          <div class="space-y-4">
            @for (type of consentTypes; track type) {
              @let consent = getConsentByType(type);
              @let draft = consentDrafts[type];
              <div class="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 class="text-sm font-bold text-slate-800">{{ consentLabel(type).title }}</h3>
                    <p class="text-xs text-slate-500">{{ consentLabel(type).subtitle }}</p>
                  </div>
                  @if (consent?.is_signed) {
                    <span class="self-start sm:self-center text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Firmato
                    </span>
                  } @else {
                    <span class="self-start sm:self-center text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-600">
                      Non firmato
                    </span>
                  }
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <label class="inline-flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer py-2">
                    <input
                      type="checkbox"
                      [checked]="draft.is_signed"
                      (change)="updateConsentDraft(type, { is_signed: $any($event.target).checked })"
                      class="w-4 h-4 rounded text-emerald-600"
                    />
                    <span>Modulo Firmato</span>
                  </label>

                  <div>
                    <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Data Firma</label>
                    <input
                      type="date"
                      [value]="draft.signed_date"
                      (change)="updateConsentDraft(type, { signed_date: $any($event.target).value })"
                      class="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white"
                    />
                  </div>

                  <div>
                    <label class="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Allega PDF</label>
                    <input
                      type="file"
                      accept="application/pdf"
                      (change)="onConsentFileSelected(type, $any($event.target).files?.[0] || null)"
                      class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                    />
                  </div>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  <div class="flex items-center flex-wrap gap-2">
                    @if (consent?.file_path || consent?.file_original_name) {
                      <span class="text-xs text-slate-600 font-medium">📄 {{ consent?.file_original_name || 'Documento.pdf' }}</span>
                      <button
                        type="button"
                        (click)="downloadConsentPdf(type)"
                        class="px-3 py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-semibold cursor-pointer"
                      >
                        Apri PDF
                      </button>
                      <button
                        type="button"
                        (click)="deleteConsentPdf(type)"
                        class="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                      >
                        Rimuovi PDF
                      </button>
                    } @else {
                      <span class="text-xs text-slate-400 italic">Nessun PDF caricato</span>
                    }
                  </div>

                  <button
                    type="button"
                    (click)="saveConsent(type)"
                    class="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Salva Consenso
                  </button>
                </div>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `
})
export class StudentEditComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  private api = inject(ApiService);

  readonly studentId = signal<string>('');
  readonly isLoading = signal<boolean>(true);
  readonly isSaving = signal<boolean>(false);
  readonly savedNotification = signal<string | null>(null);
  readonly isIncompleteRecord = signal<boolean>(false);
  readonly tutorValidationError = signal<string | null>(null);

  readonly delegates = signal<StudentDelegate[]>([]);
  readonly editingDelegateId = signal<string | null>(null);
  readonly isSavingDelegate = signal<boolean>(false);
  readonly delegateMessage = signal<string | null>(null);
  readonly delegateError = signal<string | null>(null);

  readonly consents = signal<StudentConsent[]>([]);
  readonly consentMessage = signal<string | null>(null);
  readonly consentError = signal<string | null>(null);
  readonly consentTypes = CONSENT_TYPES_ORDER;
  readonly selectableArciYears = getSelectableArciYears();

  private readonly defaultArciYear = getCurrentArciSocialYear();

  consentDrafts: Record<ConsentType, ConsentDraft> = {
    PHOTO_VIDEO: { is_signed: false, signed_date: '', notes: '' },
    EXITS_TRANSPORT: { is_signed: false, signed_date: '', notes: '' },
    PRIVACY: { is_signed: false, signed_date: '', notes: '' }
  };

  private selectedConsentFiles: Record<ConsentType, File | null> = {
    PHOTO_VIDEO: null,
    EXITS_TRANSPORT: null,
    PRIVACY: null
  };

  editForm: FormGroup = this.fb.group({
    first_name: ['', Validators.required],
    last_name: ['', Validators.required],
    school: [''],
    class_section: [''],
    allergies_notes: [''],
    vaccinations_notes: [''],
    birth_date: [''],
    birth_place: [''],
    residence: [''],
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

  delegateForm: FormGroup = this.fb.group({
    nome: ['', Validators.required],
    cognome: ['', Validators.required],
    relazione: [''],
    telefono: [''],
    documento_tipo: ['CI'],
    documento_numero: ['', Validators.required]
  });

  editDelegateForm: FormGroup = this.fb.group({
    nome: ['', Validators.required],
    cognome: ['', Validators.required],
    relazione: [''],
    telefono: [''],
    documento_tipo: ['CI'],
    documento_numero: ['', Validators.required]
  });

  constructor() {
    this.editForm.get('anno_tessera_arci')?.valueChanges.subscribe(year => {
      const resolved = getArciExpiryDate(year || this.defaultArciYear);
      this.editForm.get('data_scadenza_tessera')?.setValue(resolved, { emitEvent: false });
    });
  }

  get tutors(): FormArray {
    return this.editForm.get('tutors') as FormArray;
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.studentId.set(id);
      this.loadStudent(id);
      this.loadDelegates(id);
      this.loadConsents(id);
    } else {
      this.router.navigate(['/anagrafica']);
    }
  }

  loadStudent(id: string): void {
    this.isLoading.set(true);
    this.api.getStudentById(id).subscribe({
      next: (student) => {
        this.isLoading.set(false);
        if (student) {
          this.populateForm(student);
        }
      },
      error: () => {
        this.isLoading.set(false);
      }
    });
  }

  loadDelegates(id: string): void {
    this.api.getStudentDelegates(id).subscribe({
      next: list => this.delegates.set(list || []),
      error: () => this.delegates.set([])
    });
  }

  loadConsents(id: string): void {
    this.api.getStudentConsents(id).subscribe({
      next: list => {
        this.consents.set(list || []);
        for (const item of list || []) {
          this.consentDrafts[item.consent_type] = {
            is_signed: Boolean(item.is_signed),
            signed_date: item.signed_date ? String(item.signed_date).slice(0, 10) : '',
            notes: item.notes || ''
          };
        }
      },
      error: () => this.consents.set([])
    });
  }

  populateForm(student: Student): void {
    const arciYear = student.anno_tessera_arci || this.defaultArciYear;
    this.isIncompleteRecord.set(Boolean(student.is_anagrafica_incompleta));

    this.editForm.patchValue({
      first_name: student.first_name,
      last_name: student.last_name,
      school: student.school || '',
      class_section: student.class_section || '',
      allergies_notes: student.allergies_notes || '',
      vaccinations_notes: student.vaccinations_notes || '',
      birth_date: student.birth_date || '',
      birth_place: student.birth_place || '',
      residence: student.residence || '',
      indirizzo_residenza: student.indirizzo_residenza || '',
      luogo_residenza: student.luogo_residenza || '',
      sub_lun: student.sub_lun ?? false,
      sub_mar: student.sub_mar ?? false,
      sub_mer: student.sub_mer ?? false,
      sub_gio: student.sub_gio ?? false,
      sub_ven: student.sub_ven ?? false,
      weekly_meals: 0,
      emergency_contact_name: student.emergency_contact_name || '',
      emergency_contact_phone: student.emergency_contact_phone || '',
      emergency_contact_relation: student.emergency_contact_relation || '',
      possiede_tessera: Boolean(student.possiede_tessera),
      numero_tessera_arci: student.numero_tessera_arci || '',
      anno_tessera_arci: arciYear,
      data_scadenza_tessera: getArciExpiryDate(arciYear)
    });

    this.tutors.clear();
    if (student.tutors && student.tutors.length > 0) {
      student.tutors.forEach(t => this.addTutorGroup(t.first_name, t.last_name, t.phone, t.email || '', t.is_main, t.relationship));
    } else {
      this.addTutorGroup('', '', '', '', true, 'Genitore');
    }
  }

  formattedArciExpiry(): string {
    const iso = String(this.editForm.get('data_scadenza_tessera')?.value || '');
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '30/09';
  }

  addTutorGroup(firstName = '', lastName = '', phone = '', email = '', isMain = false, rel = 'Genitore'): void {
    const group = this.fb.group({
      first_name: [firstName, [Validators.required, nonPlaceholderValidator()]],
      last_name: [lastName, [Validators.required, nonPlaceholderValidator()]],
      phone: [phone, [Validators.required, tutorPhoneValidator()]],
      email: [email, Validators.email],
      relationship: [rel],
      is_main: [isMain]
    });
    this.tutors.push(group);
  }

  addTutor(): void {
    this.addTutorGroup('', '', '', '', false, 'Genitore');
  }

  removeTutor(index: number): void {
    this.tutors.removeAt(index);
  }

  setMainTutor(selectedIndex: number): void {
    this.tutors.controls.forEach((ctrl, idx) => {
      ctrl.patchValue({ is_main: idx === selectedIndex });
    });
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

    if (this.editForm.invalid) return;

    this.isSaving.set(true);
    const anno = this.editForm.get('anno_tessera_arci')?.value || this.defaultArciYear;
    const formVal = {
      ...this.editForm.value,
      weekly_meals: 0,
      data_scadenza_tessera: getArciExpiryDate(anno)
    };

    this.api.updateStudent(this.studentId(), formVal).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.isIncompleteRecord.set(false);
        this.savedNotification.set('Modifiche salvate con successo!');
        setTimeout(() => this.savedNotification.set(null), 3000);
      },
      error: (err) => {
        this.isSaving.set(false);
        alert('Errore durante il salvataggio: ' + err.message);
      }
    });
  }

  // ================= AUTONOMOUS PICKUP DELEGATES =================
  addDelegate(): void {
    if (this.delegateForm.invalid) return;
    this.isSavingDelegate.set(true);
    this.delegateError.set(null);

    this.api.createStudentDelegate(this.studentId(), this.delegateForm.value).subscribe({
      next: created => {
        this.isSavingDelegate.set(false);
        this.delegates.update(list => [...list, created]);
        this.delegateForm.reset({ documento_tipo: 'CI' });
        this.delegateMessage.set('Delegato aggiunto.');
        setTimeout(() => this.delegateMessage.set(null), 3000);
      },
      error: err => {
        this.isSavingDelegate.set(false);
        this.delegateError.set('Errore salvataggio delegato: ' + err.message);
      }
    });
  }

  startEditDelegate(del: StudentDelegate): void {
    this.editingDelegateId.set(del.id);
    this.delegateError.set(null);
    this.editDelegateForm.patchValue({
      nome: del.nome || '',
      cognome: del.cognome || '',
      relazione: del.relazione || '',
      telefono: del.telefono || '',
      documento_tipo: del.documento_tipo || 'CI',
      documento_numero: del.documento_numero || ''
    });
  }

  cancelEditDelegate(): void {
    this.editingDelegateId.set(null);
  }

  saveEditDelegate(delegateId: string): void {
    if (this.editDelegateForm.invalid) return;
    this.isSavingDelegate.set(true);
    this.delegateError.set(null);

    this.api.updateStudentDelegate(this.studentId(), delegateId, this.editDelegateForm.value).subscribe({
      next: updated => {
        this.isSavingDelegate.set(false);
        this.delegates.update(list => list.map(d => d.id === delegateId ? updated : d));
        this.editingDelegateId.set(null);
        this.delegateMessage.set('Delegato aggiornato.');
        setTimeout(() => this.delegateMessage.set(null), 3000);
      },
      error: err => {
        this.isSavingDelegate.set(false);
        this.delegateError.set('Errore aggiornamento delegato: ' + err.message);
      }
    });
  }

  removeDelegate(delegateId: string): void {
    this.delegateError.set(null);
    this.api.deleteStudentDelegate(this.studentId(), delegateId).subscribe({
      next: () => {
        this.delegates.update(list => list.filter(d => d.id !== delegateId));
        this.delegateMessage.set('Delegato rimosso.');
        setTimeout(() => this.delegateMessage.set(null), 3000);
      },
      error: err => {
        this.delegateError.set('Errore rimozione delegato: ' + err.message);
      }
    });
  }

  // ================= AUTONOMOUS CONSENTS & PDF =================
  consentLabel(type: ConsentType): { title: string; subtitle: string } {
    return CONSENT_LABELS[type];
  }

  getConsentByType(type: ConsentType): StudentConsent | undefined {
    return this.consents().find(c => c.consent_type === type);
  }

  updateConsentDraft(type: ConsentType, patch: Partial<ConsentDraft>): void {
    this.consentDrafts[type] = { ...this.consentDrafts[type], ...patch };
  }

  onConsentFileSelected(type: ConsentType, file: File | null): void {
    this.selectedConsentFiles[type] = file;
  }

  saveConsent(type: ConsentType): void {
    this.consentError.set(null);
    const draft = this.consentDrafts[type];
    const formData = new FormData();
    formData.append('is_signed', String(draft.is_signed));
    if (draft.signed_date) {
      formData.append('signed_date', draft.signed_date);
    }
    if (draft.notes) {
      formData.append('notes', draft.notes);
    }
    const file = this.selectedConsentFiles[type];
    if (file) {
      formData.append('file', file);
    }

    this.api.upsertStudentConsent(this.studentId(), type, formData).subscribe({
      next: updated => {
        this.selectedConsentFiles[type] = null;
        this.consents.update(list => {
          const idx = list.findIndex(c => c.consent_type === type);
          if (idx >= 0) {
            const next = [...list];
            next[idx] = updated;
            return next;
          }
          return [...list, updated];
        });
        this.consentMessage.set(`Consenso "${CONSENT_LABELS[type].title}" salvato.`);
        setTimeout(() => this.consentMessage.set(null), 3000);
      },
      error: err => {
        this.consentError.set('Errore salvataggio consenso: ' + err.message);
      }
    });
  }

  downloadConsentPdf(type: ConsentType): void {
    this.consentError.set(null);
    this.api.downloadStudentConsentFile(this.studentId(), type).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      },
      error: err => {
        this.consentError.set('Errore apertura PDF: ' + err.message);
      }
    });
  }

  deleteConsentPdf(type: ConsentType): void {
    this.consentError.set(null);
    this.api.deleteStudentConsentFile(this.studentId(), type).subscribe({
      next: updated => {
        this.consents.update(list => list.map(c => c.consent_type === type ? updated : c));
        this.consentMessage.set(`PDF rimosso per "${CONSENT_LABELS[type].title}".`);
        setTimeout(() => this.consentMessage.set(null), 3000);
      },
      error: err => {
        this.consentError.set('Errore rimozione PDF: ' + err.message);
      }
    });
  }

  goBack(): void {
    this.router.navigate(['/anagrafica']);
  }
}
