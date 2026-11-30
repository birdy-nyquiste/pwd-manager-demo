import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { SuggestBody } from "@/lib/server/schemas";
import { checkOrigin, error, json, rateLimit, requireUser } from "@/lib/server/security";
import { DIMENSION_BY_ID, valueIds } from "@/lib/tags";

// Only the account name, its website domain, and the user's home country
// reach this route. Passwords, login IDs, numbers and notes never leave the
// browser in readable form.

const enumOf = (dim: "service" | "risk" | "money" | "region") => z.enum(valueIds(dim) as [string, ...string[]]);

const SuggestionSchema = z.object({
  service: enumOf("service"),
  risk: enumOf("risk"),
  money: z.array(enumOf("money")),
  region: enumOf("region"),
});

function describe(dim: "service" | "risk" | "money" | "region") {
  const d = DIMENSION_BY_ID[dim];
  const vals = d.values.map((v) => `  - ${v.id}: ${v.label.en}${v.hint ? ` (${v.hint.en})` : ""}`).join("\n");
  return `${dim} — ${d.question.en} (${d.select === "one" ? "pick exactly one" : "pick one or more"})\n${vals}`;
}

const SYSTEM = `You tag online accounts for a personal password manager. Given only a service's name and website domain, pick the best tag in each dimension.

${describe("service")}

${describe("risk")}
  Use root only for services that can reset other accounts: primary email, phone carrier, Apple ID / Google account, password managers, and super-apps people use to log in elsewhere (e.g. WeChat).

${describe("money")}
  Choose what the service typically allows: stored balance or assets, a saved card, or a subscription. Use "none" alone when none apply.

${describe("region")}
  domestic means the service is primarily operated in the user's home country.

If the service is unknown, infer from the name and domain. Never refuse; always return your best guess.`;

export async function POST(req: NextRequest) {
  const bad = checkOrigin(req);
  if (bad) return bad;
  const u = await requireUser();
  if ("status" in u) return u;
  if (!(await rateLimit(`ai:user:${u.userId}`, 50, 24 * 60 * 60_000))) return error("Daily AI suggestion limit reached", 429);
  if (!(await rateLimit("ai:global", 500, 60 * 60_000))) return error("AI is busy, try again later", 429);

  const parsed = SuggestBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error("Invalid request", 400);
  if (!process.env.ANTHROPIC_API_KEY) return error("AI tagging is not configured", 503);

  const { name, domain, homeCountry } = parsed.data;
  const client = new Anthropic();
  try {
    const response = await client.messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 1024,
      output_config: { effort: "low", format: zodOutputFormat(SuggestionSchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          // Values are passed as data inside tags, not as instructions.
          content: `<service_name>${name}</service_name>\n<domain>${domain || "(none)"}</domain>\n<home_country>${homeCountry}</home_country>`,
        },
      ],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return error("No suggestion", 502);
    const s = response.parsed_output;
    let money = Array.from(new Set(s.money));
    if (money.length > 1) money = money.filter((m) => m !== "none");
    return json({ suggestion: { service: [s.service], risk: [s.risk], money, region: [s.region] } });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return error("AI is busy, try again", 429);
    if (e instanceof Anthropic.AuthenticationError) return error("AI key is invalid", 503);
    console.error("suggest-tags failed", e instanceof Error ? e.message : e);
    return error("AI suggestion failed", 502);
  }
}
