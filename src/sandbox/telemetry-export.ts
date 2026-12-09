import type { CladeNode, SimulationConfig, TelemetrySample } from '../engine/index.ts';

export type TelemetryEventKind =
  | 'famine'
  | 'heat-wave'
  | 'ice-age'
  | 'climate-reset'
  | 'barrier-added'
  | 'barrier-removed';

export interface TelemetryEvent {
  readonly tick: number;
  readonly kind: TelemetryEventKind;
  readonly label: string;
}

export interface TelemetryExportReport {
  readonly config: SimulationConfig;
  readonly exportedAtTick: number;
  readonly events: readonly TelemetryEvent[];
  readonly phylogeny: readonly CladeNode[];
  readonly telemetry: readonly TelemetrySample[];
}

export function formatTelemetryCsv(samples: readonly TelemetrySample[]): string {
  const header =
    'tick,totalAgents,herbivoreCount,carnivoreCount,foodCount,births,deaths,meanGeneration,activeClades,speed_mean,speed_std,size_mean,size_std,vision_mean,vision_std,efficiency_mean,efficiency_std';
  const rows = [header];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    rows.push(
      [
        s.tick,
        s.totalAgents,
        s.herbivoreCount,
        s.carnivoreCount,
        s.foodCount,
        s.birthsSinceLastSample,
        s.deathsSinceLastSample,
        s.meanGeneration.toFixed(3),
        s.activeCladeCount,
        s.traits.speed.mean.toFixed(3),
        s.traits.speed.stdDev.toFixed(3),
        s.traits.size.mean.toFixed(3),
        s.traits.size.stdDev.toFixed(3),
        s.traits.visionRange.mean.toFixed(3),
        s.traits.visionRange.stdDev.toFixed(3),
        s.traits.energyEfficiency.mean.toFixed(4),
        s.traits.energyEfficiency.stdDev.toFixed(4),
      ].join(','),
    );
  }
  return rows.join('\n') + '\n';
}

export function formatTelemetryJson(report: TelemetryExportReport): string {
  return JSON.stringify(report, null, 2);
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
