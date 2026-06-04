// Circuit breaker for YouTrack API requests
// States: Closed (normal) → Open (failing fast) → Half-Open (probing)

export const enum CircuitState {
  Closed = "CLOSED",
  Open = "OPEN",
  HalfOpen = "HALF_OPEN",
}

export interface CircuitBreakerOptions {
  /** Failures in a rolling window before opening. Default: 5 */
  failureThreshold?: number;
  /** Successes in half-open state required to close. Default: 2 */
  successThreshold?: number;
  /** Time (ms) to stay open before allowing a probe. Default: 30_000 */
  resetTimeout?: number;
}

export class CircuitBreaker {
  private state: CircuitState = CircuitState.Closed;
  private failureCount = 0;
  private successCount = 0;
  private openedAt = 0;

  private readonly failureThreshold: number;
  private readonly successThreshold: number;
  private readonly resetTimeout: number;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.successThreshold = options.successThreshold ?? 2;
    this.resetTimeout = options.resetTimeout ?? 30_000;
  }

  get currentState(): CircuitState {
    return this.state;
  }

  isOpen(): boolean {
    if (this.state === CircuitState.Open) {
      if (Date.now() - this.openedAt >= this.resetTimeout) {
        this.state = CircuitState.HalfOpen;
        this.successCount = 0;
        return false;
      }
      return true;
    }
    return false;
  }

  recordSuccess(): void {
    if (this.state === CircuitState.HalfOpen) {
      this.successCount++;
      if (this.successCount >= this.successThreshold) {
        this.reset();
      }
    } else {
      this.failureCount = 0;
    }
  }

  recordFailure(): void {
    this.failureCount++;
    if (this.failureCount >= this.failureThreshold || this.state === CircuitState.HalfOpen) {
      this.trip();
    }
  }

  private trip(): void {
    this.state = CircuitState.Open;
    this.openedAt = Date.now();
    this.successCount = 0;
  }

  private reset(): void {
    this.state = CircuitState.Closed;
    this.failureCount = 0;
    this.successCount = 0;
  }
}
