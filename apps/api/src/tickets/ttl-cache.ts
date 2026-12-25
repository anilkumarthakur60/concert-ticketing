interface Entry {
  value: Promise<unknown>;
  expiresAt: number;
}

export class TtlCache {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly ttlMs: number) {}

  // Stores the promise, not the result, so simultaneous misses share one load.
  get<T>(key: string, load: () => Promise<T>): Promise<T> {
    const cached = this.entries.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value as Promise<T>;

    const value = load();
    const entry = { value, expiresAt: Date.now() + this.ttlMs };
    this.entries.set(key, entry);
    value.catch(() => {
      if (this.entries.get(key) === entry) this.entries.delete(key);
    });
    return value;
  }

  clear(): void {
    this.entries.clear();
  }
}
