import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

const PLACEHOLDER_VALUES = new Set([
  '',
  'n/d',
  'nd',
  'nn',
  'nessun tutore',
  'sconosciuto',
  'sconosciuta',
  '-',
  '--'
]);

export function isPlaceholderTutorValue(val: unknown): boolean {
  if (typeof val !== 'string') return true;
  const normalized = val.trim().toLowerCase();
  if (PLACEHOLDER_VALUES.has(normalized)) return true;
  if (normalized === 'madre' || normalized.startsWith('madre ')) return true;
  return false;
}

export function nonPlaceholderValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (isPlaceholderTutorValue(control.value)) {
      return { placeholderTutor: true };
    }
    return null;
  };
}

export function tutorPhoneValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (isPlaceholderTutorValue(control.value)) {
      return { placeholderTutor: true };
    }
    const digitsCount = String(control.value || '').replace(/\D/g, '').length;
    if (digitsCount < 6) {
      return { minPhoneDigits: { required: 6, actual: digitsCount } };
    }
    return null;
  };
}

export function getTutorValidationErrorMessage(tutors: { first_name?: string; last_name?: string; phone?: string; emailInvalid?: boolean }[]): string | null {
  for (let i = 0; i < tutors.length; i++) {
    const t = tutors[i];
    const label = `Tutore #${i + 1}`;
    if (isPlaceholderTutorValue(t.first_name)) {
      return `${label}: inserire un nome reale (non vuoto o segnaposto come N/D, nn, sconosciuto).`;
    }
    if (isPlaceholderTutorValue(t.last_name)) {
      return `${label}: inserire un cognome reale (non vuoto o segnaposto come N/D, nn, sconosciuto).`;
    }
    if (isPlaceholderTutorValue(t.phone)) {
      return `${label}: inserire un numero di telefono reale.`;
    }
    const digitsCount = String(t.phone || '').replace(/\D/g, '').length;
    if (digitsCount < 6) {
      return `${label}: il telefono deve contenere almeno 6 cifre.`;
    }
    if (t.emailInvalid) {
      return `${label}: l'indirizzo email non è valido.`;
    }
  }
  return null;
}
