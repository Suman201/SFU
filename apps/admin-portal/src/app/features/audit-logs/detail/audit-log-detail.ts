import { AuthService } from '../../../core/services/auth.service';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { AdminAuditLogDetail, AdminAuditLogStatus } from '@native-sfu/contracts';
import { finalize } from 'rxjs';
import { AdminApiService } from '../../../core/services/admin-api.service';

@Component({
  selector: 'sfu-admin-audit-log-detail',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './audit-log-detail.html',
  styleUrl: './audit-log-detail.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class AuditLogDetail implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(AdminApiService);
  private readonly route = inject(ActivatedRoute);

  protected readonly auditLog = signal<AdminAuditLogDetail | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  ngOnInit(): void {
    this.load();
  }

  protected eventLabel(action: string): string {
    return action.replace(/[._-]+/g, ' ').replace(/^./, letter => letter.toUpperCase());
  }

  protected hasData(value?: Record<string, unknown>): boolean {
    return !!value && Object.keys(value).length > 0;
  }

  protected actor(item: AdminAuditLogDetail): string {
    return item.actorName || item.actorEmail || item.actorId || 'System';
  }

  protected statusClass(status: AdminAuditLogStatus): string {
    return `status-${status}`;
  }

  protected json(value: Record<string, unknown> | undefined): string {
    return value ? JSON.stringify(value, null, 2) : '{}';
  }

  protected resourceLink(item: AdminAuditLogDetail): string | null {
    return auditResourceLink(item.resourceType ?? item.targetType, item.resourceId ?? item.targetId);
  }

  private load(): void {
    const auditLogId = this.route.snapshot.paramMap.get('auditLogId');
    if (!auditLogId) {
      this.error.set('Audit log id is missing.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.api
      .getAuditLog(auditLogId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (auditLog) => this.auditLog.set(auditLog),
        error: (error: unknown) => this.error.set(this.api.apiErrorMessage(error))
      });
  }
}

function auditResourceLink(type: string | undefined, id: string | undefined): string | null {
  if (!type || !id) {
    return null;
  }
  switch (type.replace(/[-_]/g, '').toLowerCase()) {
    case 'classsession':
    case 'session':
      return `/class-sessions/${encodeURIComponent(id)}`;
    case 'recording':
      return `/recordings/${encodeURIComponent(id)}`;
    case 'user':
      return `/users/${encodeURIComponent(id)}`;
    case 'batch':
      return `/batches/${encodeURIComponent(id)}`;
    case 'course':
      return `/courses/${encodeURIComponent(id)}`;
    case 'enrollment':
      return `/enrollments/${encodeURIComponent(id)}`;
    case 'supportrequest':
    case 'support':
      return `/support?search=${encodeURIComponent(id)}`;
    case 'teacherpromotion':
    case 'promotion':
      return `/teacher-promotions?search=${encodeURIComponent(id)}`;
    default:
      return null;
  }
}
