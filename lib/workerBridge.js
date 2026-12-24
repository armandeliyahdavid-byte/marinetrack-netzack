function getConfig() {
  return {
    url: (() => {
      const raw = (process.env.CF_WORKER_URL || "").trim();
      const md = raw.match(/^\[[^\]]*\]\((https?:\/\/[^\s)]+)\)$/);
      return (md ? md[1] : raw).replace(/^\[|\]$/g, "").replace(/\/+$/, "");
    })(),
    accessCode: (process.env.CF_WORKER_ACCESS_CODE || "").trim(),
    timeoutMs: (() => {
      const n = Number(process.env.CF_WORKER_TIMEOUT_MS);
      return Number.isFinite(n) && n > 0 ? n : 45000;
    })(),
  };
}

function buildHeaders(accessCode) {
  const headers = { "Content-Type": "application/json" };
  if (accessCode) {
    headers["X-Access-Code"] = accessCode;
    headers["Authorization"] = `Bearer ${accessCode}`;
  }
  return headers;
}

async function callWorker(route, { method = "POST", query = "", body } = {}) {
  const { url: baseUrl, accessCode, timeoutMs } = getConfig();

  if (!baseUrl) {
    return { ok: false, status: 503, offline: true, error: "CF_WORKER_URL_MISSING", data: null };
  }

  const normalizedRoute = route.startsWith("/") ? route : `/${route}`;
  const url = `${baseUrl}${normalizedRoute}${query}`;

  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      method,
      headers: buildHeaders(accessCode),
      body: method === "GET" || body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const rawText = await res.text();
    let data = null;
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { raw: rawText };
    }

    console.info(JSON.stringify({
      event: "worker_call",
      persona: body?.persona ?? null,
      status: res.status,
      durationMs: Date.now() - startedAt,
    }));

    return {
      ok: res.ok,
      status: res.status,
      offline: false,
      error: res.ok ? null : `WORKER_HTTP_${res.status}`,
      data,
    };
  } catch (err) {
    console.warn(JSON.stringify({
      event: "worker_call_error",
      persona: body?.persona ?? null,
      error: err?.name === "TimeoutError" ? "WORKER_TIMEOUT" : (err?.name || "Error"),
      durationMs: Date.now() - startedAt,
    }));

    return {
      ok: false,
      status: 502,
      offline: true,
      error: err?.name === "TimeoutError" ? "WORKER_TIMEOUT" : (err?.message || "WORKER_UNREACHABLE"),
      data: null,
    };
  }
}

export { callWorker };

