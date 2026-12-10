import { describe, expect, it } from 'vitest';
import { formatTelemetryCsv, formatTelemetryJson } from '../telemetry-export.ts';
import { createDefaultConfig, type CladeNode, type TelemetrySample } from '../../engine/index.ts';

function makeSample(tick: number): TelemetrySample {
  const mk = (mean: number, stdDev: number) => ({
    min: mean - stdDev,
    max: mean + stdDev,
    mean,
    stdDev,
    bins: [1, 2, 1],
  });
  return {
    tick,
    totalAgents: 24,
    herbivoreCount: 20,
    carnivoreCount: 4,
    foodCount: 150,
    birthsSinceLastSample: 3,
    deathsSinceLastSample: 1,
    meanGeneration: 2.5,
    activeCladeCount: 4,
    traits: {
      speed: mk(110, 14),
      size: mk(10, 2.1),
      visionRange: mk(140, 22),
      energyEfficiency: mk(0.55, 0.12),
      mutationRate: mk(0.1, 0.02),
      mutationStrength: mk(0.1, 0.03),
    },
  };
}

describe('telemetry-export', () => {
  it('formats analysis-ready CSV with exact header and tabular rows', () => {
    const csv = formatTelemetryCsv([makeSample(0), makeSample(30)]);
    const lines = csv.trim().split('\n');

    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      'tick,totalAgents,herbivoreCount,carnivoreCount,foodCount,births,deaths,meanGeneration,activeClades,speed_mean,speed_std,size_mean,size_std,vision_mean,vision_std,efficiency_mean,efficiency_std',
    );
    expect(lines[1]).toContain('0,24,20,4,150,3,1,2.500,4,110.000,14.000,10.000,2.100,140.000,22.000,0.5500,0.1200');
  });

  it('formats structured JSON report including config, events, phylogeny, and telemetry', () => {
    const clades: CladeNode[] = [
      {
        id: 1,
        parentId: null,
        diet: 'herbivore',
        birthTick: 0,
        foundingGeneration: 0,
        extinctionTick: null,
        currentPopulation: 20,
        peakPopulation: 22,
        totalBorn: 25,
        divergenceReason: 'root',
        divergenceDistance: 0,
        founderTraits: {
          speed: 100,
          size: 10,
          visionRange: 130,
          energyEfficiency: 0.5,
          mutationRate: 0.1,
          mutationStrength: 0.1,
        },
      },
    ];
    const json = formatTelemetryJson({
      config: createDefaultConfig(),
      exportedAtTick: 30,
      events: [{ tick: 15, kind: 'famine', label: 'Famine' }],
      phylogeny: clades,
      telemetry: [makeSample(0), makeSample(30)],
    });

    const parsed = JSON.parse(json);
    expect(parsed.exportedAtTick).toBe(30);
    expect(parsed.events).toHaveLength(1);
    expect(parsed.phylogeny).toHaveLength(1);
    expect(parsed.telemetry).toHaveLength(2);
    expect(parsed.config.seed).toBe(42);
  });
});
