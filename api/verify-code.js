function normalizeCode(value) {
  return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function getAllowedCodes() {
  return String(process.env.ACCESS_CODES || "")
    .split(/[,\s]+/)
    .map(normalizeCode)
    .filter(Boolean);
}

module.exports = function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ ok: false });
  }

  const allowedCodes = getAllowedCodes();
  if (!allowedCodes.length) {
    return response.status(500).json({ ok: false });
  }

  const submittedCode = normalizeCode(request.body && request.body.code);
  const ok = allowedCodes.includes(submittedCode);

  return response.status(ok ? 200 : 401).json({ ok });
};
