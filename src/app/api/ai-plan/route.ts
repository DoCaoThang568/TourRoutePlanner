import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp, jsonError } from "@/lib/server/http";
import { checkAiRateLimit, getAiServerMode } from "@/lib/server/rate-limit";

const requestSchema = z.object({
  destination: z.string().trim().min(2).max(100),
  days: z.number().int().min(1).max(5),
  style: z.string().trim().min(2).max(160),
  budget: z.enum(["tiết kiệm", "vừa phải", "thoải mái"]).default("vừa phải"),
  startLocation: z.string().trim().max(120).optional(),
});

const aiResponseSchema = z.object({
  title: z.string().min(1),
  cityCenter: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  days: z
    .array(
      z.object({
        label: z.string().min(1),
        startTime: z.string().regex(/^\d{2}:\d{2}$/).default("08:00"),
        stops: z
          .array(
            z.object({
              name: z.string().min(1),
              addressHint: z.string().default(""),
              approxLat: z.number().min(-90).max(90),
              approxLng: z.number().min(-180).max(180),
              stayMinutes: z.number().int().min(15).max(360).default(60),
              estimatedCostVnd: z.number().int().min(0).max(20_000_000).default(0),
              category: z
                .enum(["sightseeing", "food", "hotel", "checkin", "transit", "other"])
                .default("sightseeing"),
              note: z.string().default(""),
            }),
          )
          .min(2)
          .max(10),
      }),
    )
    .min(1)
    .max(5),
});

export async function GET() {
  return NextResponse.json(getAiServerMode(), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return jsonError("Nội dung JSON không hợp lệ.", 400);
  }

  const parsed = requestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return jsonError("Thông tin yêu cầu chưa hợp lệ (điểm đến 2-100 ký tự, 1-5 ngày).", 400);
  }

  const userKey = request.headers.get("x-gemini-api-key")?.trim() || "";
  const serverMode = getAiServerMode();
  let apiKey = userKey;
  let remainingQuota: number | undefined;

  if (!apiKey) {
    if (!serverMode.serverKeyEnabled) {
      return jsonError(
        "Trên bản public hiện yêu cầu bạn nhập Gemini API Key cá nhân (BYOK) vì máy chủ chưa gắn kho rate-limit dùng chung (Upstash Redis). Bạn có thể lấy key miễn phí tại Google AI Studio và dán vào ô bên dưới.",
        403,
        { code: "BYOK_REQUIRED" },
      );
    }
    const rl = await checkAiRateLimit(getClientIp(request));
    if (!rl.allowed) {
      return jsonError(
        `Bạn đã dùng hết 5 lượt tạo lịch trình bằng AI trong giờ này. Vui lòng thử lại sau ${Math.ceil((rl.retryAfterSeconds ?? 60) / 60)} phút hoặc nhập Gemini API Key cá nhân.`,
        429,
        { code: "RATE_LIMITED", retryAfterSeconds: rl.retryAfterSeconds },
      );
    }
    remainingQuota = rl.remaining;
    apiKey = process.env.GEMINI_API_KEY!.trim();
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const { destination, days, style, budget, startLocation } = parsed.data;

  const prompt = [
    `Hãy lập lịch trình du lịch thực tế bằng tiếng Việt cho chuyến đi "${destination}" (${days} ngày).`,
    `Gu du lịch: ${style}. Ngân sách: ${budget}.`,
    startLocation ? `Điểm xuất phát ưu tiên ở đầu ngày 1: ${startLocation}.` : "",
    "Yêu cầu BẮT BUỘC:",
    "- Chỉ đề xuất các địa danh, quán ăn, điểm tham quan CÓ THẬT và nổi tiếng tại đúng khu vực đó (tuyệt đối không bịa tên).",
    "- Mỗi ngày gồm 4 đến 6 địa điểm hợp lý, cung cấp tọa độ xấp xỉ approxLat, approxLng chính xác nhất có thể.",
    "- estimatedCostVnd là chi phí ước tính (VNĐ) hợp lý cho 1 người (0 nếu miễn phí).",
    "- Trả về DUY NHẤT JSON thuần đúng cấu trúc sau (không bọc markdown):",
    `{"title":"...","cityCenter":{"lat":21.0285,"lng":105.8542},"days":[{"label":"Ngày 1","startTime":"08:00","stops":[{"name":"...","addressHint":"...","approxLat":21.0285,"approxLng":105.8542,"stayMinutes":60,"estimatedCostVnd":50000,"category":"sightseeing|food|hotel|checkin|transit|other","note":"..."}]}]}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(45_000),
        cache: "no-store",
      },
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text().catch(() => "");
      if (geminiRes.status === 400 || geminiRes.status === 403) {
        return jsonError(
          "Gemini API Key không hợp lệ hoặc bị giới hạn quyền. Vui lòng kiểm tra lại key.",
          400,
        );
      }
      return jsonError(
        `Gemini API trả về lỗi (${geminiRes.status}). ${errText.slice(0, 140)}`,
        502,
      );
    }

    const raw = (await geminiRes.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = raw.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return jsonError("AI không trả về dữ liệu. Vui lòng thử lại.", 502);
    }

    const cleaned = text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const validated = aiResponseSchema.safeParse(JSON.parse(cleaned));
    if (!validated.success) {
      return jsonError("Dữ liệu AI trả về chưa đúng cấu trúc mong muốn. Vui lòng thử lại.", 502);
    }

    return NextResponse.json(
      {
        plan: validated.data,
        remainingQuota,
        disclaimer: "Địa điểm, tọa độ sơ bộ và chi phí do AI ước tính — hãy xác nhận trước khi đi thực tế.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi gọi AI";
    return jsonError(`Không thể kết nối Gemini API: ${msg}`, 502);
  }
}
