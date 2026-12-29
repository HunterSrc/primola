import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AfterschoolStudentSummaryComponent } from './afterschool-student-summary.component';
import { ApiService } from '../../core/services/api.service';
import { AfterschoolStudentSummary, Student } from '../../core/models';

describe('AfterschoolStudentSummaryComponent', () => {
  let fixture: ComponentFixture<AfterschoolStudentSummaryComponent>;
  let component: AfterschoolStudentSummaryComponent;

  const mockStudents: Student[] = [
    { id: 's-2', first_name: 'Anna', last_name: 'Verdi', school: 'Primaria' } as Student,
    { id: 's-1', first_name: 'Mario', last_name: 'Rossi', school: 'Media' } as Student
  ];

  const mockSummary: AfterschoolStudentSummary = {
    period: { year: 2026, month: 12, from: '2026-12-01', to: '2026-12-31' },
    student: {
      id: 's-1',
      first_name: 'Mario',
      last_name: 'Rossi',
      school: 'Media',
      main_tutor: { full_name: 'Laura Rossi', phone: '3331234567', email: 'laura@example.com' }
    },
    metrics: {
      paid_covered_days: 4,
      unpaid_covered_days: 4,
      total_covered_days: 8,
      days_present: 9,
      extra_days_count: 1,
      days_absent: 1,
      meals_count: 5,
      meals_paid_count: 2,
      meals_paid: false
    },
    financials: {
      packages_total: 120,
      packages_paid_total: 60,
      packages_unpaid_total: 60,
      extra_days_total: 15,
      extra_allocated: 0,
      extra_residual: 15,
      extra_paid: false,
      meals_total: 27.5,
      meals_allocated: 11,
      meals_residual: 16.5,
      arrears_total: 0,
      opening_balance_total: 60,
      total_due_month: 162.5
    },
    unit_rates: { one_off_fee: 15, meal_fee_student: 5.5 },
    assigned_packages: [
      { id: 'p-1', student_id: 1, year: 2026, month: 12, package_id: 'pk-1', package_name: '1 giorno/sett.', tariff_id: 't-1', amount_paid: 60, covered_days: 4, is_paid: true }
    ],
    payments: [
      { id: 'pay-1', payment_date: '2026-12-05', total_amount: 60, payment_method: 'BONIFICO', receipt_reference: 'CRO-1' }
    ],
    daily_attendances: [
      { date: '2026-12-01', status: 'PRESENT', is_present: true, canteen_used: true, notes: 'OK' }
    ]
  };

  let apiMock: {
    getStudents: ReturnType<typeof vi.fn>;
    getAfterschoolStudentSummary: ReturnType<typeof vi.fn>;
    downloadAfterschoolStudentSummaryPdf: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    apiMock = {
      getStudents: vi.fn().mockReturnValue(of(mockStudents)),
      getAfterschoolStudentSummary: vi.fn().mockReturnValue(of(mockSummary)),
      downloadAfterschoolStudentSummaryPdf: vi.fn().mockReturnValue(of(new Blob(['%PDF-1.4'], { type: 'application/pdf' })))
    };

    await TestBed.configureTestingModule({
      imports: [AfterschoolStudentSummaryComponent],
      providers: [{ provide: ApiService, useValue: apiMock }]
    }).compileComponents();

    fixture = TestBed.createComponent(AfterschoolStudentSummaryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads students sorted by last name, auto-selects the first, and fetches summary', () => {
    expect(apiMock.getStudents).toHaveBeenCalledTimes(1);
    expect(component.selectedStudentId).toBe('s-1');
    expect(apiMock.getAfterschoolStudentSummary).toHaveBeenCalledWith(
      's-1',
      component.selectedYear,
      component.selectedMonth
    );
    expect(fixture.nativeElement.textContent).toContain('Rossi Mario');
    expect(fixture.nativeElement.textContent).toContain('Presenze pagate');
    expect(fixture.nativeElement.textContent).toContain('5 / 2');
  });

  it('reloads summary when navigating to previous and next month', () => {
    component.selectedMonth = 1;
    component.selectedYear = 2026;
    apiMock.getAfterschoolStudentSummary.mockClear();

    component.previousMonth();
    expect(component.selectedMonth).toBe(12);
    expect(component.selectedYear).toBe(2025);
    expect(apiMock.getAfterschoolStudentSummary).toHaveBeenCalledWith('s-1', 2025, 12);

    component.nextMonth();
    expect(component.selectedMonth).toBe(1);
    expect(component.selectedYear).toBe(2026);
    expect(apiMock.getAfterschoolStudentSummary).toHaveBeenCalledWith('s-1', 2026, 1);
  });

  it('passes include_amounts and family_notes when exporting PDF', () => {
    const createObjUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    const revokeObjUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    component.includeAmountsInPdf = false;
    component.familyNotes = '  Nota per i genitori  ';
    component.exportPdf();

    expect(apiMock.downloadAfterschoolStudentSummaryPdf).toHaveBeenCalledWith({
      student_id: 's-1',
      year: component.selectedYear,
      month: component.selectedMonth,
      include_amounts: false,
      family_notes: 'Nota per i genitori'
    });
    expect(clickSpy).toHaveBeenCalled();

    createObjUrl.mockRestore();
    revokeObjUrl.mockRestore();
    clickSpy.mockRestore();
  });

  it('shows empty state message when student has no attendances in the month', () => {
    apiMock.getAfterschoolStudentSummary.mockReturnValue(of({
      ...mockSummary,
      assigned_packages: [],
      payments: [],
      daily_attendances: []
    }));
    component.loadSummary();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Nessuna presenza o assenza registrata');
  });
});
