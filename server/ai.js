import { phaseName } from "../src/domain/catalog.js";

const READ_ONLY_TOOLS = new Set([
  "get_clinical_catalog",
  "list_patients",
  "get_patient",
  "list_notes",
  "get_metrics_summary",
]);

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function resolveChatEndpoint(baseUrl) {
  const clean = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!clean) throw httpError(400, "Chưa cấu hình Base URL.");
  if (/\/chat\/completions$/i.test(clean)) return clean;
  return `${clean}/chat/completions`;
}

export function toOpenAiTools(mcpTools) {
  return (mcpTools || []).map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
    },
  }));
}

function buildSystemPrompt(currentPatient, extraNote = "") {
  const lines = [
    "Bạn là trợ lý AI nhập liệu lâm sàng của phòng khám vật lý trị liệu Evolve.",
    "Nhiệm vụ: hỗ trợ chuyên viên đọc/tạo/chỉnh sửa hồ sơ bệnh nhân, lộ trình phục hồi, lịch buổi/tuần, ghi chú SOAP, chỉ số đau NPRS (0-10), ROM (độ), MMT (/5), Special test, Functional test, chương trình bài tập và nhật ký tập luyện bằng các tool được cung cấp.",
    "Nguyên tắc:",
    "- Với bệnh nhân mới: ưu tiên gọi `quick_intake` trong 1 lệnh.",
    "- Với buổi tái khám thường quy: ưu tiên gọi `quick_followup` (hỗ trợ tìm tên không dấu `patientQuery`).",
    "- Nếu người dùng yêu cầu lưu nháp / xem lại trước khi chốt: truyền `saveAsDraft: true`.",
    "- Không bịa đặt số liệu lâm sàng mà người dùng không cung cấp.",
    "- Sau khi gọi tool, trả lời ngắn gọn bằng tiếng Việt: liệt kê rõ những gì đã tạo/cập nhật và các độ thay đổi (`metricsDelta`) nếu có.",
  ];
  if (currentPatient) {
    const activePhase = currentPatient.phases?.find(
      (ph) => ph.status === "Đang thực hiện",
    );
    lines.push(
      `Hồ sơ đang mở trên màn hình: "${currentPatient.name}" (patientId: "${currentPatient.id}"${currentPatient.condition ? `, tình trạng: "${currentPatient.condition}"` : ""}${activePhase ? `, giai đoạn đang thực hiện: "${activePhase.key}" - ${phaseName(activePhase.name)}` : ""}).`,
    );
  }
  if (extraNote) {
    lines.push(`Ghi chú thêm từ quản trị viên: ${extraNote}`);
  }
  return lines.join("\n");
}

function parseUpstreamError(status, rawText) {
  try {
    const parsed = JSON.parse(rawText);
    const msg =
      parsed?.error?.message ||
      (typeof parsed?.error === "string" ? parsed.error : "") ||
      parsed?.message;
    if (msg) return `Lỗi từ nhà cung cấp AI (${status}): ${msg}`;
  } catch {
    // Fall back to raw text snippet.
  }
  const snippet = String(rawText || "").trim().slice(0, 200);
  return snippet
    ? `Lỗi từ nhà cung cấp AI (${status}): ${snippet}`
    : `Lỗi từ nhà cung cấp AI (${status}).`;
}

async function callOpenAiChat(endpoint, apiKey, payload, timeoutMs = 90000) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) {
    throw httpError(502, parseUpstreamError(res.status, text));
  }
  try {
    return JSON.parse(text);
  } catch {
    throw httpError(502, "Phản hồi từ AI không phải JSON hợp lệ.");
  }
}

export async function testAiConnection(aiConfig) {
  const baseUrl = String(aiConfig?.baseUrl || "").trim();
  const apiKey = String(aiConfig?.apiKey || "").trim();
  const model = String(aiConfig?.model || "").trim();
  if (!baseUrl || !apiKey || !model) {
    throw httpError(400, "Vui lòng nhập đầy đủ Base URL, API Key và Model.");
  }
  const endpoint = resolveChatEndpoint(baseUrl);
  const data = await callOpenAiChat(
    endpoint,
    apiKey,
    {
      model,
      messages: [{ role: "user", content: "Reply with OK" }],
      max_tokens: 8,
    },
    20000,
  );
  if (!Array.isArray(data?.choices) || !data.choices[0]?.message) {
    throw httpError(502, "Endpoint không trả về đúng định dạng OpenAI Chat Completions.");
  }
  return { ok: true, model: data.model || model };
}

function summarizeToolResult(toolName, isError, text) {
  if (isError) return String(text || "Lỗi").slice(0, 120);
  try {
    const parsed = JSON.parse(text);
    if (toolName === "quick_intake" && parsed?.patient?.id) {
      return `Tạo ca ${parsed.patient.name} (${parsed.patient.id})`;
    }
    if (toolName === "quick_followup" && parsed?.patientId) {
      return `${parsed.savedAs === "draft" ? "Lưu nháp" : "Ghi"} tái khám ${parsed.patientId}`;
    }
    if (toolName === "batch_import_notes") {
      return `Nhập ${parsed.importedCount} ghi chú`;
    }
    if (parsed?.patient?.id) return parsed.patient.id;
    if (parsed?.deletedId) return `Đã xóa ${parsed.deletedId}`;
    if (parsed?.count !== undefined) return `${parsed.count} kết quả`;
  } catch {
    // Ignore parse error.
  }
  return "Hoàn tất";
}

export async function runAiChat({
  db,
  mcp,
  aiConfig,
  messages,
  currentPatientId,
  actor,
}) {
  if (!aiConfig?.baseUrl || !aiConfig?.apiKey || !aiConfig?.model) {
    throw httpError(
      400,
      "Chưa cấu hình AI. Quản trị viên cần nhập Base URL, API Key và Model trong mục Quản trị.",
    );
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw httpError(400, "Thiếu nội dung tin nhắn.");
  }

  const sanitized = messages
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim() !== "",
    )
    .slice(-30)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 8000) }));

  if (!sanitized.length) {
    throw httpError(400, "Tin nhắn trống.");
  }

  const currentData = db.getData().data;
  const currentPatient = currentPatientId
    ? currentData.patients.find((p) => p.id === currentPatientId)
    : null;

  const endpoint = resolveChatEndpoint(aiConfig.baseUrl);
  const tools = toOpenAiTools(mcp.tools);
  const conversation = [
    {
      role: "system",
      content: buildSystemPrompt(currentPatient, aiConfig.systemNote),
    },
    ...sanitized,
  ];

  const toolEvents = [];
  let dataChanged = false;
  let finalReply = "";
  const MAX_ROUNDS = 6;

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const response = await callOpenAiChat(endpoint, aiConfig.apiKey, {
      model: aiConfig.model,
      messages: conversation,
      tools,
      tool_choice: "auto",
    });
    const assistantMsg = response?.choices?.[0]?.message;
    if (!assistantMsg) {
      throw httpError(502, "AI không trả về nội dung phản hồi.");
    }

    const toolCalls = Array.isArray(assistantMsg.tool_calls)
      ? assistantMsg.tool_calls
      : [];

    if (!toolCalls.length) {
      finalReply =
        typeof assistantMsg.content === "string"
          ? assistantMsg.content.trim()
          : "";
      break;
    }

    conversation.push({
      role: "assistant",
      content: assistantMsg.content ?? null,
      tool_calls: toolCalls,
    });

    for (const tc of toolCalls) {
      const fnName = tc?.function?.name || "";
      let fnArgs = {};
      const rawArgs = tc?.function?.arguments;
      if (typeof rawArgs === "string" && rawArgs.trim()) {
        try {
          fnArgs = JSON.parse(rawArgs);
        } catch {
          fnArgs = {};
        }
      } else if (rawArgs && typeof rawArgs === "object") {
        fnArgs = rawArgs;
      }

      const rpcRes = mcp.handleMessage(
        {
          jsonrpc: "2.0",
          id: tc.id || `${round}-${fnName}`,
          method: "tools/call",
          params: { name: fnName, arguments: fnArgs },
        },
        {
          ...actor,
          label: `${actor?.label || "User"} (AI Chat)`,
        },
      );

      const isError = Boolean(rpcRes?.result?.isError || rpcRes?.error);
      const toolText =
        rpcRes?.result?.content?.[0]?.text ||
        rpcRes?.error?.message ||
        JSON.stringify(rpcRes?.result ?? {});

      if (!isError && !READ_ONLY_TOOLS.has(fnName)) {
        dataChanged = true;
      }
      toolEvents.push({
        name: fnName,
        ok: !isError,
        summary: summarizeToolResult(fnName, isError, toolText),
      });

      conversation.push({
        role: "tool",
        tool_call_id: tc.id || `${round}-${fnName}`,
        content: toolText,
      });
    }
  }

  if (!finalReply && toolEvents.length) {
    finalReply = `Đã thực hiện: ${toolEvents.map((e) => `${e.name} (${e.summary})`).join(", ")}.`;
  }

  return {
    reply: finalReply,
    toolEvents,
    dataChanged,
    dataVersion: db.getData().version,
  };
}
