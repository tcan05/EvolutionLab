/**
 * Fixed-capacity spatial hash grid backed by intrusive Int32Array linked lists
 * so clear, insert, and radius queries execute with zero heap allocations.
 */
export class SpatialHashGrid {
  private readonly cols: number;
  private readonly rows: number;
  private readonly invCellSize: number;
  private readonly cellHeads: Int32Array;
  private readonly nextInCell: Int32Array;

  constructor(width: number, height: number, cellSize: number, maxItems: number) {
    this.cols = Math.max(1, Math.ceil(width / cellSize));
    this.rows = Math.max(1, Math.ceil(height / cellSize));
    this.invCellSize = 1 / cellSize;
    this.cellHeads = new Int32Array(this.cols * this.rows);
    this.nextInCell = new Int32Array(maxItems);
    this.clear();
  }

  clear(): void {
    this.cellHeads.fill(-1);
  }

  insert(index: number, x: number, y: number): void {
    const col = this.clampCol(Math.floor(x * this.invCellSize));
    const row = this.clampRow(Math.floor(y * this.invCellSize));
    const cell = row * this.cols + col;
    this.nextInCell[index] = this.cellHeads[cell];
    this.cellHeads[cell] = index;
  }

  queryRadiusInto(
    cx: number,
    cy: number,
    radius: number,
    xs: Float32Array,
    ys: Float32Array,
    out: Int32Array,
  ): number {
    const minCol = this.clampCol(Math.floor((cx - radius) * this.invCellSize));
    const maxCol = this.clampCol(Math.floor((cx + radius) * this.invCellSize));
    const minRow = this.clampRow(Math.floor((cy - radius) * this.invCellSize));
    const maxRow = this.clampRow(Math.floor((cy + radius) * this.invCellSize));
    const radiusSq = radius * radius;
    const capacity = out.length;

    let count = 0;
    for (let row = minRow; row <= maxRow; row++) {
      const rowOffset = row * this.cols;
      for (let col = minCol; col <= maxCol; col++) {
        let idx = this.cellHeads[rowOffset + col];
        while (idx !== -1) {
          const dx = xs[idx] - cx;
          const dy = ys[idx] - cy;
          if (dx * dx + dy * dy <= radiusSq) {
            out[count++] = idx;
            if (count === capacity) {
              return count;
            }
          }
          idx = this.nextInCell[idx];
        }
      }
    }
    return count;
  }

  private clampCol(col: number): number {
    if (col < 0) return 0;
    if (col >= this.cols) return this.cols - 1;
    return col;
  }

  private clampRow(row: number): number {
    if (row < 0) return 0;
    if (row >= this.rows) return this.rows - 1;
    return row;
  }
}
