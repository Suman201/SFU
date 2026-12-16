import type { Gauge } from 'prom-client';

// Quality samples may still arrive after a remote disconnect. Expire those
// orphan samples even when the room owner disappears without a close event.
const SAMPLE_TTL_MS = 5 * 60_000;
interface Sample { gauge: Gauge; labels: string[]; seenAt: number }
type Owners = Map<string, Map<string, Sample>>;

export class ClassroomQualitySeries {
  private readonly gaugeIds = new Map<Gauge, number>();
  private readonly rooms = new Map<string, Owners>();

  set(owner: { roomId: string; participantId?: string }, gauge: Gauge, value: number, ...labels: string[]) {
    const { roomId, participantId = '' } = owner;
    gauge.labels(...labels).set(value);
    let participants = this.rooms.get(roomId);
    if (!participants) this.rooms.set(roomId, participants = new Map());
    let samples = participants.get(participantId);
    if (!samples) participants.set(participantId, samples = new Map());
    if (!this.gaugeIds.has(gauge)) this.gaugeIds.set(gauge, this.gaugeIds.size);
    const key = JSON.stringify([this.gaugeIds.get(gauge), ...labels]);
    const existing = samples.get(key);
    if (existing) existing.seenAt = Date.now();
    else samples.set(key, { gauge, labels, seenAt: Date.now() });
  }

  removeParticipant(roomId: string, participantId: string) {
    const participants = this.rooms.get(roomId);
    const samples = participants?.get(participantId);
    if (!samples || !participants) return;
    for (const sample of samples.values()) sample.gauge.remove(...sample.labels);
    participants.delete(participantId);
    if (!participants.size) this.rooms.delete(roomId);
  }

  removeRoom(roomId: string) {
    const participants = this.rooms.get(roomId);
    if (participants) for (const id of participants.keys()) this.removeParticipant(roomId, id);
  }

  prune(now = Date.now()) {
    for (const [roomId, participants] of this.rooms) {
      for (const [id, samples] of participants) {
        for (const [key, sample] of samples) {
          if (now - sample.seenAt < SAMPLE_TTL_MS) continue;
          sample.gauge.remove(...sample.labels);
          samples.delete(key);
        }
        if (!samples.size) participants.delete(id);
      }
      if (!participants.size) this.rooms.delete(roomId);
    }
  }
}
