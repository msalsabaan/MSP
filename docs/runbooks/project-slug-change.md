# Release: Diyari project renamed to Al Arid (address change with a permanent redirect)

Prepared 2027-01-01. **Not deployed. Nothing on the live site or in Drive has been changed.**
Owner decision: the project is in Al Arid, Riyadh, not Irqah; address `diyari-al-arid-residential`.

Branch `release/diyari-al-arid-redirect`, cut from the live commit `f742af7` (`msalsabaan/MSP` `main`).
It changes six files and nothing that runs on the backend: the nginx 301, the in-app redirect, three
test files and this page. No portfolio redesign, no new fields, no database migration.

## The live record: five values (entered by hand in the admin, project number 18)

| Field | English | Arabic |
|---|---|---|
| Slug | `diyari-al-arid-residential` | (same) |
| Title | Diyari Al Arid Residential Development | مشروع دياري العارض السكني |
| Location | Al Arid, Riyadh, Saudi Arabia | حي العارض، الرياض، المملكة العربية السعودية |
| Summary | A completed residential development in Al Arid, Riyadh, combining contemporary architecture, refined interiors and lifestyle-focused communal amenities. | مشروع سكني مكتمل في حي العارض بالرياض، يجمع بين العمارة المعاصرة والتصميم الداخلي الراقي والمرافق المشتركة التي تعزز جودة الحياة. |
| Description, first paragraph | replace "in the Irqah district of Riyadh, Diyari Irqah Residential Development" with "in the Al Arid district of Riyadh, Diyari Al Arid Residential Development" | replace «مشروع دياري عرقة السكني» with «مشروع دياري العارض السكني» and «في حي عرقة» with «في حي العارض» |

Nothing else in the record changes: not the pictures, the order, the year or the other paragraphs.

## Order

1. **Correct the live record** (table above) and save.
2. **Deploy this branch immediately** (push to `main`; the host builds and replaces the site).
3. **Check** (below).
4. **Rename the Drive folder**, any time after step 1: `18_diyari-irqah-residential` →
   `18_diyari-al-arid-residential`. Keep `18_`. The inner folder «دياري عرقه» may be renamed or left.

### What visitors see at each moment (rehearsed locally, 2027-01-01)

| Moment | Old address | New address |
|---|---|---|
| Today | the page | "Project not found" |
| After step 1, while the deploy builds | the stored page, still with the old name (links to it from inside the site show "Project not found") | the page, correct |
| After step 2 | 301 → new address | the page, correct, in the sitemap |
| **Wrong order** (deploy before step 1) | 301 → "Project not found" | "Project not found"; the project drops out of the sitemap |

So the only exposure in the right order is a few minutes of the old name on the old address. In the
wrong order the project is unreachable until the record is corrected **and the site is deployed
again** (pages and sitemap are built at deploy time).

## Checks after step 2

    curl -sI https://www.msp.sa/projects/diyari-irqah-residential      # 301, Location: …/projects/diyari-al-arid-residential
    curl -sI https://www.msp.sa/ar/projects/diyari-irqah-residential   # 301, Location: …/ar/projects/diyari-al-arid-residential
    curl -sI https://www.msp.sa/projects/diyari-al-arid-residential    # 200 (no further redirect)
    curl -s  https://www.msp.sa/sitemap.xml | grep -c diyari-al-arid-residential    # 2
    curl -s  https://www.msp.sa/sitemap.xml | grep -c diyari-irqah-residential      # 0
    curl -sI https://www.msp.sa/projects/sbc-commercial-office         # still 301 → /projects/SBC

Open the new address in English and Arabic: title, location and text say Al Arid; all pictures load.

**Not verifiable before deploy:** the new nginx rule on a real nginx (none on the preparation
machine). It has the same form as the SBC rule, which answers 301 on the live site today, and its
pattern is tested (`tools/release/redirects.test.mjs`). The first two checks above close this.

## Drive and the project sync

The sync links a folder to the project with the same slug, else to the only project with the same
number. Old or new folder name against old or new record: all four link to the same project, with or
without an existing link, and a second folder for the project is held for review
(`project-sync.spec.ts`). Before renaming, confirm: no other project has number 18; no other folder
starts with `18_`.

Image file names keep "irqah" on purpose (`00-diyari-irqah-residential-exterior-cover.webp` and 19
more): they are addresses of stored files, not page text.

## Rollback

- **The release misbehaves (anything but the name):** redeploy the previous commit (`f742af7`).
  Leave the record corrected: without the redirect both addresses still open directly (row 2 above).
- **The name itself must go back:** restore the five values in the admin, **and** redeploy `f742af7`.
  Restoring the record alone is not enough: the stored pages and the redirect stay until a deploy.
- **What cannot be undone:** a browser or search engine that already followed the 301 remembers it.
  After a full rollback those visitors land on the new address and see "Project not found" until
  their cache expires. If that matters, keep the new address and fix forward instead.
