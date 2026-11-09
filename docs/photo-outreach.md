# Getting photos of every official

Faces make the site easier to use: people recognize their supervisor or mayor faster than they recognize a name. We only show photos we're allowed to reuse, so there are three ways to get one.

## 1. Search free photo libraries (fastest)

```
npm run find-photos
```

This looks up everyone who still shows initials on Wikidata, Wikimedia Commons and Openverse (which covers Creative Commons photos on Flickr, where many cities, counties, campaigns and local papers post event photos). It takes a few minutes and writes `photo-candidates/review.html`.

Open that page in a browser. For each person:

- Check the face is the right person. Common names turn up strangers, so look at the place and date in the title or tags.
- Prefer a clear, recent, front-facing photo. A crowd shot is a last resort.
- Copy the command under the one you want, for example `npm run find-photos -- --accept luis-alejo 2`, and run it.

Then run `npm run photos` to download the accepted photos, and `npm run validate`.

Useful options: `--only ca-merced` searches one region, `--auto` also accepts Wikidata matches whose description names the place (still look at them afterward).

## 2. Ask the office (works for almost everyone else)

Nearly every supervisor, mayor and council member has an official portrait on their government page. Those photos are usually not free to reuse by default, but offices are almost always happy to share them when asked. A photo on a nonpartisan civic site is good for them too.

```
OUTREACH_NAME="Your Name" npm run photo-outreach
```

This writes `outreach/photo-requests.html` and `outreach/photo-requests.csv`, listing every current official without a photo, with their email, phone and contact page. The HTML page has an **Email** button that opens a filled-in request. Where there's no email, paste the message into the office's contact form or call the number.

Tips:
- Start with county supervisors. There are fewer of them and their offices usually have a staffer who handles press.
- One email to a city clerk can cover the whole council. Ask for "headshots of the mayor and council members."
- Newly elected officials (marked "takes office") often have campaign headshots ready. Their campaign website contact form works well.
- Track who you've contacted in the `status` column of the CSV.

### When they reply

Save the photo as `public/photos/<person-id>.jpg` (the id is in the URL of their page on the site). Keep their reply email.

Add a Source for the permission to the region's `sources.json`:

```json
{
  "id": "src-photo-luis-alejo",
  "kind": "other",
  "title": "Official portrait, shared by the Office of Supervisor Luis Alejo",
  "publisher": "Office of Supervisor Luis Alejo",
  "url": "https://www.countyofmonterey.gov/government/departments-a-h/board-of-supervisors/district-1",
  "retrieved": "2026-11-15"
}
```

Use the office's page as the url, so the credit links somewhere useful. Then add the photo to the person in `people.json`:

- If they released it under CC BY 4.0: `"license": "CC BY 4.0"`, `"license_url": "https://creativecommons.org/licenses/by/4.0/"`.
- If they gave permission only for this site: `"license": "Used with permission"`.

```json
"photo": {
  "file": "photos/luis-alejo.jpg",
  "credit": "Office of Supervisor Luis Alejo",
  "license": "Used with permission",
  "source_id": "src-photo-luis-alejo"
}
```

The page then shows "Photo: Office of Supervisor Luis Alejo, used with permission." `npm run photos` leaves these alone.

If they released it under CC BY, consider also uploading it to Wikimedia Commons with their permission email (Commons has a process for this called VRT). Then other sites, and next year's update, can find it automatically.

## 3. Take or commission photos

Board and council meetings are public. A photo you take yourself at a public meeting, a town hall or a ribbon cutting is yours, and you can release it under CC BY 4.0 with yourself as the credit. Local photography clubs and journalism students are often glad to help and get credited. Upload to Commons and the finder picks it up.

## What not to use

- Photos copied from government pages, campaign sites, news articles or Ballotpedia without a written OK. "It's on a public website" doesn't mean it's free to reuse.
- California government photos are not automatically public domain (federal ones are, state and local ones are not).
- Anything edited to change how the person looks.
