import {
  NN_HIDDEN_COUNT,
  NN_INPUT_COUNT,
  NN_OUTPUT_COUNT,
  type BrainActivations,
} from '../../engine/index.ts';

interface BrainDiagramProps {
  weights: Float32Array;
  activations: BrainActivations | null;
}

const INPUT_LABELS = ['Food ∠', 'Food d', 'Pred ∠', 'Pred d', 'Prey ∠', 'Prey d', 'Energy', 'Temp'];
const OUTPUT_LABELS = ['Turn', 'Thrust', 'Reprod'];

const INPUT_X = 62;
const HIDDEN_X = 142;
const OUTPUT_X = 212;
const WEIGHT_THRESHOLD = 0.18;

function inputY(i: number): number {
  return 14 + i * 19.5;
}

function hiddenY(h: number): number {
  return 14 + h * 19.5;
}

function outputY(o: number): number {
  return 38 + o * 45;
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
  const alpha = (0.12 + 0.62 * wNorm * aNorm).toFixed(2);
  return weight >= 0 ? `rgba(56, 211, 153, ${alpha})` : `rgba(248, 113, 113, ${alpha})`;
}

export function BrainDiagram({ weights, activations }: BrainDiagramProps) {
  const inputs = activations?.inputs;
  const hidden = activations?.hidden;
  const outputs = activations?.outputs;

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
        width: 0.7 + Math.min(1.6, Math.abs(w) * 0.65),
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
        width: 0.7 + Math.min(1.6, Math.abs(w) * 0.65),
      });
    }
  }

  return (
    <svg
      viewBox="0 0 264 166"
      role="img"
      aria-label="Live neural network topology and node activations"
      className="w-full h-auto select-none rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/75"
    >
      {/* Synaptic edges */}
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

      {/* Input layer */}
      <g>
        {INPUT_LABELS.map((label, i) => {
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
                fontSize="8.5"
              >
                {label}
              </text>
              <circle
                cx={INPUT_X}
                cy={y}
                r={4.2}
                fill={nodeColor(act)}
                stroke="var(--border-strong)"
                strokeWidth="1"
              />
            </g>
          );
        })}
      </g>

      {/* Hidden layer */}
      <g>
        {Array.from({ length: NN_HIDDEN_COUNT }, (_, h) => {
          const y = hiddenY(h);
          const act = hidden ? hidden[h] : 0;
          return (
            <circle
              key={`h-${h}`}
              cx={HIDDEN_X}
              cy={y}
              r={4.4}
              fill={nodeColor(act)}
              stroke="var(--border-strong)"
              strokeWidth="1"
            />
          );
        })}
      </g>

      {/* Output layer */}
      <g>
        {OUTPUT_LABELS.map((label, o) => {
          const y = outputY(o);
          const act = outputs ? outputs[o] : 0;
          return (
            <g key={label}>
              <circle
                cx={OUTPUT_X}
                cy={y}
                r={5.2}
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
