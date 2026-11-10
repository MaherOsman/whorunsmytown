// One calendar file per upcoming meeting, so the "Add to calendar" link works on any phone or computer.
import type { APIRoute } from "astro";
import { meetings, getBody, getPlace, placeUrl, meetingIcs, today, type Meeting } from "../../lib/data";

export function getStaticPaths() {
  return meetings.filter((m) => m.date >= today).map((meeting) => ({ params: { id: meeting.id }, props: { meeting } }));
}

export const GET: APIRoute = ({ props, site }) => {
  const meeting = (props as { meeting: Meeting }).meeting;
  const body = getBody(meeting.body_id)!;
  const place = getPlace(body.place_id);
  const url = new URL(place ? placeUrl(place) : "/", site).href;
  return new Response(meetingIcs(meeting, body, url), { headers: { "Content-Type": "text/calendar; charset=utf-8" } });
};
