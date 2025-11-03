export function assertEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

export function safeJSON<T>(fn: () => Promise<T>) {
  return async (req: any, res: any) => {
    try {
      const data = await fn();
      res.json({ ok: true, data });
    } catch (e: any) {
      res.status(500).json({ ok: false, error: e.message || String(e) });
    }
  };
}
