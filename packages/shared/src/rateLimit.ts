export interface RateLimiterOptions {
  minDelayMs: number;
  maxDelayMs: number;
  dailyLimit: number;
  sleep?: (ms: number) => Promise<void>;
}

export class SafetyRateLimiter {
  private count = 0;
  private aborted = false;
  private abortReason = '';
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(private readonly opts: RateLimiterOptions) {
    this.sleepFn = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  get processed(): number {
    return this.count;
  }

  get isAborted(): boolean {
    return this.aborted;
  }

  get reason(): string {
    return this.abortReason;
  }

  abort(reason = 'Đã dừng theo yêu cầu người dùng'): void {
    this.aborted = true;
    this.abortReason = reason;
  }

  reportHttpStatus(status: number): void {
    if (status === 429 || status === 403 || status === 401) {
      this.abort(`Tự động dừng để bảo vệ tài khoản (HTTP ${status} / nghi checkpoint)`);
    }
  }

  async waitNext(): Promise<boolean> {
    if (this.aborted) return false;
    if (this.count >= this.opts.dailyLimit) {
      this.abort(`Đã chạm giới hạn an toàn ${this.opts.dailyLimit} tác vụ/lượt`);
      return false;
    }
    if (this.count > 0) {
      const min = Math.max(0, this.opts.minDelayMs);
      const max = Math.max(min, this.opts.maxDelayMs);
      const delay = min + Math.floor(Math.random() * (max - min + 1));
      await this.sleepFn(delay);
    }
    if (this.aborted) return false;
    this.count++;
    return true;
  }
}
