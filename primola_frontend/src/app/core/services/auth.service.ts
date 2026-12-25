import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, catchError, throwError } from 'rxjs';
import { User, UserRole, UserGroup, ApiResponse, AuthResponseData, RegisterRequest } from '../models';

const STORAGE_KEY = 'primola_user';
const ACCESS_TOKEN_KEY = 'jwt_token';
const REFRESH_TOKEN_KEY = 'jwt_refresh_token';

// Intervallo di refresh automatico preventivo: 50 minuti (in millisecondi)
const AUTO_REFRESH_INTERVAL_MS = 50 * 60 * 1000;

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private userSignal = signal<User | null>(this.loadInitialUser());
  private refreshTimer: any = null;
  private readonly apiUrl = '/api/auth';

  readonly currentUser = this.userSignal.asReadonly();
  readonly isDisabled = computed(() => (this.userSignal()?.status as string) === 'DISABLED');
  readonly isAuthenticated = computed(() => !!this.userSignal() && !this.isDisabled());
  readonly mustChangePassword = computed(() => Boolean((this.userSignal() as any)?.must_change_password));
  readonly groups = computed<UserGroup[]>(() => {
    const user = this.userSignal();
    if (!user) return [];
    if (user.groups && user.groups.length > 0) return user.groups;
    if (user.role) {
      const r = String(user.role).toUpperCase();
      return [(r === 'STAFF' ? 'TEACHER' : r) as UserGroup];
    }
    return [];
  });
  readonly role = computed(() => this.userSignal()?.role ?? null);
  readonly isAdmin = computed(() => this.groups().includes('ADMIN'));
  readonly isOffice = computed(() => this.groups().includes('OFFICE'));
  readonly isTeacher = computed(() => this.groups().includes('TEACHER'));
  readonly isStaff = computed(() => this.isAdmin() || this.isOffice());

  readonly canManageUsers = computed(() => this.isAdmin() || this.isOffice());
  readonly canManageStudents = computed(() => this.isAdmin() || this.isOffice());
  readonly canEditRoles = computed(() => this.isAdmin());
  readonly canViewReports = computed(() => this.isAdmin() || this.isOffice());
  readonly canViewCompensation = computed(() => this.isAdmin() || this.isOffice());

  // Segna Presenze RBAC
  readonly canManageAttendanceStudents = computed(() => this.isAdmin() || this.isOffice());
  readonly canManageAttendanceMeals = computed(() => this.isAdmin() || this.isOffice() || this.isTeacher());
  readonly canManageAttendanceExcuses = computed(() => this.isAdmin() || this.isOffice());

  constructor(
    private router: Router,
    private http: HttpClient
  ) {
    if (this.getToken() && this.getRefreshToken()) {
      this.scheduleTokenRefresh();
    }
  }

  private loadInitialUser(): User | null {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored) as User;
      }
    } catch (e) {
      console.error('Failed to parse user from localStorage', e);
    }
    return null;
  }

  loginWithCredentials(credentials: { email: string; password: string }): Observable<ApiResponse<AuthResponseData>> {
    return this.http.post<ApiResponse<AuthResponseData>>(`${this.apiUrl}/login`, credentials).pipe(
      tap(response => {
        if (response.success && response.data) {
          this.handleAuthSuccess(response.data);
        }
      })
    );
  }

  register(data: RegisterRequest): Observable<ApiResponse<{ message: string; userId: string; email: string; status: string }>> {
    return this.http.post<ApiResponse<{ message: string; userId: string; email: string; status: string }>>(`${this.apiUrl}/register`, data);
  }

  forgotPassword(email: string): Observable<ApiResponse<{ message: string }>> {
    return this.http.post<ApiResponse<{ message: string }>>(`${this.apiUrl}/forgot-password`, { email });
  }

  resetUserPassword(
    userId: string | number,
    newPassword?: string
  ): Observable<ApiResponse<{ message: string; temporary_password?: string; temporaryPassword?: string; tempPassword?: string }>> {
    const body = newPassword ? { temporary_password: newPassword } : {};
    return this.http.post<ApiResponse<{ message: string; temporary_password?: string; temporaryPassword?: string; tempPassword?: string }>>(
      `/api/users/${userId}/reset-password`,
      body
    );
  }

  changePassword(currentPassword: string, newPassword: string): Observable<ApiResponse<{ message: string }>> {
    return this.http.post<ApiResponse<{ message: string }>>(`${this.apiUrl}/change-password`, {
      currentPassword,
      newPassword
    }).pipe(
      tap(res => {
        if (res.success) {
          this.clearMustChangePassword();
        }
      })
    );
  }

  private clearMustChangePassword(): void {
    const current = this.userSignal();
    if (!current) return;
    const updated: User & { must_change_password?: boolean } = {
      ...current,
      must_change_password: false
    };
    this.userSignal.set(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Failed to update user in localStorage', e);
    }
  }

  refreshToken(): Observable<ApiResponse<AuthResponseData>> {
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) {
      this.logout();
      return throwError(() => new Error('Nessun refresh token disponibile'));
    }

    return this.http.post<ApiResponse<AuthResponseData>>(`${this.apiUrl}/refresh`, { refreshToken }).pipe(
      tap(response => {
        if (response.success && response.data) {
          this.handleAuthSuccess(response.data);
        }
      }),
      catchError(err => {
        this.logout();
        return throwError(() => err);
      })
    );
  }

  private handleAuthSuccess(data: AuthResponseData): void {
    const rawUser = data.user as AuthResponseData['user'] & { must_change_password?: boolean };
    if ((rawUser.status as string) === 'DISABLED') {
      this.logout();
      return;
    }
    const firstName = rawUser.first_name || rawUser.nome || '';
    const lastName = rawUser.last_name || rawUser.cognome || '';
    const groups: UserGroup[] = (rawUser.groups && rawUser.groups.length > 0)
      ? rawUser.groups
      : [((rawUser.role === 'STAFF' ? 'TEACHER' : rawUser.role) || 'TEACHER') as UserGroup];

    const user: User & { must_change_password?: boolean } = {
      id: rawUser.id,
      name: `${firstName} ${lastName}`.trim() || rawUser.email,
      email: rawUser.email,
      first_name: firstName,
      last_name: lastName,
      phone: rawUser.phone,
      status: rawUser.status || 'APPROVED',
      groups: groups,
      role: rawUser.role || groups[0],
      token: data.accessToken,
      must_change_password: Boolean(rawUser.must_change_password)
    };

    this.userSignal.set(user);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
      localStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken);
      localStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
    } catch (e) {
      console.error('Failed to save auth state to localStorage', e);
    }

    this.scheduleTokenRefresh();
  }

  private scheduleTokenRefresh(): void {
    this.clearRefreshTimer();
    // Esegue il refresh preventivo ogni 50 minuti per mantenere la sessione attiva
    this.refreshTimer = setTimeout(() => {
      if (this.isAuthenticated() && this.getRefreshToken()) {
        this.refreshToken().subscribe({
          next: () => console.log('Sessione JWT refreshati con successo.'),
          error: (err) => console.warn('Errore refresh token preventivo:', err)
        });
      }
    }, AUTO_REFRESH_INTERVAL_MS);
  }

  private clearRefreshTimer(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  logout(): void {
    this.clearRefreshTimer();
    this.userSignal.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch (e) {
      console.error('Failed to clear storage', e);
    }
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return this.userSignal()?.token ?? localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }
}
