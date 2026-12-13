import { getEntry } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const entry = getEntry(id);
  if (!entry) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ entry });
}
