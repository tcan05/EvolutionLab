import { describe, expect, it } from 'vitest';
import { createRandomWeights, forwardPass } from '../neural-net.ts';
import { SeededRng } from '../prng.ts';
import { NN_HIDDEN_COUNT, NN_INPUT_COUNT, NN_OUTPUT_COUNT, NN_WEIGHT_COUNT } from '../types.ts';

describe('neural-net', () => {
  it('creates deterministic Float32Array weights of exact NN_WEIGHT_COUNT', () => {
    const w1 = createRandomWeights(new SeededRng(7));
    const w2 = createRandomWeights(new SeededRng(7));

    expect(w1).toBeInstanceOf(Float32Array);
    expect(w1.length).toBe(NN_WEIGHT_COUNT);
    expect(Array.from(w1)).toEqual(Array.from(w2));
  });

  it('outputs [0, 0.5, 0.5] when all weights and biases are zero', () => {
    const weights = new Float32Array(NN_WEIGHT_COUNT);
    const inputs = new Float32Array([0.5, 0.8, -0.4, 0.2, 0.1, 0.9, 0.6, -0.3]);
    const hidden = new Float32Array(NN_HIDDEN_COUNT);
    const outputs = new Float32Array(NN_OUTPUT_COUNT);

    forwardPass(inputs, weights, hidden, outputs);

    expect(outputs[0]).toBeCloseTo(0, 6);
    expect(outputs[1]).toBeCloseTo(0.5, 6);
    expect(outputs[2]).toBeCloseTo(0.5, 6);
  });

  it('keeps outputs strictly bounded across extreme inputs and weights', () => {
    const weights = new Float32Array(NN_WEIGHT_COUNT).fill(4);
    const inputs = new Float32Array(NN_INPUT_COUNT).fill(1e6);
    const hidden = new Float32Array(NN_HIDDEN_COUNT);
    const outputs = new Float32Array(NN_OUTPUT_COUNT);

    forwardPass(inputs, weights, hidden, outputs);

    expect(outputs[0]).toBeGreaterThanOrEqual(-1);
    expect(outputs[0]).toBeLessThanOrEqual(1);
    expect(outputs[1]).toBeGreaterThanOrEqual(0);
    expect(outputs[1]).toBeLessThanOrEqual(1);
    expect(outputs[2]).toBeGreaterThanOrEqual(0);
    expect(outputs[2]).toBeLessThanOrEqual(1);

    inputs.fill(-1e6);
    weights.fill(-4);
    forwardPass(inputs, weights, hidden, outputs);

    expect(outputs[0]).toBeGreaterThanOrEqual(-1);
    expect(outputs[0]).toBeLessThanOrEqual(1);
    expect(outputs[1]).toBeGreaterThanOrEqual(0);
    expect(outputs[1]).toBeLessThanOrEqual(1);
    expect(outputs[2]).toBeGreaterThanOrEqual(0);
    expect(outputs[2]).toBeLessThanOrEqual(1);
  });

  it('produces distinct outputs when weights are perturbed', () => {
    const weights = createRandomWeights(new SeededRng(101));
    const inputs = new Float32Array([0.4, 0.7, -0.2, 0.1, 0.0, 0.5, 0.8, 0.1]);
    const hidden = new Float32Array(NN_HIDDEN_COUNT);
    const outBefore = new Float32Array(NN_OUTPUT_COUNT);
    const outAfter = new Float32Array(NN_OUTPUT_COUNT);

    forwardPass(inputs, weights, hidden, outBefore);
    weights[0] += 1.5;
    weights[NN_WEIGHT_COUNT - 1] -= 1.5;
    forwardPass(inputs, weights, hidden, outAfter);

    expect(Array.from(outAfter)).not.toEqual(Array.from(outBefore));
  });
});
