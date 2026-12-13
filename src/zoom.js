const meetingCodeHeader = "Sacrament Meeting Code";

export function normalizeZoomRows(rows) {
  return rows
    .map((row) => String(row[meetingCodeHeader] ?? "").trim())
    .find(Boolean) ?? "";
}

export function zoomJoinUrl(code) {
  const rawCode = String(code ?? "").trim();
  if (!rawCode) return "";

  // Zoom meeting IDs are numeric. Removing display separators lets the link
  // work whether the sheet stores the code as 123 456 7890 or 123-456-7890.
  const meetingCode = rawCode.replace(/\D/g, "") || rawCode;
  return `https://zoom.us/j/${encodeURIComponent(meetingCode)}`;
}
