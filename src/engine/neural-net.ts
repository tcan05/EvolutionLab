import type { SeededRng } from './prng.ts';
import { NN_HIDDEN_COUNT, NN_INPUT_COUNT, NN_OUTPUT_COUNT, NN_WEIGHT_COUNT } from './types.ts';

function sigmoid(z: number): number {
  if (z >= 40) return 1;
  if (z <= -40) return 0;
  return 1 / (1 + Math.exp(-z));
}

export function createRandomWeights(rng: SeededRng): Float32Array {
  const weights = new Float32Array(NN_WEIGHT_COUNT);
  const scale = 0.7;
  for (let i = 0; i < NN_WEIGHT_COUNT; i++) {
    weights[i] = rng.nextGaussian() * scale;
  }
  return weights;
}

/**
 * Evaluates the 8 -> 8 (tanh) -> 3 feed-forward network in place using caller scratch buffers.
 * outputs[0] = turnRate [-1, 1], outputs[1] = thrust [0, 1], outputs[2] = reproduceImpulse [0, 1].
 */
export function forwardPass(
  inputs: Float32Array,
  weights: Float32Array,
  hiddenScratch: Float32Array,
  outputs: Float32Array,
  weightOffset = 0,
): void {
  let offset = weightOffset;

  for (let h = 0; h < NN_HIDDEN_COUNT; h++) {
    let sum = 0;
    for (let i = 0; i < NN_INPUT_COUNT; i++) {
      sum += inputs[i] * weights[offset++];
    }
    sum += weights[offset++]; // hidden bias
    hiddenScratch[h] = Math.tanh(sum);
  }

  let out0 = 0;
  for (let h = 0; h < NN_HIDDEN_COUNT; h++) {
    out0 += hiddenScratch[h] * weights[offset++];
  }
  out0 += weights[offset++];
  outputs[0] = Math.tanh(out0);

  for (let o = 1; o < NN_OUTPUT_COUNT; o++) {
    let sum = 0;
    for (let h = 0; h < NN_HIDDEN_COUNT; h++) {
      sum += hiddenScratch[h] * weights[offset++];
    }
    sum += weights[offset++];
    outputs[o] = sigmoid(sum);
  }
}
