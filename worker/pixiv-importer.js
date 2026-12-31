/**
 * Pixiv Reader — public novel importer
 * No cookies, OAuth tokens, login session, or age-gate bypass.
 * Deploy as a Cloudflare Worker. Undocumented Pixiv AJAX endpoints may change.
 */
const PIXIV = "https://www.pixiv.net";
const MAX_SERIES_PREVIEW = 100;
const MAX_IMPORT_CHAPTERS = 20;
const MAX_TEXT_LENGTH = 1500000;

class PixivUpstreamError extends Error {
  constructor(status, path, detail = "") {
    super("Pixiv API từ chối yêu cầu: HTTP " + status + " tại " + path +
      (detail ? " (" + detail + ")" : "") + ".");
    this.name = "PixivUpstreamError";
    this.status = status;
    this.path = path;
  }
}

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function parsePixivUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error("Link không hợp lệ."); }
  if (u.protocol !== "https:" || !["pixiv.net", "www.pixiv.net"].includes(u.hostname)) {
    throw new Error("Chỉ chấp nhận link HTTPS chính chủ pixiv.net.");
  }
  let m = u.pathname.match(/^\/novel\/show\.php$/);
  if (m) {
    const id = u.searchParams.get("id") || "";
    if (!/^\d{1,20}$/.test(id)) throw new Error("Không đọc được ID truyện.");
    return { kind: "single", id };
  }
  m = u.pathname.match(/^\/novel\/(\d{1,20})\/?$/);
  if (m) return { kind: "single", id: m[1] };
  m = u.pathname.match(/^\/novel\/series\/(\d{1,20})\/?$/);
  if (m) return { kind: "series", id: m[1] };
  throw new Error("Link phải là truyện đơn (/novel/show.php?id=...) hoặc series (/novel/series/...).");
}
async function pixivJson(path) {
  const response = await fetch(PIXIV + path, {
    headers: {
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "en,ja;q=0.8",
      "Referer": PIXIV + "/",
      "User-Agent": "Mozilla/5.0 (compatible; PixivReaderPublicImporter/1.0)"
    },
    redirect: "manual"
  });
  if (response.status >= 300 && response.status < 400) {
    throw new PixivUpstreamError(response.status, path, "Pixiv yêu cầu chuyển hướng");
  }
  if (!response.ok) {
    const contentType = response.headers.get("content-type") || "unknown";
    throw new PixivUpstreamError(response.status, path, "content-type=" + contentType);
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new PixivUpstreamError(response.status, path, "phản hồi không phải JSON hợp lệ");
  }
  if (!data || data.error || !data.body) throw new Error("Pixiv không trả về dữ liệu truyện công khai.");
  return data.body;
}
function assertPublicNovel(n) {
  if (!n || Number(n.xRestrict) !== 0) {
    throw new Error("Truyện không xác minh được là nội dung công khai phù hợp; đã từ chối nhập.");
  }
  if (n.isMasked === true || n.isPrivate === true || n.isVisible === false || n.visible === false) {
    throw new Error("Truyện bị ẩn hoặc hạn chế truy cập; đã từ chối nhập.");
  }
  const content = typeof n.content === "string" ? n.content : "";
  if (!content.trim()) throw new Error("Không lấy được nội dung văn bản công khai.");
  if (content.length > MAX_TEXT_LENGTH) throw new Error("Truyện quá dài cho một lần nhập.");
  return {
    id: String(n.id || ""),
    title: String(n.title || "Pixiv novel").slice(0, 180),
    author: String(n.userName || n.user_name || "").slice(0, 100),
    content
  };
}
async function seriesInfo(seriesId) {
  const body = await pixivJson("/ajax/novel/series/" + seriesId + "?lang=en");
  if (body.xRestrict !== undefined && Number(body.xRestrict) !== 0) {
    throw new Error("Series bị giới hạn; đã từ chối nhập.");
  }
  const chapters = [];
  for (let offset = 0; offset < MAX_SERIES_PREVIEW; offset += 30) {
    const page = await pixivJson("/ajax/novel/series_content/" + seriesId +
      "?limit=30&last_order=" + offset + "&order_by=asc&lang=en");
    const rows = page.thumbnails && Array.isArray(page.thumbnails.novel) ? page.thumbnails.novel : [];
    if (!rows.length) break;
    for (const row of rows) {
      // Fail closed: do not even list chapters whose public/general status is unknown or restricted.
      if (!row || Number(row.xRestrict) !== 0 || row.isMasked === true ||
          row.isPrivate === true || row.isVisible === false || row.visible === false ||
          !/^\d{1,20}$/.test(String(row.id || ""))) continue;
      chapters.push({
        id: String(row.id),
        title: String(row.title || ("Chapter " + (chapters.length + 1))).slice(0, 180),
        xRestrict: 0
      });
      if (chapters.length >= MAX_SERIES_PREVIEW) break;
    }
    if (chapters.length >= MAX_SERIES_PREVIEW || rows.length < 30) break;
  }
  return {
    title: String(body.title || "Pixiv series").slice(0, 180),
    author: String(body.userName || body.user_name || "").slice(0, 100),
    chapters
  };
}
async function handle(request, env) {
  const origin = request.headers.get("Origin") || "*";
  const allowed = env.ALLOWED_ORIGIN;
  const corsOrigin = allowed ? (origin === allowed ? allowed : allowed) : "*";
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(corsOrigin) });
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405, corsOrigin);
  const url = new URL(request.url);
  if (url.pathname === "/health") return json({ ok: true, service: "pixiv-public-importer", authenticated: false }, 200, corsOrigin);
  if (url.pathname !== "/api/pixiv") return json({ error: "Not found." }, 404, corsOrigin);
  try {
    const parsed = parsePixivUrl(url.searchParams.get("url") || "");
    const action = url.searchParams.get("action") || "preview";
    if (action === "preview") {
      if (parsed.kind === "single") {
        const body = await pixivJson("/ajax/novel/" + parsed.id + "?lang=en");
        if (Number(body.xRestrict) !== 0 || body.isMasked === true || body.isPrivate === true) {
          throw new Error("Truyện không phải nội dung công khai phù hợp hoặc không xác minh được quyền truy cập.");
        }
        return json({
          kind: "single",
          title: String(body.title || "Pixiv novel"),
          author: String(body.userName || ""),
          chapters: [{ id: parsed.id, title: String(body.title || "Pixiv novel"), xRestrict: 0 }]
        }, 200, corsOrigin);
      }
      const series = await seriesInfo(parsed.id);
      return json({ kind: "series", seriesId: parsed.id, title: series.title, author: series.author, chapters: series.chapters }, 200, corsOrigin);
    }
    if (action === "import") {
      const ids = [...new Set((url.searchParams.get("ids") || "").split(",").filter(x => /^\d{1,20}$/.test(x)))];
      if (!ids.length || ids.length > MAX_IMPORT_CHAPTERS) {
        throw new Error("Chọn từ 1 đến " + MAX_IMPORT_CHAPTERS + " chương mỗi lần.");
      }
      if (parsed.kind === "single" && (ids.length !== 1 || ids[0] !== parsed.id)) {
        throw new Error("ID truyện không khớp link đã nhập.");
      }
      if (parsed.kind === "series") {
        const series = await seriesInfo(parsed.id);
        const allowedIds = new Set(series.chapters.map(ch => ch.id));
        if (ids.some(id => !allowedIds.has(id))) throw new Error("Có chương không thuộc series này.");
      }
      const novels = [];
      for (const id of ids) {
        const body = await pixivJson("/ajax/novel/" + id + "?lang=en");
        const novel = assertPublicNovel(body);
        novels.push(novel);
      }
      return json({ kind: parsed.kind, novels }, 200, corsOrigin);
    }
    return json({ error: "Action không hợp lệ." }, 400, corsOrigin);
  } catch (error) {
    if (error instanceof PixivUpstreamError) {
      return json({
        error: error.message,
        source: "pixiv_upstream",
        upstreamStatus: error.status,
        endpoint: error.path
      }, 502, corsOrigin);
    }
    return json({
      error: String(error && error.message || "Không thể nhập link Pixiv."),
      source: "worker"
    }, 400, corsOrigin);
  }
}
export default { fetch: handle };
