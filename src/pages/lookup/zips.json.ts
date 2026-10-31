// ZIP code -> the place (city, or county for unincorporated land) and supervisor district at its center.
import { zipTable } from "../../lib/locate";

export function GET() {
  return new Response(JSON.stringify(zipTable()), { headers: { "content-type": "application/json" } });
}
