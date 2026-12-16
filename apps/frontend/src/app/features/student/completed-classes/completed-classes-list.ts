import { FilterPopover } from '../../../shared/workspace/filter-popover';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { StudentCompletedClassSessionListItem, StudentCompletedClassSessionListResponse } from '@native-sfu/contracts';
import { ClassSessionService } from '../../class-session/class-session.service';
import { Footer } from '../../../shared/footer/footer';
import { Header } from '../../../shared/header/header';
import { displayClassName } from '../../../shared/workspace/class-name';
import { TableScroll } from '../../../shared/table-scroll/table-scroll';

@Component({
  selector: 'sfu-student-completed-classes',
  standalone: true,
  imports: [FilterPopover, Footer, Header, RouterLink, TableScroll],
  templateUrl: './completed-classes-list.html',
  styleUrl: './completed-classes-list.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class StudentCompletedClassesList implements OnInit {
  private readonly classSessions = inject(ClassSessionService);

  protected readonly loading = signal(true);
  protected readonly search = signal('');
  protected readonly error = signal('');
  protected readonly response = signal<StudentCompletedClassSessionListResponse | null>(null);

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set('');
    this.classSessions.listCompletedStudentSessions({ limit: 50, quiet: true }).subscribe({
      next: (response) => {
        this.response.set(response);
        this.loading.set(false);
      },
      error: (error) => {
        this.error.set(this.classSessions.errorMessage(error));
        this.loading.set(false);
      }
    });
  }

  protected readonly attendance = signal('');
  protected readonly resource = signal('');

  protected clearChoice(label: string): void {
    if (!label || label === 'Attendance') this.attendance.set('');
    if (!label || label === 'Resources') this.resource.set('');
  }

  protected hasFilters(): boolean {
    return !!(this.search().trim() || this.attendance() || this.resource());
  }

  protected rows(): StudentCompletedClassSessionListItem[] {
    const query = this.search().trim().toLocaleLowerCase();
    return (this.response()?.items ?? []).map(row => ({ ...row, batchName: displayClassName(row.batchName) })).filter(row =>
      (!this.attendance() || this.attendanceLabel(row) === this.attendance()) &&
      (this.resource() !== 'Recording ready' || row.recordingStatus === 'stopped') &&
      (this.resource() !== 'Notes' || row.notesPageCount > 0) &&
      (this.resource() !== 'Materials' || row.materialCount > 0) &&
      (!query || `${row.title} ${row.batchName} ${row.teacherName} ${row.courseName ?? ''}`.toLocaleLowerCase().includes(query)));
  }
  protected searchClasses(event: Event): void { this.search.set((event.target as HTMLInputElement).value); }

  protected formatDate(value?: string): string {
    if (!value) return 'Not recorded';
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(value));
  }

  protected artifactLabel(row: StudentCompletedClassSessionListItem): string {
    const notes = row.notesPageCount ? `${row.notesPageCount} notes` : 'No notes';
    const materials = row.materialCount ? `${row.materialCount} materials` : 'No materials';
    return `${notes} · ${materials}`;
  }

  protected recordingLabel(row: StudentCompletedClassSessionListItem): string {
    if (!row.recordingStatus) return 'None';
    if (row.recordingStatus === 'stopped') return 'Ready';
    if (row.recordingStatus === 'failed') return 'Failed';
    return 'Processing';
  }

  protected attendanceLabel(row: StudentCompletedClassSessionListItem): string {
    if (row.attendance.status === 'present') return 'Present';
    if (row.attendance.status === 'absent') return 'Absent';
    return 'Unknown';
  }
}
