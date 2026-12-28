import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AnagraficaComponent } from './anagrafica.component';
import { ApiService } from '../../core/services/api.service';
import { FormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { Student } from '../../core/models';

describe('AnagraficaComponent', () => {
  let component: AnagraficaComponent;
  let mockApi: any;
  let mockRouter: any;

  const mockStudents: Student[] = [
    {
      id: 1,
      first_name: 'Leonardo',
      last_name: 'Bianchi',
      school: 'Scuola Rodari',
      class_section: '2°A',
      allergies_notes: 'Celiachia',
      main_tutor_email: 'bianchi@esempio.it',
      is_anagrafica_incompleta: false,
      possiede_tessera: true,
      card_status: 'VALID'
    },
    {
      id: 2,
      first_name: 'Sofia',
      last_name: 'Rossi',
      school: 'IC Manzoni',
      class_section: '1°E',
      is_anagrafica_incompleta: true,
      possiede_tessera: false,
      card_status: 'NONE'
    }
  ];

  beforeEach(() => {
    mockApi = {
      getStudents: vi.fn().mockReturnValue(of(mockStudents)),
      createStudent: vi.fn().mockReturnValue(of({ id: 99, first_name: 'Nuovo', last_name: 'Studente' }))
    };

    mockRouter = {
      navigate: vi.fn()
    };

    TestBed.configureTestingModule({
      providers: [
        AnagraficaComponent,
        FormBuilder,
        { provide: ApiService, useValue: mockApi },
        { provide: Router, useValue: mockRouter }
      ]
    });

    component = TestBed.inject(AnagraficaComponent);
  });

  it('should initialize with default values and load students', () => {
    component.ngOnInit();
    expect(component.students().length).toBe(2);
    expect(component.tutors.length).toBe(1);
    expect(component.activeTab()).toBe('LIST');
    expect(component.studentForm.value.sub_lun).toBe(false);
    expect(component.studentForm.value.sub_mar).toBe(false);
    expect(component.studentForm.value.sub_mer).toBe(false);
    expect(component.studentForm.value.sub_gio).toBe(false);
    expect(component.studentForm.value.sub_ven).toBe(false);
  });

  it('should manage tutors FormArray: add and remove', () => {
    component.ngOnInit();
    expect(component.tutors.length).toBe(1);

    component.addTutor(false);
    expect(component.tutors.length).toBe(2);

    component.removeTutor(1);
    expect(component.tutors.length).toBe(1);
  });

  it('should filter students by search query across first_name, last_name, and school', () => {
    component.students.set(mockStudents);

    component.searchQuery = '';
    expect(component.filteredStudents().length).toBe(2);

    component.searchQuery = 'leo';
    expect(component.filteredStudents().length).toBe(1);
    expect(component.filteredStudents()[0].first_name).toBe('Leonardo');

    component.searchQuery = 'rossi';
    expect(component.filteredStudents().length).toBe(1);
    expect(component.filteredStudents()[0].first_name).toBe('Sofia');

    component.searchQuery = 'manzoni';
    expect(component.filteredStudents().length).toBe(1);

    component.searchQuery = '1°e';
    expect(component.filteredStudents().length).toBe(1);
    expect(component.filteredStudents()[0].first_name).toBe('Sofia');

    component.searchQuery = 'nonexistent';
    expect(component.filteredStudents().length).toBe(0);
  });

  it('should submit form when valid including extra fields and tutor email, and reset form', () => {
    component.ngOnInit();
    component.studentForm.patchValue({
      first_name: 'Nuovo',
      last_name: 'Studente',
      school: 'Scuola Test',
      class_section: '1°E',
      allergies_notes: 'Allergia alle arachidi',
      vaccinations_notes: 'Tutte in regola'
    });

    component.tutors.at(0).patchValue({
      first_name: 'Marco',
      last_name: 'Padre',
      phone: '+39 333 123456',
      email: 'marco.padre@esempio.it',
      relationship: 'Padre',
      is_main: true
    });

    expect(component.studentForm.valid).toBe(true);

    component.onSubmit();
    expect(mockApi.createStudent).toHaveBeenCalledWith(expect.objectContaining({
      first_name: 'Nuovo',
      last_name: 'Studente',
      class_section: '1°E',
      allergies_notes: 'Allergia alle arachidi',
      vaccinations_notes: 'Tutte in regola',
      weekly_meals: 0,
      tutors: [expect.objectContaining({ email: 'marco.padre@esempio.it' })]
    }));
    expect(component.isSubmitting()).toBe(false);
    expect(component.successMessage()).toContain('Nuovo Studente');
    expect(component.tutors.length).toBe(1);
  });

  it('should invalidate form when tutor email is malformed', () => {
    component.ngOnInit();
    component.studentForm.patchValue({
      first_name: 'Nuovo',
      last_name: 'Studente'
    });
    component.tutors.at(0).patchValue({
      first_name: 'Marco',
      last_name: 'Padre',
      phone: '+39 333',
      email: 'not-an-email'
    });

    expect(component.tutors.at(0).get('email')?.invalid).toBe(true);
    expect(component.studentForm.invalid).toBe(true);

    component.onSubmit();
    expect(mockApi.createStudent).not.toHaveBeenCalled();
  });

  it('should not submit if form is invalid', () => {
    component.ngOnInit();
    component.studentForm.patchValue({
      first_name: '', // Invalid required
      last_name: ''
    });

    component.onSubmit();
    expect(mockApi.createStudent).not.toHaveBeenCalled();
  });

  it('should handle submit error gracefully', () => {
    component.ngOnInit();
    component.studentForm.patchValue({
      first_name: 'Nuovo',
      last_name: 'Studente'
    });
    component.tutors.at(0).patchValue({
      first_name: 'Mario',
      last_name: 'Rossi',
      phone: '3331234567'
    });

    mockApi.createStudent.mockReturnValue(throwError(() => new Error('Creation failed')));
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    component.onSubmit();
    expect(component.isSubmitting()).toBe(false);
    expect(alertSpy).toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('should navigate to student edit page on editStudent', () => {
    component.editStudent('123');
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/anagrafica', '123', 'edit']);
  });

  it('should block creation when tutor has placeholder name (N/D or nn) with clear validation message', () => {
    component.ngOnInit();
    component.studentForm.patchValue({ first_name: 'Luca', last_name: 'Verdi' });

    component.tutors.at(0).patchValue({
      first_name: 'N/D',
      last_name: 'nn',
      phone: '3331234567'
    });

    expect(component.studentForm.invalid).toBe(true);
    component.onSubmit();
    expect(mockApi.createStudent).not.toHaveBeenCalled();
    expect(component.tutorValidationError()).toBeTruthy();
  });

  it('should block creation when tutor phone has fewer than 6 digits', () => {
    component.ngOnInit();
    component.studentForm.patchValue({ first_name: 'Luca', last_name: 'Verdi' });

    component.tutors.at(0).patchValue({
      first_name: 'Marco',
      last_name: 'Verdi',
      phone: '12345'
    });

    expect(component.studentForm.invalid).toBe(true);
    component.onSubmit();
    expect(mockApi.createStudent).not.toHaveBeenCalled();
    expect(component.tutorValidationError()).toContain('6 cifre');
  });

  it('should filter incomplete students when onlyIncomplete is toggled and expose incomplete count', () => {
    component.students.set(mockStudents);
    expect(component.incompleteCount()).toBe(1);
    expect(component.filteredStudents().length).toBe(2);

    component.toggleIncompleteFilter();
    expect(component.onlyIncomplete()).toBe(true);
    expect(component.filteredStudents().length).toBe(1);
    expect(component.filteredStudents()[0].first_name).toBe('Sofia');

    component.toggleIncompleteFilter();
    expect(component.onlyIncomplete()).toBe(false);
    expect(component.filteredStudents().length).toBe(2);
  });

  it('should render Anagrafica incompleta badge for incomplete students', () => {
    const fixture = TestBed.createComponent(AnagraficaComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Anagrafica incompleta');
  });

  it('should auto-compute locked ARCI expiry to 30/09 and submit emergency contact and typical week', () => {
    component.ngOnInit();
    component.studentForm.patchValue({
      first_name: 'Giulia',
      last_name: 'Neri',
      indirizzo_residenza: 'Via Puccini, 26',
      luogo_residenza: 'Imola',
      sub_lun: true,
      sub_mer: true,
      emergency_contact_name: 'Zia Anna',
      emergency_contact_phone: '3479988776',
      emergency_contact_relation: 'Zia',
      possiede_tessera: true,
      numero_tessera_arci: 'ARCI-2026-01',
      anno_tessera_arci: '2026/2027'
    });
    component.tutors.at(0).patchValue({
      first_name: 'Paolo',
      last_name: 'Neri',
      phone: '3401122334'
    });

    expect(component.studentForm.get('data_scadenza_tessera')?.value).toBe('2027-09-30');
    component.onSubmit();

    expect(mockApi.createStudent).toHaveBeenCalledWith(expect.objectContaining({
      indirizzo_residenza: 'Via Puccini, 26',
      luogo_residenza: 'Imola',
      sub_lun: true,
      sub_mer: true,
      emergency_contact_name: 'Zia Anna',
      emergency_contact_phone: '3479988776',
      emergency_contact_relation: 'Zia',
      possiede_tessera: true,
      anno_tessera_arci: '2026/2027',
      data_scadenza_tessera: '2027-09-30'
    }));
  });

  it('should match backend ARCI card_status values, filter by ARCI status, and render delegates/consents indicators', () => {
    mockApi.getStudents.mockReturnValue(of([
      {
        id: '1',
        first_name: 'Anna',
        last_name: 'Verdi',
        card_status: 'VALIDA',
        delegates_count: 2,
        consents_summary: { PHOTO_VIDEO: true, EXITS_TRANSPORT: true, PRIVACY: true }
      },
      {
        id: '2',
        first_name: 'Luca',
        last_name: 'Bianchi',
        card_status: 'IN_SCADENZA',
        delegates_count: 0,
        consents_summary: { PHOTO_VIDEO: false, EXITS_TRANSPORT: false, PRIVACY: true }
      },
      {
        id: '3',
        first_name: 'Sara',
        last_name: 'Neri',
        card_status: 'NESSUNA_TESSERA',
        delegates_count: 1,
        consents_summary: { PHOTO_VIDEO: false, EXITS_TRANSPORT: false, PRIVACY: false }
      }
    ]));

    const fixture = TestBed.createComponent(AnagraficaComponent);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    expect(comp.arciBadge({ card_status: 'VALIDA' } as any).text).toBe('ARCI Valida');
    expect(comp.arciBadge({ card_status: 'IN_SCADENZA' } as any).text).toBe('ARCI in scadenza');
    expect(comp.arciBadge({ card_status: 'SCADUTA' } as any).text).toBe('ARCI Scaduta');
    expect(comp.arciBadge({ card_status: 'NESSUNA_TESSERA' } as any).text).toBe('Senza Tessera ARCI');

    expect(fixture.nativeElement.textContent).toContain('2 delegati');
    expect(fixture.nativeElement.textContent).toContain('3/3 consensi');

    comp.arciFilter.set('VALID');
    expect(comp.filteredStudents().map(s => s.id)).toEqual(['1']);

    comp.arciFilter.set('EXPIRING_OR_EXPIRED');
    expect(comp.filteredStudents().map(s => s.id)).toEqual(['2']);

    comp.arciFilter.set('NONE');
    expect(comp.filteredStudents().map(s => s.id)).toEqual(['3']);
  });
});
