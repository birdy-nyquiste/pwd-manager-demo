import { toNextJsHandler } from "better-auth/next-js";
import { auth, ready } from "@/lib/server/auth";

const handler = toNextJsHandler(auth);

export async function GET(req: Request) {
  await ready();
  return handler.GET(req);
}

export async function POST(req: Request) {
  await ready();
  return handler.POST(req);
}
