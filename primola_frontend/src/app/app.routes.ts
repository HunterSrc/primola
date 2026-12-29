import { Routes } from '@angular/router';
import { MainLayoutComponent } from './layout/main-layout.component';
import { LoginComponent } from './features/auth/login.component';
import { RegisterComponent } from './features/auth/register.component';
import { AttendanceDashboardComponent } from './features/attendance/attendance-dashboard.component';
import { AnagraficaComponent } from './features/anagrafica/anagrafica.component';
import { StudentEditComponent } from './features/anagrafica/student-edit.component';
import { AdminDashboardComponent } from './features/admin/admin-dashboard.component';
import { AfterschoolCalendarComponent } from './features/afterschool/afterschool-calendar.component';
import { UsersListComponent } from './features/users/users-list.component';
import { UserFormComponent } from './features/users/user-form.component';
import { ProjectsListComponent } from './features/projects/projects-list.component';
import { ProjectDetailComponent } from './features/projects/project-detail.component';
import { AfterschoolListComponent } from './features/afterschool/afterschool-list.component';
import { AfterschoolExpensesComponent } from './features/afterschool/afterschool-expenses.component';
import { AfterschoolReportsComponent } from './features/reports/afterschool-reports.component';
import { AfterschoolStudentSummaryComponent } from './features/reports/afterschool-student-summary.component';
import { CourseReportsComponent } from './features/reports/course-reports.component';
import { AfterschoolPackagesPageComponent } from './features/admin/afterschool-packages-page.component';
import { PaymentsDashboardComponent } from './features/payments/payments-dashboard.component';
import { CourseStudentsComponent } from './features/course-students/course-students.component';
import { CoursePaymentsComponent } from './features/course-payments/course-payments.component';
import { BoardComponent } from './features/board/board.component';
import { AuditLogsComponent } from './features/admin/audit-logs.component';
import { authGuard, adminGuard, guestGuard, adminOrOfficeGuard, reportsGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    component: LoginComponent,
    canActivate: [guestGuard]
  },
  {
    path: 'register',
    component: RegisterComponent,
    canActivate: [guestGuard]
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full'
      },
      {
        path: 'dashboard',
        component: AttendanceDashboardComponent
      },
      {
        path: 'afterschool-calendar',
        component: AfterschoolCalendarComponent
      },
      {
        path: 'board',
        component: BoardComponent,
        canActivate: [authGuard]
      },
      {
        path: 'payments',
        component: PaymentsDashboardComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'anagrafica',
        component: AnagraficaComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'anagrafica/:id/edit',
        component: StudentEditComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'users',
        component: UsersListComponent
      },
      {
        path: 'users/new',
        component: UserFormComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'users/:id',
        component: UserFormComponent
      },
      {
        path: 'projects',
        component: ProjectsListComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'projects/new',
        component: ProjectDetailComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'projects/:id',
        component: ProjectDetailComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'course-students',
        component: CourseStudentsComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'course-payments',
        component: CoursePaymentsComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'afterschool',
        component: AfterschoolListComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'afterschool-expenses',
        component: AfterschoolExpensesComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'afterschool-reports',
        component: AfterschoolReportsComponent,
        canActivate: [reportsGuard]
      },
      {
        path: 'afterschool-student-summary',
        component: AfterschoolStudentSummaryComponent,
        canActivate: [adminOrOfficeGuard]
      },
      {
        path: 'course-reports',
        component: CourseReportsComponent,
        canActivate: [reportsGuard]
      },
      {
        path: 'reports',
        redirectTo: '/afterschool-reports',
        pathMatch: 'full'
      },
      {
        path: 'admin/afterschool-packages',
        component: AfterschoolPackagesPageComponent,
        canActivate: [adminGuard]
      },
      {
        path: 'admin/dashboard',
        component: AdminDashboardComponent,
        canActivate: [adminGuard]
      },
      {
        path: 'admin/audit-logs',
        component: AuditLogsComponent,
        canActivate: [adminGuard]
      }
    ]
  },
  {
    path: '**',
    redirectTo: 'dashboard'
  }
];
