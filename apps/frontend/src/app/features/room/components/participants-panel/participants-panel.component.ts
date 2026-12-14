import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import type { Participant } from '@native-sfu/contracts';

@Component({
  selector: 'sfu-participants-panel',
  standalone: true,
  template: `
    <aside class="participants">
      <header>
        <h2>Participants</h2>
        <span>{{ participants.length }}</span>
      </header>
      <div class="list">
        @for (participant of participants; track participant.id) {
          <article>
            <div>
              <strong>{{ participant.displayName }}{{ participant.id === localParticipantId ? ' (you)' : '' }}</strong>
              <span>{{ participant.role }}</span>
            </div>
            @if (canManageRoom && participant.id !== localParticipantId) {
              <div class="toolbar">
                @if (participant.permissions.canPublishAudio) {
                  <button type="button" [attr.aria-label]="'Mute ' + participant.displayName" (click)="mute.emit(participant.id)">Mute</button>
                }
                <button class="danger" type="button" [attr.aria-label]="'Remove ' + participant.displayName" (click)="kick.emit(participant.id)">Remove</button>
              </div>
            }
          </article>
        }
      </div>
    </aside>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: [
    `
      .participants {
        display: grid;
        gap: 10px;
      }

      header,
      article {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
      }

      article { flex-wrap: wrap; }
      article > div { min-width: 0; overflow-wrap: anywhere; }
      .toolbar { display: flex; gap: 8px; flex-wrap: wrap; }
      button { min-height: 40px; font-size: 14px; }
      h2 {
        font-size: 18px;
        margin: 0;
      }

      .list {
        display: grid;
        gap: 8px;
      }

      article {
        background: var(--panel);
        border: 1px solid var(--line);
        border-radius: var(--radius);
        padding: 10px;
      }

      strong,
      span {
        display: block;
      }

      span {
        color: var(--muted);
        font-size: 12px;
      }
    `
  ]
})
export class ParticipantsPanelComponent {
  @Input() canManageRoom = false;
  @Input() participants: Participant[] = [];
  @Input() localParticipantId: string | null = null;
  @Output() mute = new EventEmitter<string>();
  @Output() kick = new EventEmitter<string>();
}
