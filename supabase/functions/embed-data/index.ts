import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// data 테이블의 content를 Gemini API로 임베딩해서 embedding 컬럼에 저장한다.
// 호출한 사용자의 토큰으로 DB에 접근하므로 RLS가 그대로 적용된다 (자기 규정만 처리).
// body: { "ids": [1, 2] } 를 주면 해당 규정만, 없으면 보이는 규정 전체를 처리한다.
// 필요한 시크릿: GEMINI_API_KEY

const MODEL = "gemini-embedding-001";
const DIMENSIONS = 768;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function embed(text: string, apiKey: string): Promise<number[]> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        model: `models/${MODEL}`,
        content: { parts: [{ text }] },
        taskType: "RETRIEVAL_DOCUMENT",
        outputDimensionality: DIMENSIONS,
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const values: number[] = (await res.json()).embedding.values;
  // 3072차원보다 줄여 받으면 정규화가 안 되어 있어 직접 정규화한다
  const norm = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0)) || 1;
  return values.map((v) => v / norm);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "GEMINI_API_KEY 시크릿이 설정되지 않았습니다." }, 500);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "로그인이 필요합니다." }, 401);

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );

  let ids: number[] | undefined;
  try {
    const body = await req.json();
    if (Array.isArray(body?.ids)) ids = body.ids.map(Number).filter(Number.isFinite);
  } catch (_) {
    // body 없음 → 전체 처리
  }

  let query = db.from("data").select("id, content").order("id");
  if (ids) query = query.in("id", ids);
  const { data: rows, error } = await query;
  if (error) return json({ error: error.message }, 400);

  const updated: number[] = [];
  const failed: { id: number; error: string }[] = [];

  for (const row of rows ?? []) {
    try {
      const embedding = await embed(row.content, apiKey);
      const { data: saved, error: saveError } = await db
        .from("data")
        .update({ embedding: JSON.stringify(embedding) })
        .eq("id", row.id)
        .select("id");
      if (saveError) failed.push({ id: row.id, error: saveError.message });
      else if (!saved?.length) failed.push({ id: row.id, error: "수정 권한 없음" });
      else updated.push(row.id);
    } catch (e) {
      failed.push({ id: row.id, error: String(e) });
    }
  }

  return json({ updated, failed });
});
