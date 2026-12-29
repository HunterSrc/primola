export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: string | null;
}

export interface Student {
  id: number | string;
  first_name: string;
  last_name: string;
  birth_date?: string | null;
  birth_place?: string | null;
  school?: string | null;
  class_section?: string | null;
  allergies_notes?: string | null;
  vaccinations_notes?: string | null;
  residence?: string | null;
  indirizzo_residenza?: string | null;
  luogo_residenza?: string | null;
  active?: boolean;
  created_at?: string;
  updated_at?: string;
  sub_lun?: boolean;
  sub_mar?: boolean;
  sub_mer?: boolean;
  sub_gio?: boolean;
  sub_ven?: boolean;
  weekly_meals?: number;
  main_tutor_name?: string;
  main_tutor_phone?: string;
  main_tutor_email?: string;
  tutors?: Tutor[];
  possiede_tessera?: boolean;
  numero_tessera_arci?: string | null;
  anno_tessera_arci?: string | null;
  data_scadenza_tessera?: string | null;
  card_status?: 'VALIDA' | 'IN_SCADENZA' | 'SCADUTA' | 'NESSUNA_TESSERA' | 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'NONE';
  days_to_expiry?: number | null;
  is_anagrafica_incompleta?: boolean;
  delegates_count?: number;
  consents_summary?: {
    PHOTO_VIDEO: boolean;
    EXITS_TRANSPORT: boolean;
    PRIVACY: boolean;
  };
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  emergency_contact_relation?: string;
}

export interface StudentDelegate {
  id: string;
  student_id: string;
  nome: string;
  cognome: string;
  relazione?: string;
  telefono?: string;
  documento_tipo?: string;
  documento_numero: string;
  note?: string;
  created_at?: string;
  updated_at?: string;
}

export type ConsentType = 'PHOTO_VIDEO' | 'EXITS_TRANSPORT' | 'PRIVACY';

export interface StudentConsent {
  id?: string;
  student_id: string;
  consent_type: ConsentType;
  is_signed: boolean;
  signed_date?: string | null;
  file_path?: string | null;
  file_original_name?: string | null;
  notes?: string;
  updated_at?: string;
}

export interface Tutor {
  id?: number | string;
  student_id?: number | string;
  first_name: string;
  last_name: string;
  phone: string;
  email?: string;
  is_main: boolean;
  relationship?: string;
}

export interface PickupDelegateSummary {
  id: string;
  nome: string;
  cognome: string;
  relazione?: string;
  telefono?: string;
  documento_tipo?: string;
  documento_numero: string;
  note?: string;
}

export interface EmergencyContactSummary {
  name?: string;
  phone?: string;
  relation?: string;
}

export interface AttendanceRecord {
  student_id: number | string;
  first_name: string;
  last_name: string;
  school?: string;
  main_tutor_name?: string;
  main_tutor_phone?: string;
  status?: 'PLANNED' | 'PRESENT' | 'ABSENT';
  is_present: boolean;
  has_meal: boolean;
  notes?: string;
  allergeni_note?: string;
  emergency_contact?: EmergencyContactSummary;
  pickup_delegates?: PickupDelegateSummary[];
  days_present_month?: number;
  covered_days_month?: number;
  package_alert_state?: 'OK' | 'OVER_PACKAGE' | 'NO_PACKAGE';
}

export interface ExpectedAttendancesResponse {
  has_shift: boolean;
  records: AttendanceRecord[];
}

export interface AttendanceStats {
  totalExpected: number;
  present: number;
  extraPresent?: number;
  absent: number;
  excused?: number;
  totalInserted?: number;
}

export interface AttendanceAuditItem {
  attendance_id: string | number;
  date: string;
  student_id: string | number;
  first_name: string;
  last_name: string;
  studentName?: string;
  school?: string;
  is_present: boolean;
  is_absent_justified?: boolean;
  canteen_used: boolean;
  is_extra?: boolean;
  created_at?: string;
  updated_at?: string;
  tutor_name?: string;
  tutor_phone?: string;
}

export interface ExtraStudent {
  student_id: number | string;
  first_name: string;
  last_name: string;
  studentName?: string;
  school?: string;
  has_meal: boolean;
  tutor_name?: string;
  tutor_phone?: string;
}

export interface UnjustifiedAbsence {
  student_id: number;
  first_name: string;
  last_name: string;
  school?: string;
  tutor_name: string;
  tutor_phone: string;
}

export interface DailyReport {
  date: string;
  statistics: AttendanceStats;
  allAttendances?: AttendanceAuditItem[];
  extraStudents?: ExtraStudent[];
  unjustifiedAbsences: UnjustifiedAbsence[];
}

export interface MensaReportDay {
  date: string;
  regular_meals?: number;
  extra_meals?: number;
  total_meals: number;
  students: { id: number | string; name: string }[];
}

export interface MensaStudentBreakdown {
  student_id: number | string;
  first_name: string;
  last_name: string;
  studentName: string;
  school: string;
  weekly_meals?: number;
  expected_meals?: number;
  delivered_regular: number;
  delivered_extra: number;
  delivered_total: number;
}

export interface MensaReport {
  year?: number;
  month?: number;
  from: string;
  to: string;
  total_meals: number;
  delivered_regular: number;
  delivered_extra: number;
  expected_meals?: number;
  breakdown: MensaReportDay[];
  students_breakdown?: MensaStudentBreakdown[];
}

export interface MonthlyTrendDay {
  date: string;
  present: number;
  extra?: number;
  absent: number;
  excused?: number;
  meals: number;
}

export interface MonthlyStudentSummary {
  student_id: number | string;
  first_name: string;
  last_name: string;
  studentName?: string;
  school?: string;
  days_present: number;
  extra_days?: number;
  days_absent: number;
  days_excused?: number;
  meals_count: number;
  presenze_pagate: number;
  eccedenza: number;
}

export interface MonthlyReportSummary {
  totalPresent: number;
  totalExtraPresent?: number;
  totalUnjustifiedAbsent: number;
  totalExcused?: number;
  totalMeals: number;
  activeDays: number;
}

export interface MonthlyReport {
  year: number;
  month: number;
  from: string;
  to: string;
  summary: MonthlyReportSummary;
  dailyTrend: MonthlyTrendDay[];
  studentsSummary: MonthlyStudentSummary[];
}

export interface MonthlyPlanItem {
  student_id: number | string;
  presenze_pagate: number;
}

export type UserGroup = 'ADMIN' | 'OFFICE' | 'TEACHER';
export type UserRole = UserGroup | 'STAFF';
export type UserStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISABLED';

export interface User {
  id: string | number;
  name?: string;
  email: string;
  first_name?: string;
  last_name?: string;
  phone?: string;
  status?: UserStatus;
  groups?: UserGroup[];
  role?: UserRole;
  token?: string;
  password_reset_requested_at?: string | null;
  must_change_password?: boolean;
  afterschool_assignment?: AfterschoolAssignment | null;
  created_at?: string;
  updated_at?: string;
}

export interface ProjectTeacher {
  user_id: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  hourly_rate?: number | null;
  assigned_hours?: number | null;
  total_cost?: number;
}

export interface Project {
  id: string;
  title: string;
  type?: string;
  enrollment_fee?: number | null;
  max_enrolled?: number | null;
  actual_enrolled?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  is_manually_closed?: boolean;
  closed_at?: string | null;
  is_concluded?: boolean;
  description?: string | null;
  location?: string | null;
  teachers_count?: number;
  total_assigned_hours?: number;
  total_cost?: number;
  teachers?: ProjectTeacher[];
  created_at?: string;
  updated_at?: string;
}

export interface AfterschoolAssignment {
  id?: string;
  user_id: string;
  hourly_rate: number;
  notes?: string | null;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  created_at?: string;
  updated_at?: string;
}

export interface ProjectReportSummary {
  total_projects: number;
  total_hours: number;
  total_cost: number;
}

export interface ProjectReportData {
  summary: ProjectReportSummary;
  projects: {
    id: string;
    title: string;
    location?: string;
    total_hours: number;
    total_cost: number;
    teachers: ProjectTeacher[];
  }[];
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  phone?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponseData {
  user: {
    id: string | number;
    email: string;
    first_name?: string;
    last_name?: string;
    nome?: string;
    cognome?: string;
    phone?: string;
    status?: UserStatus;
    groups?: UserGroup[];
    role?: UserRole;
  };
  accessToken: string;
  refreshToken: string;
}

export interface TeacherShift {
  id: string;
  user_id: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  hours?: number;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface AfterschoolStudentScheduleItem {
  student_id: string | number;
  first_name: string;
  last_name: string;
  school?: string;
  status?: 'PLANNED' | 'PRESENT' | 'ABSENT';
  is_present?: boolean;
  has_meal: boolean;
  canteen_used?: boolean;
  already_registered?: boolean;
  days_present_month?: number;
  covered_days_month?: number;
  package_alert_state?: 'OK' | 'OVER_PACKAGE' | 'NO_PACKAGE';
}

export interface ClosureDay {
  id: string;
  date: string;
  title: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface AfterschoolWeekDay {
  date: string;
  day_name: string;
  closure?: ClosureDay | null;
  shifts: TeacherShift[];
  students: AfterschoolStudentScheduleItem[];
  total_teacher_hours: number;
  expected_students_count: number;
  present_count?: number;
  absent_count?: number;
  unconfirmed_count?: number;
  meals_count: number;
  missing_teacher_warning?: boolean;
  has_shift?: boolean;
}

export interface AfterschoolWeekSchedule {
  week_start: string;
  week_end: string;
  days: AfterschoolWeekDay[];
}

export interface SystemSettings {
  doposcuola_daily_fee?: number;
  one_off_fee?: number;
  meal_fee_student: number;
  meal_cost_provider?: number;
}

export interface FinancialAfterschoolTeacher {
  user_id: string;
  name: string;
  hourly_rate: number;
  shifts_count: number;
  total_hours: number;
  total_cost: number;
}

export interface FinancialCourseTeacher {
  project_id: string;
  project_title: string;
  user_id: string;
  teacher_name: string;
  hourly_rate: number;
  assigned_hours: number;
  total_cost: number;
  is_finished: boolean;
}

export interface FinancialMonthlyReport {
  year: number;
  month: number;
  from: string;
  to: string;
  rates: SystemSettings;
  doposcuola: {
    revenues: {
      expected: number;
      actual: number;
      pending?: number;
      expected_days: number;
      actual_days: number;
      expected_meals: number;
      actual_meals: number;
    };
    expenses: {
      expected: number;
      actual: number;
      expected_teacher_cost: number;
      actual_teacher_cost: number;
      expected_catering_cost: number;
      actual_catering_cost: number;
      estimated_catering_from_meals?: number;
      expected_other_expenses?: number;
      actual_other_expenses?: number;
    };
    margin: {
      expected: number;
      actual: number;
    };
    total_meals: number;
    teachers: FinancialAfterschoolTeacher[];
  };
  courses: {
    revenues: {
      actual: number;
      remaining: number;
      expected?: number | null;
    };
    expenses: {
      expected: number;
      actual: number;
    };
    margin: {
      actual: number;
      expected?: number | null;
    };
    teachers: FinancialCourseTeacher[];
  };
  courses_balance?: CourseBalanceReportItem[];
  summary: {
    total_expected_revenues: number;
    total_actual_revenues: number;
    total_pending_revenues?: number;
    total_courses_remaining?: number;
    total_expected_expenses: number;
    total_actual_expenses: number;
    total_expected_margin: number;
    total_actual_margin: number;
    total_meals_issued: number;
  };
}

export type AfterschoolExpenseCategory = 'MENSA' | 'ALTRO';

export interface AfterschoolExpense {
  id: string;
  expense_date: string;
  category: AfterschoolExpenseCategory;
  amount: number;
  description?: string;
  receipt_reference?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AfterschoolExpensesSummary {
  total_mensa: number;
  total_altro: number;
  total_expenses: number;
  total_afterschool_cost?: number;
  count: number;
}

export interface OperationalStudentMeal {
  student_id: string | number;
  first_name: string;
  last_name: string;
  student_name: string;
  school: string;
  days_present: number;
  meals_consumed: number;
  expected_meals?: number;
  weekly_meals?: number;
}

export interface OperationalTeacherShiftDetail {
  id: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  hours: number;
  rate: number;
  cost: number;
  notes?: string;
}

export interface OperationalAfterschoolTeacher {
  user_id: string;
  first_name: string;
  last_name: string;
  teacher_name: string;
  email: string;
  phone: string;
  hourly_rate: number;
  shifts_count: number;
  total_hours: number;
  total_cost: number;
  shifts: OperationalTeacherShiftDetail[];
}

export interface OperationalFinishedCourseTeacher {
  user_id: string;
  first_name: string;
  last_name: string;
  teacher_name: string;
  email: string;
  phone: string;
  hourly_rate: number;
  assigned_hours: number;
  total_cost: number;
  agreed_compensation?: number;
  paid_compensation?: number;
}

export interface OperationalFinishedCourse {
  project_id: string;
  title: string;
  type?: string;
  location?: string;
  start_date?: string | null;
  end_date?: string | null;
  is_concluded?: boolean;
  effective_end_date?: string | null;
  total_hours: number;
  total_cost: number;
  agreed_compensation?: number;
  paid_compensation?: number;
  teachers: OperationalFinishedCourseTeacher[];
}

export interface OperationalMonthlyReport {
  year: number;
  month: number;
  from: string;
  to: string;
  students_meals: OperationalStudentMeal[];
  afterschool_teachers: {
    summary: {
      total_teachers: number;
      total_hours: number;
      total_cost: number;
    };
    teachers: OperationalAfterschoolTeacher[];
  };
  afterschool_expenses?: {
    summary: AfterschoolExpensesSummary;
    expenses: AfterschoolExpense[];
  };
  finished_courses_teachers: {
    summary: {
      total_courses: number;
      total_hours: number;
      total_cost: number;
      agreed_compensation?: number;
      paid_compensation?: number;
    };
    courses: OperationalFinishedCourse[];
  };
}

export interface AfterschoolPackage {
  id: string;
  name: string;
  code?: string | null;
  monthly_days: number;
  days_per_week?: number | null;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
  current_tariff_id?: string | null;
  current_price?: number | string | null;
  current_valid_from?: string | null;
  current_valid_to?: string | null;
  current_notes?: string | null;
}

export interface AfterschoolTariff {
  id: string;
  package_id: string;
  price: number | string;
  valid_from: string;
  valid_to: string;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CreateAfterschoolPackagePayload {
  name: string;
  code?: string | null;
  monthly_days: number;
  days_per_week?: number | null;
  price: number;
  valid_from: string;
  valid_to?: string;
  notes?: string | null;
  sort_order?: number;
}

export interface TransitionTariffPayload {
  oldTariffId?: string | null;
  oldTariffValidTo?: string;
  newPrice: number;
  newTariffValidFrom: string;
  newTariffValidTo?: string;
  notes?: string | null;
}

export interface MealTariff {
  id: string;
  price: number;
  valid_from: string;
  valid_to: string;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface MealTariffsResponse {
  active: MealTariff | null;
  history: MealTariff[];
}

export interface TransitionMealTariffPayload {
  old_tariff_id?: string | null;
  old_valid_to?: string;
  new_price: number;
  new_valid_from: string;
  new_valid_to?: string;
  notes?: string | null;
}

export type CardStatus = 'VALIDA' | 'IN_SCADENZA' | 'SCADUTA' | 'NESSUNA_TESSERA';

export interface CourseInstallment {
  id: string;
  enrollment_id: string;
  installment_number: number;
  amount: number;
  status: 'PENDING' | 'PAID';
  paid_at?: string | null;
  payment_method?: string | null;
  notes?: string | null;
}

export interface CourseEnrollment {
  id: string;
  course_student_id: string;
  project_id: string;
  student_nome?: string;
  student_cognome?: string;
  student_email?: string | null;
  student_telefono?: string | null;
  student_card_status?: CardStatus;
  project_title?: string;
  project_max_enrolled?: number;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_status: 'PENDING' | 'PAID';
  installments_count: number;
  paid_installments_count?: number;
  enrolled_at: string;
  notes?: string | null;
  installments: CourseInstallment[];
}

export interface CourseStudent {
  id: string;
  nome: string;
  cognome: string;
  email?: string | null;
  telefono?: string | null;
  data_nascita?: string | null;
  luogo_nascita?: string | null;
  indirizzo_residenza?: string | null;
  citta_residenza?: string | null;
  possiede_tessera: boolean;
  numero_tessera_arci?: string | null;
  anno_tessera_arci?: string | null;
  data_scadenza_tessera?: string | null;
  card_status?: CardStatus;
  days_to_expiry?: number | null;
  enrollments_count?: number;
  remaining_amount?: number;
  enrollments?: CourseEnrollment[];
  created_at?: string;
  updated_at?: string;
}

export interface CourseStudentSummary {
  total: number;
  valid: number;
  expiring_soon: number;
  expired: number;
  no_card: number;
}

export interface CourseStudentsResponse {
  students: CourseStudent[];
  summary: CourseStudentSummary;
}

export interface CourseEnrollmentsSummary {
  total_enrollments: number;
  total_amount: number;
  total_paid: number;
  total_remaining: number;
}

export interface CourseEnrollmentsResponse {
  enrollments: CourseEnrollment[];
  summary: CourseEnrollmentsSummary;
}

export interface CreateCourseEnrollmentResponse {
  enrollment: CourseEnrollment;
  over_capacity: boolean;
  actual_enrolled: number;
  max_enrolled: number;
}

export type CourseExpenseCategory = 'MATERIALI' | 'ALTRO';
export type PaymentMethod = 'CONTANTI' | 'POS' | 'BONIFICO';

export interface CourseExpense {
  id: string;
  project_id: string;
  expense_date: string;
  category: CourseExpenseCategory;
  amount: number;
  description?: string;
  receipt_reference?: string | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CourseTeacherPayment {
  id: string;
  project_id: string;
  user_id: string;
  first_name?: string;
  last_name?: string;
  payment_date: string;
  amount: number;
  payment_method: PaymentMethod;
  receipt_reference?: string | null;
  notes?: string;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CourseBalance {
  project: Project;
  expected_revenues?: number;
  paid_revenues?: number;
  pending_revenues?: number;
  expenses_total: number;
  teacher_payments_total: number;
  total_expenses: number;
  agreed_teacher_cost: number;
  final_balance?: number;
  expenses: CourseExpense[];
  teacher_payments: CourseTeacherPayment[];
}

export interface CourseBalanceReportItem {
  id: string;
  project_id: string;
  title: string;
  type?: string;
  start_date?: string | null;
  end_date?: string | null;
  is_manually_closed: boolean;
  closed_at?: string | null;
  is_concluded: boolean;
  effective_end_date?: string | null;
  expected_revenues: number;
  paid_revenues: number;
  pending_revenues: number;
  expenses_total: number;
  teacher_payments_total: number;
  total_expenses: number;
  agreed_teacher_cost: number;
  final_balance: number;
}

export interface CoursesBalanceReport {
  status: 'ALL' | 'ACTIVE' | 'CONCLUDED';
  summary: {
    total_courses: number;
    total_paid_revenues: number;
    total_pending_revenues: number;
    total_expenses: number;
    total_final_balance: number;
  };
  courses: CourseBalanceReportItem[];
}

export interface PackageWarning {
  student_id: string | number;
  first_name: string;
  last_name: string;
  year: number;
  month: number;
  scheduled_days: number;
  covered_days: number;
}

export interface PopulateTypicalWeekResponse {
  week_start: string;
  inserted_count?: number;
  skipped_count?: number;
  skipped_dates?: string[];
  package_warnings?: PackageWarning[];
  message?: string;
}

export interface AfterschoolStudentSummaryDay {
  date: string;
  status: 'PRESENT' | 'ABSENT' | string;
  is_present: boolean;
  canteen_used: boolean;
  notes: string;
}

export interface AfterschoolStudentSummaryPayment {
  id: string;
  payment_date: string;
  total_amount: number;
  payment_method: string;
  receipt_reference?: string | null;
  notes?: string | null;
}

export interface AfterschoolStudentSummary {
  period: {
    year: number;
    month: number;
    from: string;
    to: string;
  };
  student: {
    id: string | number;
    first_name: string;
    last_name: string;
    school: string;
    main_tutor: {
      full_name: string;
      phone: string;
      email: string;
    } | null;
  };
  metrics: {
    paid_covered_days: number;
    unpaid_covered_days: number;
    total_covered_days: number;
    days_present: number;
    extra_days_count: number;
    days_absent: number;
    meals_count: number;
    meals_paid_count: number;
    meals_paid: boolean;
  };
  financials: {
    packages_total: number;
    packages_paid_total: number;
    packages_unpaid_total: number;
    extra_days_total: number;
    extra_allocated: number;
    extra_residual: number;
    extra_paid: boolean;
    meals_total: number;
    meals_allocated: number;
    meals_residual: number;
    arrears_total: number;
    opening_balance_total: number;
    total_due_month: number;
  };
  unit_rates: {
    one_off_fee: number;
    meal_fee_student: number;
  };
  assigned_packages: import('./payment.model').AssignedTariff[];
  payments: AfterschoolStudentSummaryPayment[];
  daily_attendances: AfterschoolStudentSummaryDay[];
}

export interface AfterschoolStudentSummaryPdfRequest {
  student_id: string | number;
  year: number;
  month: number;
  include_amounts: boolean;
  family_notes?: string;
}

export * from './payment.model';



