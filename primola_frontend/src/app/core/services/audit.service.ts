import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiResponse } from '../models';

export type AuditEntityType =
  | 'ALL'
  | 'ATTENDANCE'
  | 'PAYMENT'
  | 'STUDENT'
  | 'COURSE_STUDENT'
  | 'COURSE_PAYMENT'
  | 'USER';

export interface AuditLogEntry {
  id: string;
  actor_user_id?: string | null;
  actor_name?: string | null;
  actor_role?: string | null;
  entity_type: string;
  entity_id?: string | null;
  action: string;
  summary: string;
  details?: Record<string, any> | null;
  created_at: string;
}

export interface AuditLogsFilter {
  entityType?: AuditEntityType | string;
  from?: string;
  to?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}

@Injectable({
  providedIn: 'root'
})
export class AuditService {
  private http = inject(HttpClient);
  private readonly baseUrl = '/api/audit-logs';

  getAuditLogs(filter?: AuditLogsFilter): Observable<AuditLogEntry[]> {
    let params = new HttpParams();
    if (filter?.entityType && filter.entityType !== 'ALL') {
      params = params.set('entityType', filter.entityType);
    }
    const from = filter?.from ?? filter?.startDate;
    const to = filter?.to ?? filter?.endDate;
    if (from) {
      params = params.set('from', from);
    }
    if (to) {
      params = params.set('to', to);
    }
    if (filter?.limit != null) {
      params = params.set('limit', String(filter.limit));
    }

    return this.http.get<ApiResponse<AuditLogEntry[]>>(this.baseUrl, { params }).pipe(
      map(res => {
        const data = (res as any)?.data ?? res;
        if (Array.isArray(data)) return data;
        return data?.logs ?? data?.items ?? [];
      })
    );
  }
}
