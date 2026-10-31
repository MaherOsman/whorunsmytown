// Simplified county, city and district outlines for the "use my location" button. The browser
// matches the location against these itself; it is never sent anywhere.
import { lookupShapes } from "../../lib/locate";

export function GET() {
  return new Response(JSON.stringify(lookupShapes()), { headers: { "content-type": "application/json" } });
}
