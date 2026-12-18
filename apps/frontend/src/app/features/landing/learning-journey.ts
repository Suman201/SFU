import { Releases as ReleaseState } from '../../core/services/releases';
import { inject, ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiIcon } from '../../shared/ui-icon/ui-icon';

const LESSONS = [
  {
    id: 'maths',
    label: 'A tricky concept',
    title: 'Mathematics · Adding fractions',
    questions: [
      '“Why can’t I just add the bottom numbers?”',
      '“Can we make both pieces the same size?”',
      '“Now I know what the bottom number means.”',
    ],
    resource: 'learning-mathematics-online',
  },
  {
    id: 'language',
    label: 'A conversation',
    title: 'Languages · Everyday English',
    questions: [
      '“How do I ask without sounding too direct?”',
      '“Let’s try a softer way to say the same thing.”',
      '“I have a phrase I can try in a real conversation.”',
    ],
    resource: 'language-conversation-practice',
  },
  {
    id: 'coding',
    label: 'A new skill',
    title: 'Coding · Understanding a loop',
    questions: [
      '“How does a loop know when to stop?”',
      '“Let’s trace what changes after each turn.”',
      '“Now I can explain why it stops.”',
    ],
    resource: 'learning-coding-online',
  },
] as const;

@Component({
  selector: 'sfu-learning-journey',
  standalone: true,
  imports: [RouterLink, UiIcon],
  templateUrl: './learning-journey.html',
  styleUrl: './learning-journey.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LearningJourney {
  protected readonly releases = inject(ReleaseState);
  protected readonly lessons = LESSONS;
  protected readonly stages = [
    {
      label: 'Ask a question',
      description: 'Start with the part you’re stuck on. Your teacher helps you find a way in.',
      context: 'Your question sets the direction.',
      next: 'Work through it',
    },
    {
      label: 'Work together',
      description: 'Draw it, say it, test it. Your teacher can explain it a different way.',
      context: 'Video, whiteboard and conversation.',
      next: 'See the next step',
    },
    {
      label: 'Keep going',
      description: 'Keep your notes, try another example and bring back your next question.',
      context: 'Your learning stays connected.',
      next: 'Try another question',
    },
  ] as const;
  protected readonly lessonIndex = signal(0);
  protected readonly stage = signal(0);
  protected readonly lesson = computed(() => this.lessons[this.lessonIndex()] ?? this.lessons[0]);
  protected readonly currentStage = computed(() => this.stages[this.stage()] ?? this.stages[0]);
  protected readonly sceneKeys = computed(() => [`${this.lesson().id}-${this.stage()}`]);

  protected chooseLesson(index: number): void {
    this.lessonIndex.set(index);
    this.stage.set(0);
  }

  protected next(): void {
    this.stage.update(stage => (stage + 1) % this.stages.length);
  }
}
