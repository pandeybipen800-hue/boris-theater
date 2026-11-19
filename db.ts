// DATA LAYER: db.ts
// Connects to SQLite (theater.db), creates tblShow (7 attributes) + tblShowAudit,
// generates 2:3 portrait cinema posters, migrates older tables, and seeds Now Showing + Upcoming movies.

import { DB } from "https://deno.land/x/sqlite/mod.ts";

await Deno.mkdir("./publics/posters", { recursive: true });
await Deno.mkdir("./publics/uploads", { recursive: true });

// Builds standard 2:3 portrait (600x900) cinema posters
function buildPortraitPoster(
  c1: string,
  c2: string,
  accent: string,
  tag: string,
  title: string,
  sub: string,
): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">',
    `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs>`,
    '<rect width="600" height="900" fill="url(#bg)"/>',
    `<rect x="26" y="26" width="548" height="848" rx="18" fill="none" stroke="${accent}" stroke-opacity="0.45" stroke-width="2.5"/>`,
    `<circle cx="300" cy="360" r="95" fill="${accent}" fill-opacity="0.15" stroke="${accent}" stroke-width="3"/>`,
    `<polygon points="282,328 282,392 336,360" fill="${accent}"/>`,
    `<text x="300" y="110" fill="${accent}" font-family="Segoe UI, sans-serif" font-size="16" font-weight="700" letter-spacing="4" text-anchor="middle">${tag}</text>`,
    `<text x="300" y="615" fill="#ffffff" font-family="Georgia, serif" font-size="40" font-weight="700" letter-spacing="2" text-anchor="middle">${title}</text>`,
    `<text x="300" y="665" fill="#e2e8f0" font-family="Segoe UI, sans-serif" font-size="16" letter-spacing="3" text-anchor="middle">${sub}</text>`,
    '<text x="300" y="820" fill="#94a3b8" font-family="Segoe UI, sans-serif" font-size="14" letter-spacing="4" text-anchor="middle">BORIS THEATER</text>',
    "</svg>",
  ].join("");
}

const posters: Record<string, string> = {
  "ramayana.svg": buildPortraitPoster(
    "#1e1b4b",
    "#9a3412",
    "#fde047",
    "GRAND PREMIERE",
    "RAMAYANA: PART 1",
    "NOW SHOWING IN IMAX & STAGE",
  ),
  "ramayana2.svg": buildPortraitPoster(
    "#31102f",
    "#b45309",
    "#fcd34d",
    "ADVANCE BOOKING",
    "RAMAYANA: PART 2",
    "UPCOMING WINTER RELEASE",
  ),
  "hamlet.svg": buildPortraitPoster(
    "#090d16",
    "#881337",
    "#fbbf24",
    "ROYAL GALA",
    "HAMLET",
    "LIVE THEATRICAL PRODUCTION",
  ),
  "phantom.svg": buildPortraitPoster(
    "#0f172a",
    "#1e3a8a",
    "#38bdf8",
    "MIDNIGHT EDITION",
    "THE PHANTOM",
    "LIVE ORCHESTRA & STAGE",
  ),
  "comedy.svg": buildPortraitPoster(
    "#064e3b",
    "#0f766e",
    "#a7f3d0",
    "WEEKEND SPECIAL",
    "COMEDY NIGHT",
    "LIVE STAND-UP & IMPROV",
  ),
  "default-stage.svg": buildPortraitPoster(
    "#1e1b4b",
    "#4c1d95",
    "#fbbf24",
    "FEATURED EVENT",
    "BORIS THEATER",
    "RESERVED AUDITORIUM SEATING",
  ),
};

for (const [name, svg] of Object.entries(posters)) {
  await Deno.writeTextFile(`./publics/posters/${name}`, svg);
}

const db = new DB("theater.db");

// 7-attribute primary table: ShowID (PK), ShowTitle, ShowDate, TicketPrice, AvailableSeats, PosterPath, IsActive
db.execute(`
  CREATE TABLE IF NOT EXISTS tblShow (
    ShowID INTEGER PRIMARY KEY AUTOINCREMENT,
    ShowTitle TEXT NOT NULL,
    ShowDate TEXT NOT NULL,
    TicketPrice REAL NOT NULL,
    AvailableSeats INTEGER NOT NULL,
    PosterPath TEXT NOT NULL DEFAULT '/posters/default-stage.svg',
    IsActive INTEGER DEFAULT 1
  )
`);

// Audit table for tracking schedule and poster updates
db.execute(`
  CREATE TABLE IF NOT EXISTS tblShowAudit (
    AuditID INTEGER PRIMARY KEY AUTOINCREMENT,
    ShowID INTEGER,
    ActionType TEXT NOT NULL,
    Details TEXT NOT NULL,
    CreatedAt TEXT NOT NULL
  )
`);

// Auto-migrate older database files if PosterPath column was missing
const existingCols = [...db.query("PRAGMA table_info(tblShow)")].map((col) =>
  col[1]
);
if (!existingCols.includes("PosterPath")) {
  db.execute(
    "ALTER TABLE tblShow ADD COLUMN PosterPath TEXT NOT NULL DEFAULT '/posters/default-stage.svg'",
  );
}

// Seed Now Showing (within 30 days) and Upcoming (advance 2027 dates) if empty
const countResult = db.query("SELECT COUNT(*) FROM tblShow")[0][0] as number;
if (countResult === 0) {
  const seedShows = [
    [
      "Ramayana: Part 1 (Premiere)",
      "2026-12-04",
      65.00,
      140,
      "/posters/ramayana.svg",
      1,
    ],
    [
      "Hamlet - Royal Stage Gala",
      "2026-12-10",
      55.00,
      95,
      "/posters/hamlet.svg",
      1,
    ],
    [
      "The Phantom: Midnight Edition",
      "2026-12-16",
      72.00,
      16,
      "/posters/phantom.svg",
      1,
    ],
    [
      "Ramayana: Part 2 (Advance)",
      "2027-01-15",
      70.00,
      150,
      "/posters/ramayana2.svg",
      1,
    ],
    [
      "A Midsummer Comedy Night",
      "2027-01-22",
      30.00,
      150,
      "/posters/comedy.svg",
      1,
    ],
    [
      "Autumn Classic (Archived)",
      "2026-11-01",
      40.00,
      0,
      "/posters/default-stage.svg",
      0,
    ],
  ];

  for (const show of seedShows) {
    db.query(
      "INSERT INTO tblShow (ShowTitle, ShowDate, TicketPrice, AvailableSeats, PosterPath, IsActive) VALUES (?, ?, ?, ?, ?, ?)",
      show,
    );
  }

  db.query(
    "INSERT INTO tblShowAudit (ShowID, ActionType, Details, CreatedAt) VALUES (?, ?, ?, ?)",
    [
      1,
      "SEED",
      "Seeded Now Showing and Upcoming movies into tblShow.",
      new Date().toISOString().replace("T", " ").slice(0, 19),
    ],
  );
}

console.log("Data Layer ready: theater.db connected.");
export default db;
