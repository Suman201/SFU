export type WhiteboardMemorySaveReason = 'autosave' | 'manual-save' | 'export' | 'restore' | 'session-end';

export interface WhiteboardMemoryPage {
  id: string;
  title: string;
  tags: string[];
  order: number;
  template?: string;
  view?: Record<string, unknown>;
  background?: Record<string, unknown> | null;
  elements: Array<Record<string, unknown>>;
}

export interface WhiteboardMemorySnapshot {
  schemaVersion: 1;
  activePageId?: string;
  pages: WhiteboardMemoryPage[];
}

export interface WhiteboardMemoryPageSummary {
  pageId: string;
  title: string;
  tags: string[];
  order: number;
  elementCount: number;
}

export interface WhiteboardMemorySummary {
  pageCount: number;
  elementCount: number;
  pages: WhiteboardMemoryPageSummary[];
}

export interface WhiteboardMemoryState {
  sessionId: string;
  batchId: string;
  roomId?: string;
  whiteboardChannelId: string;
  schemaVersion: 1;
  snapshotVersion: number;
  lastOperationSeq?: number;
  lastOperationId?: string;
  operationCount?: number;
  compactedThroughSeq?: number;
  snapshot: WhiteboardMemorySnapshot;
  summary: WhiteboardMemorySummary;
  latestVersionId?: string;
  createdByUserId?: string;
  updatedByUserId?: string;
  createdAt: string;
  updatedAt: string;
}

/** Tokens of the board state used to prepare a replacement snapshot. */
export interface WhiteboardMemoryWritePrecondition {
  /** Use zero when the board has no persisted snapshot yet. */
  expectedSnapshotVersion?: number;
  /** Last realtime operation included in the snapshot, or zero for a new board. */
  expectedLastOperationSeq?: number;
}

export interface SaveWhiteboardMemoryRequest extends WhiteboardMemoryWritePrecondition {
  batchId?: string;
  snapshot: WhiteboardMemorySnapshot;
  reason?: WhiteboardMemorySaveReason;
  createVersion?: boolean;
}

export interface CreateWhiteboardMemoryCheckpointRequest extends WhiteboardMemoryWritePrecondition {
  batchId?: string;
  snapshot: WhiteboardMemorySnapshot;
  reason?: Extract<WhiteboardMemorySaveReason, 'manual-save' | 'export' | 'session-end'>;
}

export interface WhiteboardMemoryVersion {
  versionId: string;
  sessionId: string;
  batchId: string;
  createdAt: string;
  createdByUserId?: string;
  reason: WhiteboardMemorySaveReason;
  snapshotVersion: number;
  summary: WhiteboardMemorySummary;
}

export interface WhiteboardMemoryVersionListResponse {
  versions: WhiteboardMemoryVersion[];
}

export interface RestoreWhiteboardMemoryVersionRequest extends WhiteboardMemoryWritePrecondition {
  batchId?: string;
}

export interface RestorePreviousWhiteboardMemoryRequest extends WhiteboardMemoryWritePrecondition {
  batchId?: string;
  sourceSessionId: string;
}

export interface PreviousWhiteboardMemorySummary {
  sessionId: string;
  batchId: string;
  title?: string;
  sessionNumber?: number;
  scheduledAt?: string;
  updatedAt: string;
  snapshotVersion: number;
  summary: WhiteboardMemorySummary;
}

export interface PreviousWhiteboardMemoryListResponse {
  boards: PreviousWhiteboardMemorySummary[];
}

export interface WhiteboardMemoryPageSearchResult {
  sessionId: string;
  batchId: string;
  pageId: string;
  title: string;
  tags: string[];
  order: number;
  updatedAt: string;
}

export interface WhiteboardMemoryPageSearchResponse {
  results: WhiteboardMemoryPageSearchResult[];
}

export interface WhiteboardParticipation {
  contributors: Array<{ name: string; edits: number; strokes: number; slides: number; lastEdit: string }>;
  edits: number;
}

// Search only the visible fields. Never stringify a whole element (binary assets, IDs, etc.).
export function whiteboardTextLines(value: unknown): Array<{ text: string; formula?: boolean }> {
  if (!value || typeof value !== 'object') return [];
  const item = value as Record<string, unknown>;
  const entries = (raw: unknown): unknown[] => Array.isArray(raw) ? raw : [];
  const field = (obj: unknown, key: string) => obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : undefined;
  const strings = (items: unknown[]) => items.filter((text): text is string => typeof text === 'string' && !!text.trim());
  switch (item.type) {
    case 'equation': return strings([item.raw]).map(text => ({ text, formula: true }));
    case 'graph': return [
      ...strings([item.title, ...entries(item.labels).map(label => field(label, 'text'))]).map(text => ({ text })),
      ...strings([...entries(item.functions).map(fn => field(fn, 'expression')), item.inequality,
        field(item.polar, 'expression'), field(item.parametric, 'xExpression'), field(item.parametric, 'yExpression')])
        .map(text => ({ text, formula: true }))
    ];
    case 'text': case 'shape': return strings([item.text]).flatMap(text => text.split(/\r?\n/).map(line => ({ text: line })));
    case 'geometry': return strings([item.label]).map(text => ({ text }));
    case 'diagram': return strings(entries(item.labels)).map(text => ({ text }));
    case 'matrix': case 'table': return entries(item.cells).map(row => ({ text: strings(entries(row)).join(' · ') }));
    default: return [];
  }
}

export function normalizeWhiteboardSearch(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase().replace(/−/g, '-').replace(/\s+/gu, ' ').replace(/\s*([=+\-*/^<>≤≥])\s*/g, '$1');
}

export function matchingWhiteboardLine(page: { title: string; tags?: string[]; elements: unknown[]; background?: unknown }, term: string): string | undefined {
  const fileName = (obj: unknown) => obj && typeof obj === 'object' && 'fileName' in obj ? obj.fileName : undefined;
  const matches = (text: unknown): text is string => typeof text === 'string' && normalizeWhiteboardSearch(text).includes(term);
  const metadata = [page.title, ...(page.tags ?? []), fileName(page.background)].find(matches);
  if (metadata !== undefined) return metadata;
  for (const item of page.elements) {
    if (item && typeof item === 'object' && 'type' in item && item.type === 'file') {
      const file = fileName(item);
      if (matches(file)) return file;
    }
    const match = whiteboardTextLines(item).find(line => matches(line.text));
    if (match) return match.text;
  }
  return undefined;
}

/** Personal answers are scoped to one student and the teacher of the current session. */
export interface PracticeBoardSummary {
  studentId: string;
  name: string;
  revision: number;
  updatedAt: string;
  elements: number;
}

export interface PracticeBoardState extends PracticeBoardSummary {
  snapshot: WhiteboardMemorySnapshot;
}

export interface BoardReplayBatch {
  after: number;
  through: number;
  initial?: WhiteboardMemorySnapshot;
  steps: Array<{ seq: number; command: import('./whiteboard').WhiteboardCommand }>;
}

export interface LessonResource {
  id: string;
  title: string;
  pages: number;
  updatedAt: string;
}

export interface LessonQuestion { question: string; answer: string }

export interface LessonDraft {
  source: 'model' | 'local';
  steps: string[];
  check?: { result: 'correct' | 'incorrect' | 'unknown' | 'solved'; detail: string };
  questions: LessonQuestion[];
}

export interface ClassQuiz {
  id: string;
  open: boolean;
  questions: string[];
  key?: string[];
  responses?: Array<{ name: string; answers: string[] }>;
  submitted?: string[];
}

export interface BoardGroups {
  round: string;
  groups: Array<{ id: string; name: string; size: number }>;
}

export interface GroupSheet {
  revision: number;
  snapshot?: WhiteboardMemorySnapshot;
}
