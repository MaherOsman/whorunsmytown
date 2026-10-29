// Everything the search boxes can find, as one small file the browser fetches on first use.
import { searchIndex } from "../lib/data";

export function GET() {
  return new Response(JSON.stringify(searchIndex()), { headers: { "content-type": "application/json" } });
}
