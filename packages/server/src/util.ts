import { HTTP_STATUS } from "./config/index.js";

export function assertEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

export function safeJSON<T>(fn: () => Promise<T>) {
  return async (_req: any, res: any) => {
    try {
      const data = await fn();
      res.json({ ok: true, data });
    } catch (e: any) {
      res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ ok: false, error: e.message || String(e) });
    }
  };
}
