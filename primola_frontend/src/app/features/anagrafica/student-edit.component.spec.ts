import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { StudentEditComponent } from './student-edit.component';
import { ApiService } from '../../core/services/api.service';
import { Student } from '../../core/models';

describe('StudentEditComponent', () => {
  let component: StudentEditComponent;
  let mockApi: any;
  let mockRouter: any;
  let mockActivatedRoute: any;

  const mockStudent: Student = {
    id: 's-123',
    first_name: 'Alessandro',
    last_name: 'Manzoni',
    school: 'Liceo Parini',
    class_section: '3°B',
    allergies_notes: 'Intolleranza al lattosio',
    vaccinations_notes: 'Richiamo effettuato',
    birth_date: '2015-05-10',
    birth_place: 'Milano',
    residence: 'Via Manzoni 1',
    sub_lun: true,
    sub_mar: true,
    sub_mer: false,
    sub_gio: true,
    sub_ven: false,
    tutors: [
      {
        id: 't-1',
        first_name: 'Pietro',
        last_name: 'Manzoni',
        phone: '+39 340 000',
        email: 'pietro.manzoni@esempio.it',
        relationship: 'Padre',
        is_main: true
      }
    ]
  };

  beforeEach(() => {
    mockApi = {
      getStudentById: vi.fn().mockReturnValue(of(mockStudent)),
      updateStudent: vi.fn().mockReturnValue(of(mockStudent)),
      getStudentDelegates: vi.fn().mockReturnValue(of([])),
      createStudentDelegate: vi.fn().mockReturnValue(of({
        id: 'del-1',
        student_id: 's-123',
        nome: 'Nonno',
        cognome: 'Luigi',
        relazione: 'Nonno',
        telefono: '3409988776',
        documento_tipo: 'CI',
        documento_numero: 'CA12345BB'
      })),
      deleteStudentDelegate: vi.fn().mockReturnValue(of(true)),
      updateStudentDelegate: vi.fn().mockReturnValue(of({
        id: 'del-1',
        student_id: 's-123',
        nome: 'Nonno',
        cognome: 'Luigi',
        relazione: 'Nonno paterno',
        telefono: '3401112223',
        documento_tipo: 'PATENTE',
        documento_numero: 'PA998877'
      })),
      getStudentConsents: vi.fn().mockReturnValue(of([
        { student_id: 's-123', consent_type: 'PHOTO_VIDEO', is_signed: false, signed_date: null, file_path: null, file_original_name: null },
        { student_id: 's-123', consent_type: 'EXITS_TRANSPORT', is_signed: false, signed_date: null, file_path: null, file_original_name: null },
        { student_id: 's-123', consent_type: 'PRIVACY', is_signed: true, signed_date: '2026-09-15', file_path: 'privacy.pdf', file_original_name: 'privacy_firmata.pdf' }
      ])),
      upsertStudentConsent: vi.fn().mockReturnValue(of({
        student_id: 's-123',
        consent_type: 'PHOTO_VIDEO',
        is_signed: true,
        signed_date: '2026-10-01',
        file_path: 'foto.pdf',
        file_original_name: 'foto.pdf'
      })),
      downloadStudentConsentFile: vi.fn().mockReturnValue(of(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))),
      deleteStudentConsentFile: vi.fn().mockReturnValue(of({
        student_id: 's-123',
        consent_type: 'PRIVACY',
        is_signed: true,
        signed_date: '2026-09-15',
        file_path: null,
        file_original_name: null
      }))
    };

    mockRouter = {
      navigate: vi.fn()
    };

    mockActivatedRoute = {
      snapshot: {
        paramMap: {
          get: vi.fn().mockReturnValue('s-123')
        }
      }
    };

    TestBed.configureTestingModule({
      providers: [
        StudentEditComponent,
        FormBuilder,
        { provide: ApiService, useValue: mockApi },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: mockActivatedRoute }
      ]
    });

    component = TestBed.inject(StudentEditComponent);
  });

  it('should initialize and load student data when id is present in route', () => {
    component.ngOnInit();

    expect(component.studentId()).toBe('s-123');
    expect(mockApi.getStudentById).toHaveBeenCalledWith('s-123');
    expect(component.isLoading()).toBe(false);

    expect(component.editForm.value.first_name).toBe('Alessandro');
    expect(component.editForm.value.last_name).toBe('Manzoni');
    expect(component.editForm.value.school).toBe('Liceo Parini');
    expect(component.editForm.value.class_section).toBe('3°B');
    expect(component.editForm.value.allergies_notes).toBe('Intolleranza al lattosio');
    expect(component.editForm.value.vaccinations_notes).toBe('Richiamo effettuato');
    expect(component.editForm.value.sub_mer).toBe(false);
    expect(component.tutors.length).toBe(1);
    expect(component.tutors.at(0).value.first_name).toBe('Pietro');
    expect(component.tutors.at(0).value.email).toBe('pietro.manzoni@esempio.it');
    expect(component.tutors.at(0).value.is_main).toBe(true);

    // Tutor with undefined email
    component.populateForm({
      ...mockStudent,
      tutors: [{ first_name: 'P', last_name: 'M', phone: '1', email: undefined, is_main: false }]
    } as any);
    expect(component.tutors.at(0).value.email).toBe('');
  });

  it('should redirect to /anagrafica if route has no id', () => {
    mockActivatedRoute.snapshot.paramMap.get.mockReturnValue(null);
    component.ngOnInit();

    expect(mockRouter.navigate).toHaveBeenCalledWith(['/anagrafica']);
  });

  it('should handle student not found or null response gracefully', () => {
    mockApi.getStudentById.mockReturnValue(of(null));
    component.ngOnInit();

    expect(component.isLoading()).toBe(false);
    expect(component.editForm.value.first_name).toBe('');
  });

  it('should handle getStudentById API error', () => {
    mockApi.getStudentById.mockReturnValue(throwError(() => new Error('Network error')));
    component.ngOnInit();

    expect(component.isLoading()).toBe(false);
  });

  it('should add default empty tutor if student has empty tutors array', () => {
    const studentNoTutors = { ...mockStudent, tutors: [] };
    mockApi.getStudentById.mockReturnValue(of(studentNoTutors));
    component.ngOnInit();

    expect(component.tutors.length).toBe(1);
    expect(component.tutors.at(0).value.first_name).toBe('');
    expect(component.tutors.at(0).value.is_main).toBe(true);
  });

  it('should populate fallback default boolean values when flags are undefined', () => {
    const studentUndefinedFlags: any = {
      id: 's-undef',
      first_name: 'Test',
      last_name: 'Undef',
      sub_lun: undefined,
      sub_mar: undefined,
      sub_mer: undefined,
      sub_gio: undefined,
      sub_ven: undefined,
      tutors: null
    };
    mockApi.getStudentById.mockReturnValue(of(studentUndefinedFlags));
    component.ngOnInit();

    expect(component.editForm.value.sub_lun).toBe(false);
    expect(component.tutors.length).toBe(1);
  });

  it('should allow adding and removing tutors', () => {
    component.ngOnInit();
    expect(component.tutors.length).toBe(1);

    component.addTutor();
    expect(component.tutors.length).toBe(2);
    expect(component.tutors.at(1).value.is_main).toBe(false);

    component.removeTutor(1);
    expect(component.tutors.length).toBe(1);
  });

  it('should set selected tutor as main contact and clear others', () => {
    component.ngOnInit();
    component.addTutor(); // now 2 tutors

    expect(component.tutors.at(0).value.is_main).toBe(true);
    expect(component.tutors.at(1).value.is_main).toBe(false);

    component.setMainTutor(1);
    expect(component.tutors.at(0).value.is_main).toBe(false);
    expect(component.tutors.at(1).value.is_main).toBe(true);
  });

  it('should submit updated form and show notification', () => {
    vi.useFakeTimers();
    component.ngOnInit();

    component.onSubmit();
    expect(mockApi.updateStudent).toHaveBeenCalledWith('s-123', expect.any(Object));
    expect(component.isSaving()).toBe(false);
    expect(component.savedNotification()).toBe('Modifiche salvate con successo!');

    vi.advanceTimersByTime(3000);
    expect(component.savedNotification()).toBeNull();
    vi.useRealTimers();
  });

  it('should not submit if form is invalid', () => {
    component.ngOnInit();
    component.editForm.patchValue({ first_name: '' }); // invalid

    component.onSubmit();
    expect(mockApi.updateStudent).not.toHaveBeenCalled();
  });

  it('should handle updateStudent error gracefully', () => {
    component.ngOnInit();
    mockApi.updateStudent.mockReturnValue(throwError(() => new Error('Save error')));
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    component.onSubmit();
    expect(component.isSaving()).toBe(false);
    expect(alertSpy).toHaveBeenCalledWith('Errore durante il salvataggio: Save error');
    alertSpy.mockRestore();
  });

  it('should navigate back to /anagrafica when goBack is called', () => {
    component.goBack();
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/anagrafica']);
  });

  it('should keep weekly_meals at 0 and form valid regardless of selected attendance days', () => {
    component.ngOnInit();
    component.editForm.patchValue({
      sub_lun: false,
      sub_mar: false,
      sub_mer: false,
      sub_gio: false,
      sub_ven: false
    });
    expect(component.editForm.valid).toBe(true);
    expect(component.editForm.value.weekly_meals).toBe(0);

    component.onSubmit();
    expect(mockApi.updateStudent).toHaveBeenCalledWith('s-123', expect.objectContaining({
      weekly_meals: 0
    }));
  });

  it('should invalidate editForm when tutor email is invalid and submit updated extra fields when valid', () => {
    component.ngOnInit();
    component.tutors.at(0).patchValue({ email: 'invalid-email' });
    expect(component.tutors.at(0).get('email')?.invalid).toBe(true);
    expect(component.editForm.invalid).toBe(true);

    component.onSubmit();
    expect(mockApi.updateStudent).not.toHaveBeenCalled();

    component.tutors.at(0).patchValue({ email: 'nuova.email@esempio.it' });
    component.editForm.patchValue({
      class_section: '4°C',
      allergies_notes: 'Celiachia',
      vaccinations_notes: 'Aggiornate'
    });
    expect(component.editForm.valid).toBe(true);

    component.onSubmit();
    expect(mockApi.updateStudent).toHaveBeenCalledWith('s-123', expect.objectContaining({
      class_section: '4°C',
      allergies_notes: 'Celiachia',
      vaccinations_notes: 'Aggiornate',
      tutors: [expect.objectContaining({ email: 'nuova.email@esempio.it' })]
    }));
  });

  it('should reject placeholder tutor or phone under 6 digits on main form save', () => {
    component.ngOnInit();
    component.tutors.at(0).patchValue({
      first_name: 'N/D',
      last_name: 'Manzoni',
      phone: '123'
    });

    expect(component.editForm.invalid).toBe(true);
    component.onSubmit();
    expect(mockApi.updateStudent).not.toHaveBeenCalled();
    expect(component.tutorValidationError()).toBeTruthy();
  });

  it('should lock ARCI expiry date to 30/09 computed from anno_tessera_arci', () => {
    component.ngOnInit();
    component.editForm.patchValue({
      possiede_tessera: true,
      numero_tessera_arci: '123456',
      anno_tessera_arci: '2027/2028'
    });

    expect(component.editForm.get('data_scadenza_tessera')?.value).toBe('2028-09-30');
    expect(component.formattedArciExpiry()).toBe('30/09/2028');
  });

  it('should populate and save emergency contact and address fields', () => {
    mockApi.getStudentById.mockReturnValue(of({
      ...mockStudent,
      indirizzo_residenza: 'Via Manzoni, 10',
      luogo_residenza: 'Imola',
      emergency_contact_name: 'Maria Bianchi',
      emergency_contact_phone: '3339876543',
      emergency_contact_relation: 'Nonna'
    }));
    component.ngOnInit();

    expect(component.editForm.value.indirizzo_residenza).toBe('Via Manzoni, 10');
    expect(component.editForm.value.luogo_residenza).toBe('Imola');
    expect(component.editForm.value.emergency_contact_name).toBe('Maria Bianchi');
    expect(component.editForm.value.emergency_contact_phone).toBe('3339876543');
    expect(component.editForm.value.emergency_contact_relation).toBe('Nonna');

    component.onSubmit();
    expect(mockApi.updateStudent).toHaveBeenCalledWith('s-123', expect.objectContaining({
      indirizzo_residenza: 'Via Manzoni, 10',
      luogo_residenza: 'Imola',
      emergency_contact_name: 'Maria Bianchi',
      emergency_contact_phone: '3339876543',
      emergency_contact_relation: 'Nonna'
    }));
  });

  it('should add and remove pickup delegates independently of main student save', () => {
    component.ngOnInit();
    expect(mockApi.getStudentDelegates).toHaveBeenCalledWith('s-123');

    component.delegateForm.patchValue({
      nome: 'Nonno',
      cognome: 'Luigi',
      relazione: 'Nonno',
      telefono: '3409988776',
      documento_tipo: 'CI',
      documento_numero: 'CA12345BB'
    });

    component.addDelegate();
    expect(mockApi.createStudentDelegate).toHaveBeenCalledWith('s-123', expect.objectContaining({
      nome: 'Nonno',
      cognome: 'Luigi',
      documento_numero: 'CA12345BB'
    }));
    expect(mockApi.updateStudent).not.toHaveBeenCalled();
    expect(component.delegates().length).toBe(1);

    component.startEditDelegate(component.delegates()[0]);
    expect(component.editingDelegateId()).toBe('del-1');
    component.editDelegateForm.patchValue({
      relazione: 'Nonno paterno',
      telefono: '3401112223',
      documento_tipo: 'PATENTE',
      documento_numero: 'PA998877'
    });
    component.saveEditDelegate('del-1');
    expect(mockApi.updateStudentDelegate).toHaveBeenCalledWith('s-123', 'del-1', expect.objectContaining({
      relazione: 'Nonno paterno',
      documento_numero: 'PA998877'
    }));
    expect(component.editingDelegateId()).toBeNull();
    expect(component.delegates()[0].documento_numero).toBe('PA998877');

    component.removeDelegate('del-1');
    expect(mockApi.deleteStudentDelegate).toHaveBeenCalledWith('s-123', 'del-1');
    expect(component.delegates().length).toBe(0);
  });

  it('should save, download via Blob URL, and delete PDF consents independently of main student save', () => {
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/pdf-1');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    component.ngOnInit();
    expect(mockApi.getStudentConsents).toHaveBeenCalledWith('s-123');
    expect(component.consents().length).toBe(3);

    const pdfFile = new File(['%PDF-1.4'], 'foto.pdf', { type: 'application/pdf' });
    component.onConsentFileSelected('PHOTO_VIDEO', pdfFile);
    component.updateConsentDraft('PHOTO_VIDEO', { is_signed: true, signed_date: '2026-10-01' });
    component.saveConsent('PHOTO_VIDEO');

    expect(mockApi.upsertStudentConsent).toHaveBeenCalledWith('s-123', 'PHOTO_VIDEO', expect.any(FormData));
    expect(mockApi.updateStudent).not.toHaveBeenCalled();

    component.downloadConsentPdf('PRIVACY');
    expect(mockApi.downloadStudentConsentFile).toHaveBeenCalledWith('s-123', 'PRIVACY');
    expect(createObjectUrlSpy).toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledWith('blob:http://localhost/pdf-1', '_blank');

    component.deleteConsentPdf('PRIVACY');
    expect(mockApi.deleteStudentConsentFile).toHaveBeenCalledWith('s-123', 'PRIVACY');

    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
    openSpy.mockRestore();
  });
});
