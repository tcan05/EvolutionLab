import {
  NN_HIDDEN_COUNT,
  NN_INPUT_COUNT,
  NN_OUTPUT_COUNT,
  type BrainActivations,
  type DietType,
} from '../../engine/index.ts';

interface BrainDiagramProps {
  diet: DietType;
  weights: Float32Array;
  activations: BrainActivations | null;
}

const HERBIVORE_INPUT_LABELS = [
  'Food ∠',
  'Food d',
  'Pred ∠',
  'Pred d',
  'Peer ∠',
  'Peer d',
  'RelSz',
  'Energy',
  'Temp',
  'Wall',
  'Mem A',
  'Mem B',
];

const CARNIVORE_INPUT_LABELS = [
  'Carr ∠',
  'Carr d',
  'Rival ∠',
  'Rival d',
  'Prey ∠',
  'Prey d',
  'Edge',
  'Energy',
  'Temp',
  'Wall',
  'Mem A',
  'Mem B',
];

const OUTPUT_LABELS = ['Turn', 'Thrust', 'Reprod', 'Lunge'];

const INPUT_X = 64;
const HIDDEN_X = 148;
const OUTPUT_X = 222;
const WEIGHT_THRESHOLD = 0.22;

function inputY(i: number): number {
  return 13 + i * 17;
}

function hiddenY(h: number): number {
  return 13 + h * 17;
}

function outputY(o: number): number {
  return 34 + o * 48;
}

function nodeColor(act: number): string {
  const mag = Math.min(1, Math.abs(act));
  if (mag < 0.05) return 'rgba(148, 163, 184, 0.25)';
  return act >= 0
    ? `rgba(56, 211, 153, ${(0.28 + mag * 0.72).toFixed(2)})`
    : `rgba(248, 113, 113, ${(0.28 + mag * 0.72).toFixed(2)})`;
}

function edgeColor(weight: number, srcAct: number): string {
  const wNorm = Math.min(1, Math.abs(weight) / 2.2);
  const aNorm = 0.35 + 0.65 * Math.min(1, Math.abs(srcAct));
  const alpha = (0.1 + 0.62 * wNorm * aNorm).toFixed(2);
  return weight >= 0 ? `rgba(56, 211, 153, ${alpha})` : `rgba(248, 113, 113, ${alpha})`;
}

export function BrainDiagram({ diet, weights, activations }: BrainDiagramProps) {
  const inputs = activations?.inputs;
  const hidden = activations?.hidden;
  const outputs = activations?.outputs;
  const inputLabels = diet === 'carnivore' ? CARNIVORE_INPUT_LABELS : HERBIVORE_INPUT_LABELS;

  const edges: Array<{
    key: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    stroke: string;
    width: number;
  }> = [];

  for (let h = 0; h < NN_HIDDEN_COUNT; h++) {
    const base = h * (NN_INPUT_COUNT + 1);
    const y2 = hiddenY(h);
    for (let i = 0; i < NN_INPUT_COUNT; i++) {
      const w = weights[base + i];
      if (Math.abs(w) < WEIGHT_THRESHOLD) continue;
      edges.push({
        key: `ih-${i}-${h}`,
        x1: INPUT_X,
        y1: inputY(i),
        x2: HIDDEN_X,
        y2,
        stroke: edgeColor(w, inputs ? inputs[i] : 0.4),
        width: 0.65 + Math.min(1.5, Math.abs(w) * 0.6),
      });
    }
  }

  const outOffset = NN_HIDDEN_COUNT * (NN_INPUT_COUNT + 1);
  for (let o = 0; o < NN_OUTPUT_COUNT; o++) {
    const base = outOffset + o * (NN_HIDDEN_COUNT + 1);
    const y2 = outputY(o);
    for (let h = 0; h < NN_HIDDEN_COUNT; h++) {
      const w = weights[base + h];
      if (Math.abs(w) < WEIGHT_THRESHOLD) continue;
      edges.push({
        key: `ho-${h}-${o}`,
        x1: HIDDEN_X,
        y1: hiddenY(h),
        x2: OUTPUT_X,
        y2,
        stroke: edgeColor(w, hidden ? hidden[h] : 0.4),
        width: 0.65 + Math.min(1.5, Math.abs(w) * 0.6),
      });
    }
  }

  return (
    <svg
      viewBox="0 0 278 214"
      role="img"
      aria-label="Live neural network topology and node activations"
      className="w-full h-auto select-none rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/75"
    >
      <g>
        {edges.map((e) => (
          <line
            key={e.key}
            x1={e.x1}
            y1={e.y1}
            x2={e.x2}
            y2={e.y2}
            stroke={e.stroke}
            strokeWidth={e.width}
          />
        ))}
      </g>

      <g>
        {inputLabels.map((label, i) => {
          const y = inputY(i);
          const act = inputs ? inputs[i] : 0;
          return (
            <g key={label}>
              <text
                x={INPUT_X - 9}
                y={y + 3}
                textAnchor="end"
                fill="var(--text-muted)"
                className="evo-mono"
                fontSize="8"
              >
                {label}
              </text>
              <circle
                cx={INPUT_X}
                cy={y}
                r={3.8}
                fill={nodeColor(act)}
                stroke="var(--border-strong)"
                strokeWidth="1"
              />
            </g>
          );
        })}
      </g>

      <g>
        {Array.from({ length: NN_HIDDEN_COUNT }, (_, h) => {
          const y = hiddenY(h);
          const act = hidden ? hidden[h] : 0;
          return (
            <circle
              key={`h-${h}`}
              cx={HIDDEN_X}
              cy={y}
              r={4}
              fill={nodeColor(act)}
              stroke="var(--border-strong)"
              strokeWidth="1"
            />
          );
        })}
      </g>

      <g>
        {OUTPUT_LABELS.map((label, o) => {
          const y = outputY(o);
          const act = outputs ? outputs[o] : 0;
          return (
            <g key={label}>
              <circle
                cx={OUTPUT_X}
                cy={y}
                r={5}
                fill={nodeColor(act)}
                stroke="var(--accent-text)"
                strokeWidth="1.1"
              />
              <text
                x={OUTPUT_X + 10}
                y={y + 3}
                textAnchor="start"
                fill="var(--text-secondary)"
                className="evo-mono"
                fontSize="8.5"
              >
                {label}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
