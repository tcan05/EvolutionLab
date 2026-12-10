import { clamp } from './geometry.ts';
import type { SeededRng } from './prng.ts';
import {
  NN_HIDDEN_COUNT,
  NN_INPUT_COUNT,
  NN_OUTPUT_COUNT,
  NN_WEIGHT_COUNT,
  type DietType,
} from './types.ts';

function sigmoid(z: number): number {
  if (z >= 40) return 1;
  if (z <= -40) return 0;
  return 1 / (1 + Math.exp(-z));
}

function addInHidden(weights: Float32Array, hiddenIdx: number, inputIdx: number, delta: number): void {
  const idx = hiddenIdx * (NN_INPUT_COUNT + 1) + inputIdx;
  weights[idx] = clamp(weights[idx] + delta, -4, 4);
}

function addHiddenOut(weights: Float32Array, outIdx: number, hiddenIdx: number, delta: number): void {
  const outBase = NN_HIDDEN_COUNT * (NN_INPUT_COUNT + 1);
  const idx = outBase + outIdx * (NN_HIDDEN_COUNT + 1) + hiddenIdx;
  weights[idx] = clamp(weights[idx] + delta, -4, 4);
}

function addOutBias(weights: Float32Array, outIdx: number, delta: number): void {
  const outBase = NN_HIDDEN_COUNT * (NN_INPUT_COUNT + 1);
  const idx = outBase + outIdx * (NN_HIDDEN_COUNT + 1) + NN_HIDDEN_COUNT;
  weights[idx] = clamp(weights[idx] + delta, -4, 4);
}

export function createRandomWeights(rng: SeededRng): Float32Array {
  const weights = new Float32Array(NN_WEIGHT_COUNT);
  const scale = 0.55;
  for (let i = 0; i < NN_WEIGHT_COUNT; i++) {
    weights[i] = clamp(rng.nextGaussian() * scale, -4, 4);
  }
  return weights;
}

/**
 * Creates Gen-0 weights with gentle, mutable survival/hunting priors layered over random weights
 * so initial predators and grazers orient purposefully while remaining free to evolve.
 */
export function createInitialWeights(rng: SeededRng, diet: DietType): Float32Array {
  const weights = createRandomWeights(rng);
  const wallTurnSign = rng.next() < 0.5 ? 1 : -1;

  if (diet === 'carnivore') {
    // hidden[2]: steer toward prey lead angle (input 4) -> output 0 (turn)
    addInHidden(weights, 2, 4, 1.5);
    addHiddenOut(weights, 0, 2, 1.4);

    // hidden[3]: accelerate & lunge when prey is close/vulnerable (inputs 5, 6)
    addInHidden(weights, 3, 5, 1.4);
    addInHidden(weights, 3, 6, 0.6);
    addHiddenOut(weights, 1, 3, 1.2);
    addHiddenOut(weights, 3, 3, 1.5);

    // hidden[4]: steer toward visible carrion (input 0) -> output 0 (turn)
    // hidden[6]: accelerate toward visible carrion (input 1) -> output 1 (thrust)
    addInHidden(weights, 4, 0, 1.2);
    addHiddenOut(weights, 0, 4, 1.0);
    addInHidden(weights, 6, 1, 0.9);
    addHiddenOut(weights, 1, 6, 0.8);

    // hidden[5]: avoid getting pinned against walls/obstacles (input 9)
    addInHidden(weights, 5, 9, 1.6);
    addHiddenOut(weights, 0, 5, 1.1 * wallTurnSign);

    addOutBias(weights, 1, 0.35);
    addOutBias(weights, 2, 0.2);
    addOutBias(weights, 3, -0.7);
  } else {
    // hidden[2]: steer toward plant food (input 0) -> output 0 (turn)
    addInHidden(weights, 2, 0, 1.3);
    addHiddenOut(weights, 0, 2, 1.2);

    // hidden[3]: steer away from predators (input 2) -> output 0 (turn)
    // hidden[5]: burst lunge when threatened (input 3) -> output 3 (lunge)
    addInHidden(weights, 3, 2, -1.4);
    addHiddenOut(weights, 0, 3, 1.2);
    addInHidden(weights, 5, 3, 1.3);
    addHiddenOut(weights, 3, 5, 1.3);

    // hidden[4]: steer clear of walls (input 9)
    addInHidden(weights, 4, 9, 1.3);
    addHiddenOut(weights, 0, 4, 0.9 * wallTurnSign);

    addOutBias(weights, 1, 0.2);
    addOutBias(weights, 3, -0.8);
  }

  return weights;
}

/**
 * Evaluates the 12 -> 12 (tanh) -> 4 feed-forward network in place using caller scratch buffers.
 * outputs[0] = turnRate [-1, 1], outputs[1] = thrust [0, 1],
 * outputs[2] = reproduceImpulse [0, 1], outputs[3] = lungeImpulse [0, 1].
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
