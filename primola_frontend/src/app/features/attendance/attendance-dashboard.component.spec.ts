import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AttendanceDashboardComponent } from './attendance-dashboard.component';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { of, throwError } from 'rxjs';
import { AttendanceRecord, Student } from '../../core/models';

describe('AttendanceDashboardComponent', () => {
  let component: AttendanceDashboardComponent;
  let mockApi: any;
  let mockAuth: any;

  const mockStudents: Student[] = [
    { id: 1, first_name: 'Leo', last_name: 'B', school: 'Liceo', weekly_meals: 3 },
    { id: 2, first_name: 'Sara', last_name: 'R', weekly_meals: 0 }
  ];

  const mockRecords: AttendanceRecord[] = [
    { student_id: 1, first_name: 'Leo', last_name: 'B', school: 'Liceo', is_present: true, has_meal: true },
    { student_id: 2, first_name: 'Sara', last_name: 'R', is_present: false, has_meal: false }
  ];

  beforeEach(() => {
    mockApi = {
      getStudents: vi.fn().mockReturnValue(of(mockStudents)),
      getExpectedAttendances: vi.fn().mockReturnValue(of({ has_shift: true, records: mockRecords })),
      saveAttendancesBulk: vi.fn().mockReturnValue(of({ count: 2 })),
      deleteAttendance: vi.fn().mockReturnValue(of({ success: true }))
    };

    const canStudentsSig = signal(true);
    const canMealsSig = signal(true);
    const isTeacherSig = signal(false);

    mockAuth = {
      canManageAttendanceStudents: canStudentsSig,
      canManageAttendanceMeals: canMealsSig,
      isTeacher: isTeacherSig,
      canStudentsSig,
      canMealsSig,
      isTeacherSig
    };

    TestBed.configureTestingModule({
      providers: [
        AttendanceDashboardComponent,
        { provide: ApiService, useValue: mockApi },
        { provide: AuthService, useValue: mockAuth }
      ]
    });

    component = TestBed.inject(AttendanceDashboardComponent);
  });

  it('should initialize and load data when user has student management rights', () => {
    component.ngOnInit();
    expect(mockApi.getStudents).toHaveBeenCalled();
    expect(mockApi.getExpectedAttendances).toHaveBeenCalled();
    expect(component.records().length).toBe(2);
    expect(component.formattedDate()).toBeDefined();
  });

  it('should not call getStudents on init if user cannot manage students', () => {
    mockAuth.canStudentsSig.set(false);
    component.ngOnInit();
    expect(mockApi.getExpectedAttendances).toHaveBeenCalled();
    expect(mockApi.getStudents).not.toHaveBeenCalled();
  });

  it('should handle date change', () => {
    component.onDateChange('2026-11-05');
    expect(component.selectedDate()).toBe('2026-11-05');
    expect(mockApi.getExpectedAttendances).toHaveBeenCalledWith('2026-11-05');
  });

  it('should toggle presence and reset meal when switching away from PRESENT', () => {
    component.records.set([
      { student_id: 1, first_name: 'A', last_name: 'B', status: 'PRESENT', is_present: true, has_meal: true }
    ]);

    // Negative index should do nothing
    component.togglePresence(-1);
    expect(component.records()[0].is_present).toBe(true);

    // Disattiva presenza -> status diventa ABSENT e pasto viene azzerato (false)
    component.togglePresence(0);
    expect(component.records()[0].is_present).toBe(false);
    expect(component.records()[0].status).toBe('ABSENT');
    expect(component.records()[0].has_meal).toBe(false);

    // Riattiva presenza
    component.togglePresence(0);
    expect(component.records()[0].is_present).toBe(true);
    expect(component.records()[0].status).toBe('PRESENT');
  });

  it('should toggle meal only when student is PRESENT and user has permission', () => {
    component.records.set([
      { student_id: 1, first_name: 'A', last_name: 'B', status: 'PRESENT', is_present: true, has_meal: false },
      { student_id: 2, first_name: 'C', last_name: 'D', status: 'ABSENT', is_present: false, has_meal: false }
    ]);

    // Negative index
    component.toggleMeal(-1);
    expect(component.records()[0].has_meal).toBe(false);

    component.toggleMeal(0);
    expect(component.records()[0].has_meal).toBe(true);

    component.toggleMeal(0); // Toggle back
    expect(component.records()[0].has_meal).toBe(false);

    // Modifica mensa bloccata se studente non è PRESENT
    component.toggleMeal(1);
    expect(component.records()[1].has_meal).toBe(false);

    // Se l'utente non ha permessi mensa
    mockAuth.canMealsSig.set(false);
    component.toggleMeal(0);
    expect(component.records()[0].has_meal).toBe(false); // non muta
  });

  it('should filter records properly by first name, last name, and school', () => {
    component.records.set([
      { student_id: 1, first_name: 'Marco', last_name: 'Rossi', school: 'Manzoni', is_present: true, has_meal: false },
      { student_id: 2, first_name: 'Anna', last_name: 'Verdi', is_present: false, has_meal: false }
    ]);

    // Empty query returns all records
    component.searchQuery = '   ';
    expect(component.filteredRecords().length).toBe(2);

    // Search by first name
    component.searchQuery = 'marco';
    expect(component.filteredRecords().length).toBe(1);
    expect(component.filteredRecords()[0].student_id).toBe(1);

    // Search by last name
    component.searchQuery = 'verdi';
    expect(component.filteredRecords().length).toBe(1);
    expect(component.filteredRecords()[0].student_id).toBe(2);

    // Search by school
    component.searchQuery = 'manzoni';
    expect(component.filteredRecords().length).toBe(1);
    expect(component.filteredRecords()[0].student_id).toBe(1);

    // Search with no match
    component.searchQuery = 'inexistent';
    expect(component.filteredRecords().length).toBe(0);
  });

  it('should compute available students and filter them by modalSearchQuery', () => {
    component.allStudents.set([
      { id: 1, first_name: 'Marco', last_name: 'Rossi', school: 'Manzoni' },
      { id: 2, first_name: 'Giulia', last_name: 'Bianchi', school: 'Carducci' },
      { id: 3, first_name: 'Luca', last_name: 'Ferrari' }
    ]);
    component.records.set([
      { student_id: 1, first_name: 'Marco', last_name: 'Rossi', is_present: true, has_meal: true }
    ]);

    // Available students exclude student with id 1
    const available = component.availableStudents();
    expect(available.length).toBe(2);
    expect(available.map(s => s.id)).toEqual([2, 3]);

    // Filter available students - empty query
    component.modalSearchQuery = '  ';
    expect(component.filteredAvailableStudents().length).toBe(2);

    // Filter available students by first name
    component.modalSearchQuery = 'giulia';
    expect(component.filteredAvailableStudents().length).toBe(1);
    expect(component.filteredAvailableStudents()[0].id).toBe(2);

    // Filter available students by last name
    component.modalSearchQuery = 'ferrari';
    expect(component.filteredAvailableStudents().length).toBe(1);
    expect(component.filteredAvailableStudents()[0].id).toBe(3);

    // Filter available students by school
    component.modalSearchQuery = 'carducci';
    expect(component.filteredAvailableStudents().length).toBe(1);
    expect(component.filteredAvailableStudents()[0].id).toBe(2);

    // Filter available students with no match
    component.modalSearchQuery = 'unknown';
    expect(component.filteredAvailableStudents().length).toBe(0);
  });

  it('should find original index of record with getOriginalIndex', () => {
    const rec1: AttendanceRecord = { student_id: 10, first_name: 'A', last_name: 'B', is_present: true, has_meal: false };
    const rec2: AttendanceRecord = { student_id: 20, first_name: 'C', last_name: 'D', is_present: false, has_meal: false };
    component.records.set([rec1, rec2]);

    expect(component.getOriginalIndex(rec1)).toBe(0);
    expect(component.getOriginalIndex(rec2)).toBe(1);
    expect(component.getOriginalIndex({ student_id: 99, first_name: 'X', last_name: 'Y', is_present: false, has_meal: false })).toBe(-1);
  });

  it('should add student to attendance as present without meal pre-activation', () => {
    component.records.set([]);
    component.showStudentModal.set(true);

    const newStudent: Student = {
      id: 99,
      first_name: 'Nuovo',
      last_name: 'Ragazzo',
      school: 'Scuola Test',
      weekly_meals: 2,
      main_tutor_phone: '+39 111'
    };

    component.addStudentToAttendance(newStudent);
    expect(component.records().length).toBe(1);
    expect(component.records()[0].student_id).toBe(99);
    expect(component.records()[0].is_present).toBe(true);
    expect(component.records()[0].has_meal).toBe(false);
    expect(component.records()[0].school).toBe('Scuola Test');
    expect(component.showStudentModal()).toBe(false);
  });

  it('should add student to attendance with empty school if undefined', () => {
    component.records.set([]);
    const studentNoSchool: Student = {
      id: 101,
      first_name: 'No',
      last_name: 'School'
    };
    component.addStudentToAttendance(studentNoSchool);
    expect(component.records()[0].school).toBe('');
  });

  it('should not add student to attendance if user lacks permission', () => {
    mockAuth.canStudentsSig.set(false);
    component.records.set([]);

    const newStudent: Student = { id: 99, first_name: 'X', last_name: 'Y' };
    component.addStudentToAttendance(newStudent);
    expect(component.records().length).toBe(0);
  });

  it('should remove student from attendance via deleteAttendance API when user has permission', () => {
    component.selectedDate.set('2026-10-22');
    component.records.set([
      { student_id: 1, first_name: 'A', last_name: 'B', is_present: true, has_meal: false },
      { student_id: 99, first_name: 'X', last_name: 'Y', is_present: true, has_meal: false }
    ]);

    component.removeStudent(99);
    expect(mockApi.deleteAttendance).toHaveBeenCalledWith('2026-10-22', 99);
    expect(component.records().length).toBe(1);
    expect(component.records()[0].student_id).toBe(1);
  });

  it('should handle error when removeStudent fails with server error or network fallback', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    // Error with error.error
    mockApi.deleteAttendance.mockReturnValue(throwError(() => ({ error: { error: 'Cancellazione non permessa' } })));
    component.records.set([{ student_id: 1, first_name: 'A', last_name: 'B', is_present: true, has_meal: false }]);
    component.removeStudent(1);
    expect(consoleSpy).toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith('Errore durante la rimozione dello studente: Cancellazione non permessa');

    // Error with message only
    mockApi.deleteAttendance.mockReturnValue(throwError(() => ({ message: 'Server down' })));
    component.removeStudent(1);
    expect(alertSpy).toHaveBeenCalledWith('Errore durante la rimozione dello studente: Server down');

    // Error with empty object fallback
    mockApi.deleteAttendance.mockReturnValue(throwError(() => ({})));
    component.removeStudent(1);
    expect(alertSpy).toHaveBeenCalledWith('Errore durante la rimozione dello studente: Errore di rete');

    consoleSpy.mockRestore();
    alertSpy.mockRestore();
  });

  it('should not remove student if user lacks permission', () => {
    mockAuth.canStudentsSig.set(false);
    component.records.set([
      { student_id: 1, first_name: 'A', last_name: 'B', is_present: true, has_meal: false }
    ]);

    component.removeStudent(1);
    expect(mockApi.deleteAttendance).not.toHaveBeenCalled();
    expect(component.records().length).toBe(1);
  });

  it('should save attendances bulk successfully', () => {
    vi.useFakeTimers();
    component.saveBulk();
    expect(component.isSaving()).toBe(false);
    expect(component.saveSuccessMessage()).toContain('Presenze salvate con successo per 2 studenti!');

    vi.advanceTimersByTime(5000);
    expect(component.saveSuccessMessage()).toBeNull();
    vi.useRealTimers();
  });

  it('should handle save error gracefully with message or fallback', () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    // With message
    mockApi.saveAttendancesBulk.mockReturnValue(throwError(() => ({ message: 'Timeout' })));
    component.saveBulk();
    expect(component.isSaving()).toBe(false);
    expect(alertSpy).toHaveBeenCalledWith('Errore durante il salvataggio: Timeout');

    // Fallback message
    mockApi.saveAttendancesBulk.mockReturnValue(throwError(() => ({})));
    component.saveBulk();
    expect(component.isSaving()).toBe(false);
    expect(alertSpy).toHaveBeenCalledWith('Errore durante il salvataggio: Errore di rete');

    alertSpy.mockRestore();
  });

  describe('Milestone 1: 3-State Attendance, Teacher Safety UX & Shift Scoping', () => {
    it('should render 3 explicit states (Previsto, Presente, Assente) and summary count of Da confermare', () => {
      mockApi.getExpectedAttendances.mockReturnValue(of({
        has_shift: true,
        records: [
          { student_id: 1, first_name: 'Leo', last_name: 'B', status: 'PLANNED', is_present: false, has_meal: false },
          { student_id: 2, first_name: 'Sara', last_name: 'R', status: 'PRESENT', is_present: true, has_meal: true },
          { student_id: 3, first_name: 'Mia', last_name: 'V', status: 'ABSENT', is_present: false, has_meal: false }
        ]
      }));

      const fixture = TestBed.createComponent(AttendanceDashboardComponent);
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent;

      expect(text).toContain('Previsto');
      expect(text).toContain('Presente');
      expect(text).toContain('Assente');
      expect(text).toContain('Da confermare');
      expect(fixture.componentInstance.unconfirmedCount()).toBe(1);
    });

    it('should allow TEACHER to toggle meal when PRESENT and force canteen_used=false when switched to PLANNED or ABSENT', () => {
      mockAuth.canStudentsSig.set(false);
      mockAuth.canMealsSig.set(true);
      mockAuth.isTeacherSig.set(true);

      const fixture = TestBed.createComponent(AttendanceDashboardComponent);
      const comp = fixture.componentInstance;
      fixture.detectChanges();
      comp.records.set([
        { student_id: 1, first_name: 'Leo', last_name: 'B', status: 'PLANNED', is_present: false, has_meal: false }
      ]);
      fixture.detectChanges();

      // Switch to PRESENT and toggle meal ON
      comp.setStatus(0, 'PRESENT');
      expect(comp.records()[0].status).toBe('PRESENT');
      expect(comp.records()[0].is_present).toBe(true);
      comp.toggleMeal(0);
      expect(comp.records()[0].has_meal).toBe(true);

      // Switch to ABSENT -> forces has_meal = false
      comp.setStatus(0, 'ABSENT');
      expect(comp.records()[0].status).toBe('ABSENT');
      expect(comp.records()[0].is_present).toBe(false);
      expect(comp.records()[0].has_meal).toBe(false);

      // Switch to PRESENT -> meal ON -> switch to PLANNED -> forces has_meal = false
      comp.setStatus(0, 'PRESENT');
      comp.toggleMeal(0);
      expect(comp.records()[0].has_meal).toBe(true);
      comp.setStatus(0, 'PLANNED');
      expect(comp.records()[0].has_meal).toBe(false);
    });

    it('should display allergy highlight, expandable Ritiro & Emergenze panel, and Extra X/Y badge (hiding NO_PACKAGE from TEACHER)', () => {
      mockAuth.canStudentsSig.set(false);
      mockAuth.isTeacherSig.set(true);

      mockApi.getExpectedAttendances.mockReturnValue(of({
        has_shift: true,
        records: [
          {
            student_id: 1,
            first_name: 'Leo',
            last_name: 'Bianchi',
            status: 'PRESENT',
            is_present: true,
            has_meal: true,
            allergeni_note: 'Arachidi e lattosio',
            main_tutor_phone: '+39 333 1112233',
            emergency_contact: { name: 'Nonna Ada', phone: '+39 333 9998877', relation: 'Nonna' },
            pickup_delegates: [
              { id: 'd1', nome: 'Marco', cognome: 'Zio', documento_tipo: 'CI', documento_numero: 'AB12345' }
            ],
            days_present_month: 9,
            covered_days_month: 8,
            package_alert_state: 'OVER_PACKAGE'
          },
          {
            student_id: 2,
            first_name: 'Sara',
            last_name: 'Rossi',
            status: 'PLANNED',
            is_present: false,
            has_meal: false,
            package_alert_state: 'NO_PACKAGE'
          }
        ]
      }));

      const fixture = TestBed.createComponent(AttendanceDashboardComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;
      let text = fixture.nativeElement.textContent;

      expect(text).toContain('Arachidi e lattosio');
      expect(text).toContain('Extra 9/8');
      expect(text).not.toContain('NO_PACKAGE');
      expect(text).not.toContain('€');

      // Expand Ritiro & Emergenze
      comp.toggleSafetyDrawer(1);
      fixture.detectChanges();
      text = fixture.nativeElement.textContent;
      expect(text).toContain('Ritiro & Emergenze');
      expect(text).toContain('Zio Marco');
      expect(text).toContain('AB12345');
      expect(text).toContain('Nonna Ada');
      expect(text).toContain('+39 333 9998877');
    });

    it('should render "Nessun turno assegnato per questa data" when has_shift is false', () => {
      mockApi.getExpectedAttendances.mockReturnValue(of({ has_shift: false, records: [] }));

      const fixture = TestBed.createComponent(AttendanceDashboardComponent);
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent;

      expect(fixture.componentInstance.hasShift()).toBe(false);
      expect(text).toContain('Nessun turno assegnato per questa data');
    });

    it('should live-recompute days_present_month / package_alert_state, reload after saveBulk, and show Riepilogo Mensa & Allergie + delegates count badge', () => {
      mockApi.getExpectedAttendances.mockReturnValue(of({
        has_shift: true,
        records: [
          {
            student_id: 10,
            first_name: 'Elena',
            last_name: 'Verdi',
            status: 'PLANNED',
            is_present: false,
            has_meal: false,
            allergeni_note: 'Glutine',
            days_present_month: 8,
            covered_days_month: 8,
            package_alert_state: 'OK',
            pickup_delegates: [{ id: 'd1', nome: 'Zia', cognome: 'Verdi', documento_numero: 'CD1' }]
          }
        ]
      }));

      const fixture = TestBed.createComponent(AttendanceDashboardComponent);
      fixture.detectChanges();
      const comp = fixture.componentInstance;

      expect(fixture.nativeElement.textContent).toContain('1 delegati');
      expect(fixture.nativeElement.textContent).not.toContain('Riepilogo Mensa & Allergie del Giorno');

      comp.setStatus(0, 'PRESENT');
      comp.toggleMeal(0);
      fixture.detectChanges();

      expect(comp.records()[0].days_present_month).toBe(9);
      expect(comp.records()[0].package_alert_state).toBe('OVER_PACKAGE');
      expect(fixture.nativeElement.textContent).toContain('Extra 9/8');
      expect(fixture.nativeElement.textContent).toContain('Riepilogo Mensa & Allergie del Giorno');
      expect(fixture.nativeElement.textContent).toContain('Verdi Elena');
      expect(fixture.nativeElement.textContent).toContain('Glutine');

      comp.setStatus(0, 'ABSENT');
      fixture.detectChanges();
      expect(comp.records()[0].days_present_month).toBe(8);
      expect(comp.records()[0].package_alert_state).toBe('OK');

      mockApi.getExpectedAttendances.mockClear();
      comp.saveBulk();
      expect(mockApi.getExpectedAttendances).toHaveBeenCalled();
    });
  });
});
