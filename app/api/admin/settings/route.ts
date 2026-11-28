import { isAdmin, unauthorized } from "@/lib/admin";
import { DEFAULT_SETTINGS, saveSettings, type Settings } from "@/lib/store";

const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const str = (v: unknown, max: number, fallback: string) => (typeof v === "string" ? v.slice(0, max) : fallback);

/** 챗봇 규칙 · 이용 제한 저장 */
export async function PUT(req: Request) {
  if (!isAdmin(req)) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as Partial<Settings>;
  const r = body.rules ?? DEFAULT_SETTINGS.rules;
  const l = body.limits ?? DEFAULT_SETTINGS.limits;
  const d = DEFAULT_SETTINGS;
  const settings: Settings = {
    rules: {
      notFoundMessage: str(r.notFoundMessage, 200, d.rules.notFoundMessage).trim() || d.rules.notFoundMessage,
      greeting: str(r.greeting, 500, d.rules.greeting).trim() || d.rules.greeting,
      extraRules: str(r.extraRules, 3000, ""),
      excludeBugFixes: r.excludeBugFixes !== false,
      maxImages: clampInt(r.maxImages, 0, 20, d.rules.maxImages),
    },
    limits: {
      dailyPerUser: clampInt(l.dailyPerUser, 0, 10000, d.limits.dailyPerUser),
      perMinutePerUser: clampInt(l.perMinutePerUser, 0, 600, d.limits.perMinutePerUser),
      maxQuestionLength: clampInt(l.maxQuestionLength, 20, 4000, d.limits.maxQuestionLength),
      blockedNames: Array.isArray(l.blockedNames)
        ? l.blockedNames.map((n) => String(n).trim().slice(0, 30)).filter(Boolean).slice(0, 200)
        : [],
      allowAutoDiscovery: l.allowAutoDiscovery !== false,
      limitMessage: str(l.limitMessage, 200, d.limits.limitMessage).trim() || d.limits.limitMessage,
    },
  };
  await saveSettings(settings);
  return Response.json({ ok: true, settings });
}
