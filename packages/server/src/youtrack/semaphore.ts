// Async semaphore for limiting concurrent operations

export class Semaphore {
  private running = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly capacity: number) {}

  acquire(): Promise<void> {
    if (this.running < this.capacity) {
      this.running++;
      return Promise.resolve();
    }
    return new Promise<void>(resolve => this.queue.push(resolve));
  }

  release(): void {
    const next = this.queue.shift();
    if (next) {
      // Hand the slot directly to the next waiter — running count stays the same.
      next();
    } else {
      this.running--;
    }
  }

  get activeCount(): number {
    return this.running;
  }

  get waitingCount(): number {
    return this.queue.length;
  }
}
