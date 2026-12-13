import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRows, parseDate } from "../src/data.js";
import { parseCsv } from "../src/csv.js";
import { bulletinDate, groupBulletins } from "../src/bulletins.js";
import { normalizeNewsletters } from "../src/newsletters.js";
import { nextOccurrence, normalizeScheduleRows, scheduleHeaders } from "../src/schedule.js";
import { currentComeFollowMeLesson, isoWeek, splitLessonTitle } from "../src/come-follow-me.js";
import { normalizeZoomRows, zoomJoinUrl } from "../src/zoom.js";

test("parses spreadsheet dates", () => {
  assert.equal(parseDate("09/13/2026").getFullYear(), 2026);
  assert.equal(parseDate("9/13/26").getMonth(), 8);
  assert.equal(parseDate("2026-09-13T00:00:00.000Z").getDate(), 13);
  assert.equal(parseDate("") , null);
});

test("keeps an item through its expiration day and removes older rows", () => {
  const rows = [
    { "Display Date": "09/08/2026", "Expires On": "09/08/2026", Text: "Visible today", Link: "" },
    { "Display Date": "09/07/2026", "Expires On": "09/07/2026", Text: "Expired", Link: "" },
  ];
  const items = normalizeRows(rows, new Date(2026, 8, 8, 12));
  assert.deepEqual(items.map((item) => item.text), ["Visible today"]);
});

test("requires text and an expiration date and sorts by display date", () => {
  const rows = [
    { "Display Date": "09/20/2026", "Expires On": "09/30/2026", Text: "Second", Link: "" },
    { "Display Date": "09/10/2026", "Expires On": "09/30/2026", Text: "First", Link: "https://example.org" },
    { "Display Date": "09/01/2026", "Expires On": "", Text: "Missing expiry", Link: "" },
  ];
  const items = normalizeRows(rows, new Date(2026, 8, 8));
  assert.deepEqual(items.map((item) => item.text), ["First", "Second"]);
  assert.equal(items[0].link, "https://example.org");
});

test("preserves an optional title for banner rows", () => {
  const items = normalizeRows([
    { "Display Date": "09/27/2026", "Expires On": "09/30/2026", Title: "Important notice", Text: "Read this", Link: "" },
  ], new Date(2026, 8, 27));

  assert.equal(items[0].title, "Important notice");
});

test("combines an optional instructor with lesson text", () => {
  const items = normalizeRows([
    { "Display Date": "09/27/2026", "Expires On": "09/27/2026", Instructor: "Georgina", Text: "Lesson topic", Link: "" },
  ], new Date(2026, 8, 1), { includeInstructor: true });

  assert.equal(items[0].text, "Instructor: Georgina — Lesson topic");
  assert.equal(items[0].lessonText, "Lesson topic");
  assert.equal(items[0].instructor, "Georgina");
  assert.equal(items[0].conducting, "");
});

test("shows the scheduled conductor next to the instructor", () => {
  const items = normalizeRows([
    {
      "Display Date": "09/27/2026",
      "Expires On": "09/27/2026",
      Instructor: "Georgina",
      Conducting: "Adam",
      Text: "Lesson topic",
      Link: "",
    },
  ], new Date(2026, 8, 1), { includeInstructor: true });

  assert.equal(items[0].text, "Instructor: Georgina — Conducting: Adam — Lesson topic");
});

test("parses quoted CSV fields containing commas and line breaks", () => {
  const csv = 'Display Date,Expires On,Text,Link\r\n09/13/2026,09/14/2026,"Bring gloves, rakes, and bags.","https://example.org/a,b"\r\n09/20/2026,09/20/2026,"Two-line\nannouncement",';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].Text, "Bring gloves, rakes, and bags.");
  assert.equal(rows[0].Link, "https://example.org/a,b");
  assert.equal(rows[1].Text, "Two-line\nannouncement");
});

test("preserves optional CSV columns", () => {
  const rows = parseCsv("Display Date,Expires On,Text,Link,Title\n09/27/2026,09/30/2026,Hello,,Important notice");
  assert.equal(rows[0].Title, "Important notice");
});

test("rejects a CSV feed with missing required columns", () => {
  assert.throws(() => parseCsv("Display Date,Text\n09/13/2026,Hello"), /missing columns/i);
});

test("groups bulletin editions by date and sorts newest first", () => {
  const entries = [
    { filename: "Printout 20260823.pdf", date: "20260823", path: "bulletins/Printout 20260823.pdf" },
    { filename: "Digital 20260830.pdf", date: "20260830", path: "bulletins/Digital 20260830.pdf" },
    { filename: "Digital 20260823.pdf", date: "20260823", path: "bulletins/Digital 20260823.pdf" },
    { filename: "Printout 20260830.pdf", date: "20260830", path: "bulletins/Printout 20260830.pdf" },
  ];

  const grouped = groupBulletins(entries);
  assert.deepEqual(grouped.map((item) => item.date), ["20260830", "20260823"]);
  assert.equal(grouped[0].digital.filename, "Digital 20260830.pdf");
  assert.equal(grouped[0].printout.filename, "Printout 20260830.pdf");
});

test("ignores malformed bulletin entries and preserves an incomplete date", () => {
  const grouped = groupBulletins([
    { filename: "Digital 20260230.pdf", date: "20260230", path: "bulletins/Digital 20260230.pdf" },
    { filename: "Digital 20260906.pdf", date: "20260906", path: "bulletins/Digital 20260906.pdf" },
    { filename: "Unexpected.pdf", date: "20260906", path: "bulletins/Unexpected.pdf" },
  ]);

  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].digital.filename, "Digital 20260906.pdf");
  assert.equal(grouped[0].printout, null);
  assert.equal(bulletinDate("20260906").getMonth(), 8);
});

test("rejects a bulletin manifest that is not an array", () => {
  assert.throws(() => groupBulletins({}), /must be an array/i);
});

test("normalizes newsletter entries and sorts newest first", () => {
  const newsletters = normalizeNewsletters([
    { filename: "PTEQ NL 20260625.pdf", date: "20260625", path: "newsletters/PTEQ NL 20260625.pdf" },
    { filename: "PTEQ NL 20260726.pdf", date: "20260726", path: "newsletters/PTEQ NL 20260726.pdf" },
    { filename: "Unsafe.pdf", date: "20260727", path: "bulletins/Unsafe.pdf" },
  ]);

  assert.deepEqual(newsletters.map((item) => item.date), ["20260726", "20260625"]);
});

test("rejects a newsletter manifest that is not an array", () => {
  assert.throws(() => normalizeNewsletters({}), /must be an array/i);
});

test("finds the second Saturday in the current month", () => {
  const templeSession = {
    frequency: "monthly", week: 2, weekday: 6, weekdays: [6], hour: 10, minute: 30, startsOn: null, expiresOn: null,
  };
  const occurrence = nextOccurrence(templeSession, new Date(2026, 8, 1, 9));

  assert.equal(occurrence.getFullYear(), 2026);
  assert.equal(occurrence.getMonth(), 8);
  assert.equal(occurrence.getDate(), 12);
  assert.equal(occurrence.getHours(), 10);
  assert.equal(occurrence.getMinutes(), 30);
});

test("moves a recurring item to next month after its scheduled time", () => {
  const templeSession = {
    frequency: "monthly", week: 2, weekday: 6, weekdays: [6], hour: 10, minute: 30, startsOn: null, expiresOn: null,
  };
  const occurrence = nextOccurrence(templeSession, new Date(2026, 8, 12, 10, 31));

  assert.equal(occurrence.getMonth(), 9);
  assert.equal(occurrence.getDate(), 10);
});

test("normalizes monthly and multi-day weekly schedule rows", () => {
  const csv = "Title,Description,Frequency,Week of Month,Day of Week,Time,Starts On,Expires On,Link\n"
    + "Temple Session,Monthly temple session,Monthly,2,Saturday,10:30 AM,,,\n"
    + 'Stake Futsal,Open to all,Weekly,,"Tuesday, Thursday",8:30 PM,,,https://example.org';
  const items = normalizeScheduleRows(parseCsv(csv, scheduleHeaders), new Date(2026, 8, 9, 9));

  assert.deepEqual(items.map((item) => item.title), ["Stake Futsal", "Temple Session"]);
  assert.equal(items[0].occurrence.getDate(), 10);
  assert.equal(items[0].recurrence, "Every Tuesday and Thursday");
  assert.equal(items[1].occurrence.getDate(), 12);
  assert.equal(items[1].recurrence, "Every second Saturday");
});

test("honors recurring schedule start and expiration dates", () => {
  const rows = [{
    Title: "Limited event",
    Description: "",
    Frequency: "Weekly",
    "Week of Month": "",
    "Day of Week": "Tuesday",
    Time: "3:00 PM",
    "Starts On": "09/15/2026",
    "Expires On": "09/21/2026",
    Link: "",
  }];

  assert.equal(normalizeScheduleRows(rows, new Date(2026, 8, 9))[0].occurrence.getDate(), 15);
  assert.equal(normalizeScheduleRows(rows, new Date(2026, 8, 22)).length, 0);
});

test("ignores malformed recurring schedule rows", () => {
  const rows = [{
    Title: "Bad event", Description: "", Frequency: "Monthly", "Week of Month": "", "Day of Week": "Saturday", Time: "10:30 AM", "Starts On": "", "Expires On": "", Link: "",
  }];
  assert.deepEqual(normalizeScheduleRows(rows), []);
});

test("reads the sacrament meeting code and builds a Zoom join link", () => {
  const code = normalizeZoomRows([
    { "Sacrament Meeting Code": "123 456 7890" },
  ]);

  assert.equal(code, "123 456 7890");
  assert.equal(zoomJoinUrl(code), "https://zoom.us/j/1234567890");
});

test("selects the Come, Follow Me lesson for the current Monday-through-Sunday week", () => {
  const thursday = currentComeFollowMeLesson(new Date(2026, 8, 10));
  const sunday = currentComeFollowMeLesson(new Date(2026, 8, 13, 23, 59));
  const nextMonday = currentComeFollowMeLesson(new Date(2026, 8, 14));

  assert.equal(thursday.week, 37);
  assert.equal(sunday.week, 37);
  assert.equal(thursday.readings.length, 6);
  assert.match(thursday.title, /He Shall Direct Thy Paths/);
  assert.equal(nextMonday.week, 38);
  assert.match(nextMonday.title, /God Is My Salvation/);
});

test("calculates ISO lesson weeks at year boundaries", () => {
  assert.deepEqual(isoWeek(new Date(2025, 11, 29)), { year: 2026, week: 1 });
  assert.equal(currentComeFollowMeLesson(new Date(2026, 11, 28)), null);
});

test("formats an official lesson title for display", () => {
  const title = splitLessonTitle("September 7–13. “He Shall Direct Thy Paths”: Proverbs 1–4");
  assert.equal(title.heading, "September 7–13: “He Shall Direct Thy Paths”");
  assert.equal(title.reading, "Proverbs 1–4");
});
