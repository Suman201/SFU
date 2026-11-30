import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { AdminApiService } from './admin-api.service';
import { AuthService, type AuthUser } from './auth.service';
import { AdminLookupService } from './admin-lookup.service';

describe('permission-scoped admin lookups', () => {
  const user = signal<AuthUser | null>(null);
  let service: AdminLookupService;
  let api: jasmine.SpyObj<AdminApiService>;
  function account(id: string, permissions: string[]) {
    user.set({
      id,
      name: id,
      email: id + '@example.test',
      roles: ['ADMIN'],
      permissions,
    });
  }
  beforeEach(() => {
    user.set(null);
    api = jasmine.createSpyObj('AdminApiService', [
      'listUsers',
      'listCourses',
      'listBatches', 'listClassSessions', 'getUser', 'getCourse', 'getBatch', 'getClassSession',
    ]);
    api.listUsers.and.returnValue(of({ items: [] } as any));
    api.listCourses.and.returnValue(of({ items: [] } as any));
    api.listBatches.and.returnValue(of({ items: [] } as any));
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminApiService, useValue: api },
        {
          provide: AuthService,
          useValue: {
            user,
            can: (permission: string) =>
              user()?.permissions.includes(permission) ?? false,
          },
        },
      ],
    });
    service = TestBed.inject(AdminLookupService);
  });
  it('keeps accessible teaching filters without requesting a forbidden user directory', () => {
    account('teaching-reviewer', ['admin:teaching:read']);
    service.loadCourseTeacherBatchLookups();
    service.loadStudents();
    expect(api.listCourses).toHaveBeenCalled();
    expect(api.listBatches).toHaveBeenCalled();
    expect(api.listUsers).not.toHaveBeenCalled();
  });
  it('searches the server directory by name rather than limiting selections to the first cached page', () => {
    account('staff', ['admin:users:read']);
    api.listUsers.and.returnValue(of({ items: [{ id: 'teacher-72', name: 'Avery Lane', email: 'avery@example.test' }] } as any));
    let found: any[] = [];
    service.search('teacher', '  Avery  ').subscribe(options => found = options);
    expect(api.listUsers).toHaveBeenCalledWith({ search: 'Avery', page: 1, limit: 20, role: 'teacher', status: 'all', sort: 'name_asc' });
    expect(found[0].id).toBe('teacher-72');
    expect(service.filterLabel({ key: 'teacherId', value: 'teacher-72' })).toBe('Avery Lane');
  });
  it('rejects late remote names after a scope change, including selected-record resolution', () => {
    account('first', ['admin:users:read']);
    const pending = new Subject<any>();
    api.getUser.and.returnValue(pending);
    let resolved: any = 'pending';
    service.resolve('teacher', 'private').subscribe(option => resolved = option);
    account('second', ['admin:teaching:read']);
    pending.next({ id: 'private', name: 'Private name', email: 'private@example.test', roles: ['TEACHER'] });
    expect(resolved).toBeNull();
    expect(service.filterLabel({ key: 'teacherId', value: 'private' })).toBe('Selected teacher');
    service.search('teacher', 'Private').subscribe(options => expect(options).toEqual([]));
    expect(api.listUsers).not.toHaveBeenCalled();
  });
  it('clears private options when permissions are revoked and reloads when access returns', () => {
    api.listUsers.and.returnValue(
      of({
        items: [{ id: 'teacher', name: 'Avery', email: 'avery@example.test' }],
      } as any),
    );
    account('staff', ['admin:users:read']);
    service.loadTeachers();
    expect(service.teachers().length).toBe(1);
    account('staff', []);
    TestBed.tick();
    expect(service.teachers()).toEqual([]);
    service.loadTeachers();
    expect(api.listUsers).toHaveBeenCalledTimes(1);
    account('staff', ['admin:users:read']);
    service.loadTeachers();
    expect(api.listUsers).toHaveBeenCalledTimes(2);
  });
  it('does not retain another account’s cached options or accept its late response', () => {
    const pending = new Subject<any>();
    api.listUsers.and.returnValue(pending);
    account('first-admin', ['admin:users:read']);
    service.loadTeachers();
    account('second-admin', ['admin:teaching:read']);
    TestBed.tick();
    pending.next({
      items: [
        {
          id: 'private-teacher',
          name: 'Private',
          email: 'private@example.test',
        },
      ],
    });
    expect(service.teachers()).toEqual([]);
    service.loadTeachers();
    expect(api.listUsers).toHaveBeenCalledTimes(1);
  });
});
