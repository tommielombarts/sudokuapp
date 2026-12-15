// Fetches a puzzle from SudokuPad's API, which only allows browser requests from sudokupad.app.
export async function onRequestGet({ params }) {
  const path = [].concat(params.path || []).map(encodeURIComponent).join("/");
  if (!path) return new Response("Missing puzzle id", { status: 400 });
  const r = await fetch(`https://sudokupad.app/api/puzzle/${path}`);
  return new Response(await r.text(), {
    status: r.ok ? 200 : r.status === 404 ? 404 : 502,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
