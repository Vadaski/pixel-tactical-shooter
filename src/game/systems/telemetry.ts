import type { MatchEvent, MatchSettings, RoundResult } from "../types";

export interface TimestampedEvent {
  t: number;
  event: MatchEvent;
}

export interface TelemetryReport {
  version: 1;
  settings: MatchSettings;
  startTime: number;
  duration: number;
  result: RoundResult | null;
  score: number;
  rank: string | null;
  events: TimestampedEvent[];
}

export class MatchTelemetry {
  private settings: MatchSettings | null = null;
  private startTime = 0;
  private duration = 0;
  private result: RoundResult | null = null;
  private score = 0;
  private rank: string | null = null;
  private events: TimestampedEvent[] = [];
  private finished = false;

  start(matchSettings: MatchSettings): void {
    this.settings = matchSettings;
    this.startTime = Date.now();
    this.duration = 0;
    this.result = null;
    this.score = 0;
    this.rank = null;
    this.events = [];
    this.finished = false;
  }

  recordEvents(events: MatchEvent[], elapsedSeconds: number): void {
    if (this.finished || !this.settings) return;
    for (const event of events) {
      this.events.push({ t: elapsedSeconds, event });
    }
  }

  finish(result: RoundResult, score: number, rank: string | null): void {
    if (this.finished || !this.settings) return;
    this.result = result;
    this.score = score;
    this.rank = rank;
    this.duration = (Date.now() - this.startTime) / 1000;
    this.finished = true;
  }

  export(): TelemetryReport {
    if (!this.settings) {
      throw new Error("Telemetry not started");
    }
    return {
      version: 1,
      settings: this.settings,
      startTime: this.startTime,
      duration: this.duration,
      result: this.result,
      score: this.score,
      rank: this.rank,
      events: [...this.events],
    };
  }

  toJson(): string {
    return JSON.stringify(this.export());
  }

  get eventCount(): number {
    return this.events.length;
  }

  get isRecording(): boolean {
    return this.settings !== null && !this.finished;
  }
}

let lastReport: TelemetryReport | null = null;

export function storeReport(report: TelemetryReport): void {
  lastReport = report;
}

export function getLastReport(): TelemetryReport | null {
  return lastReport;
}

export async function copyReportToClipboard(): Promise<boolean> {
  const report = lastReport;
  if (!report) return false;
  try {
    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
    return true;
  } catch {
    return false;
  }
}
