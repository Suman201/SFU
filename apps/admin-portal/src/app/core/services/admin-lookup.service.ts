import { Injectable, effect, inject, signal } from '@angular/core';
import { Observable, forkJoin, map, of } from 'rxjs';
import { AdminApiService } from './admin-api.service';
import { AuthService } from './auth.service';

export type AdminRecordKind = 'course' | 'batch' | 'session' | 'teacher' | 'student' | 'user' | 'staff';

export interface AdminLookupOption {
  id: string;
  label: string;
  sublabel?: string;
}

@Injectable({ providedIn: 'root' })
export class AdminLookupService {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);
  private scope = this.currentScope();
  private generation = 0;
  private readonly loaded = new Set<string>();
  private readonly names = signal(new Map<string, string>());
  readonly courses = signal<AdminLookupOption[]>([]);
  readonly teachers = signal<AdminLookupOption[]>([]);
  readonly students = signal<AdminLookupOption[]>([]);
  readonly batches = signal<AdminLookupOption[]>([]);

  constructor() {
    effect(() => this.syncScope());
  }

  private currentScope(): string {
    const user = this.auth.user();
    return JSON.stringify([user?.id, user?.roles, user?.permissions]);
  }

  private syncScope(): void {
    const scope = this.currentScope();
    if (scope === this.scope) return;
    this.scope = scope;
    this.generation++;
    this.loaded.clear();
    this.names.set(new Map());
    this.courses.set([]);
    this.teachers.set([]);
    this.students.set([]);
    this.batches.set([]);
  }

  private begin(key: string, permission: string): number | null {
    this.syncScope();
    if (!this.auth.can(permission) || this.loaded.has(key)) return null;
    this.loaded.add(key);
    return this.generation;
  }

  private receive(generation: number, apply: () => void): void {
    this.syncScope();
    if (generation === this.generation) apply();
  }

  loadCourses(): void {
    const generation = this.begin('courses', 'admin:teaching:read');
    if (generation === null) return;
    this.api.listCourses({ limit: 50, sort: 'name_asc' }).subscribe({
      next: (response) =>
        this.receive(generation, () =>
          this.courses.set(
            response.items.map((course) => ({
              id: course.courseId,
              label: course.courseName,
              sublabel: course.status,
            })),
          ),
        ),
      error: () =>
        this.receive(generation, () => this.loaded.delete('courses')),
    });
  }

  loadTeachers(): void {
    this.loadUsers('teachers', 'teacher');
  }
  loadStudents(): void {
    this.loadUsers('students', 'student');
  }

  private loadUsers(
    key: 'teachers' | 'students',
    role: 'teacher' | 'student',
  ): void {
    const generation = this.begin(key, 'admin:users:read');
    if (generation === null) return;
    this.api
      .listUsers({ role, status: 'active', limit: 50, sort: 'name_asc' })
      .subscribe({
        next: (response) =>
          this.receive(generation, () =>
            this[key].set(
              response.items.map((user) => ({
                id: user.id,
                label: user.displayName || user.name,
                sublabel: user.email,
              })),
            ),
          ),
        error: () => this.receive(generation, () => this.loaded.delete(key)),
      });
  }

  loadBatches(): void {
    const generation = this.begin('batches', 'admin:teaching:read');
    if (generation === null) return;
    this.api
      .listBatches({ status: 'ACTIVE', limit: 50, sort: 'updated_desc' })
      .subscribe({
        next: (response) =>
          this.receive(generation, () =>
            this.batches.set(
              response.items.map((batch) => ({
                id: batch.id,
                label: batch.name,
                sublabel: [
                  batch.courseName || batch.courseId,
                  batch.teacherName || batch.teacherEmail,
                ]
                  .filter(Boolean)
                  .join(' - '),
              })),
            ),
          ),
        error: () =>
          this.receive(generation, () => this.loaded.delete('batches')),
      });
  }

  scopeKey(): string { return this.currentScope(); }

  canSearch(kind: AdminRecordKind): boolean {
    return this.auth.can(['course', 'batch', 'session'].includes(kind) ? 'admin:teaching:read' : 'admin:users:read');
  }

  filterLabel(chip: { key: string; value: string }): string {
    this.syncScope();
    const kinds: Record<string, AdminRecordKind> = { courseId: 'course', batchId: 'batch', sessionId: 'session', teacherId: 'teacher', studentId: 'student', assignedToUserId: 'staff', actorId: 'user' };
    const kind = kinds[chip.key];
    if (!kind) return chip.value;
    return this.names().get(`${kind}:${chip.value}`) ?? (kind === 'student' ? this.names().get(`user:${chip.value}`) : undefined) ?? `Selected ${kind === 'user' ? 'person' : kind}`;
  }

  search(kind: AdminRecordKind, text: string): Observable<AdminLookupOption[]> {
    this.syncScope();
    const generation = this.generation;
    if (!this.canSearch(kind)) return of([]);
    const search = text.trim().slice(0, 120);
    const page = { page: 1, limit: 20, search };
    let request: Observable<AdminLookupOption[]>;
    if (kind === 'course') {
      request = this.api.listCourses({ ...page, status: 'all', sort: 'name_asc' }).pipe(map(response => response.items.filter(row => row.courseId !== 'unassigned').map(row => ({ id: row.courseId, label: row.courseName, sublabel: `${row.batchCount} ${row.batchCount === 1 ? 'class group' : 'class groups'}` }))));
    } else if (kind === 'batch') {
      request = this.api.listBatches({ ...page, status: 'all', sort: 'updated_desc' }).pipe(map(response => response.items.map(row => ({ id: row.id, label: row.name, sublabel: [row.courseName, row.teacherName, row.year].filter(Boolean).join(' · ') }))));
    } else if (kind === 'session') {
      request = this.api.listClassSessions({ ...page, status: 'all' }).pipe(map(response => response.items.map(row => ({ id: row.sessionId, label: row.title, sublabel: `${row.batchName} · ${new Date(row.scheduledAt).toLocaleDateString('en-GB')}` }))));
    } else {
      const users = (role: 'teacher' | 'student' | 'admin' | 'super_admin' | 'all') => this.api.listUsers({ ...page, role, status: kind === 'staff' ? 'active' : 'all', sort: 'name_asc' });
      const requestUsers = kind === 'staff' ? forkJoin([users('admin'), users('super_admin')]).pipe(map(responses => responses.flatMap(response => response.items))) : users(kind === 'user' ? 'all' : kind).pipe(map(response => response.items));
      request = requestUsers.pipe(map(rows => [...new Map(rows.map(row => [row.id, { id: row.id, label: row.displayName || row.name, sublabel: row.email }])).values()]));
    }
    return request.pipe(map(options => this.remember(kind, options, generation)));
  }

  resolve(kind: AdminRecordKind, id: string): Observable<AdminLookupOption | null> {
    this.syncScope();
    const generation = this.generation;
    if (!id || !this.canSearch(kind)) return of(null);
    let request: Observable<AdminLookupOption | null>;
    if (kind === 'course') request = this.api.getCourse(id).pipe(map(row => ({ id: row.courseId, label: row.courseName })));
    else if (kind === 'batch') request = this.api.getBatch(id).pipe(map(row => ({ id: row.id, label: row.name, sublabel: row.courseName })));
    else if (kind === 'session') request = this.api.getClassSession(id).pipe(map(row => ({ id: row.sessionId, label: row.title, sublabel: row.batchName })));
    else request = this.api.getUser(id).pipe(map(row => {
      const roles = row.roles.map(role => role.toLowerCase());
      if ((kind === 'teacher' || kind === 'student') && !roles.includes(kind)) return null;
      if (kind === 'staff' && !roles.some(role => role === 'admin' || role === 'super_admin')) return null;
      return { id: row.id, label: row.displayName || row.name, sublabel: row.email };
    }));
    return request.pipe(map(option => this.remember(kind, option ? [option] : [], generation)[0] ?? null));
  }

  private remember(kind: AdminRecordKind, options: AdminLookupOption[], generation: number): AdminLookupOption[] {
    this.syncScope();
    if (generation !== this.generation) return [];
    this.names.update(current => {
      const next = new Map(current);
      for (const option of options) next.set(`${kind}:${option.id}`, option.label);
      return next;
    });
    return options;
  }

  loadCourseTeacherBatchLookups(): void {
    this.loadCourses();
    this.loadTeachers();
    this.loadBatches();
  }
}
