// Unified SQLite database setup for Boris Theater (Show, Customer, Order, Staff)

import { DB } from "https://deno.land/x/sqlite/mod.ts";

export const db = new DB("theater.db");

db.execute("PRAGMA foreign_keys = ON;");

// 1. Show tables (Bipen)
db.execute(`
  CREATE TABLE IF NOT EXISTS tblShow (
    ShowID INTEGER PRIMARY KEY AUTOINCREMENT,
    ShowTitle TEXT NOT NULL,
    ShowDate TEXT NOT NULL,
    TicketPrice REAL NOT NULL DEFAULT 120.0,
    AvailableSeats INTEGER NOT NULL DEFAULT 60,
    PosterPath TEXT DEFAULT '/publics/default-poster.jpg',
    IsActive INTEGER NOT NULL DEFAULT 1
  );
`);

const showCols = [...db.query<[number, string]>("PRAGMA table_info(tblShow)")].map((c) => c[1]);
if (!showCols.includes("PosterPath")) {
  db.execute("ALTER TABLE tblShow ADD COLUMN PosterPath TEXT DEFAULT '/publics/default-poster.jpg';");
}
if (!showCols.includes("IsActive")) {
  db.execute("ALTER TABLE tblShow ADD COLUMN IsActive INTEGER NOT NULL DEFAULT 1;");
}

db.execute(`
  CREATE TABLE IF NOT EXISTS tblShowAudit (
    AuditID INTEGER PRIMARY KEY AUTOINCREMENT,
    ShowID INTEGER,
    ActionType TEXT NOT NULL,
    ActionDetails TEXT,
    ActionDate TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// 2. Customer table (Ranjit)
db.execute(`
  CREATE TABLE IF NOT EXISTS tblCustomer (
    CustomerID INTEGER PRIMARY KEY AUTOINCREMENT,
    FullName TEXT NOT NULL,
    EmailAddress TEXT UNIQUE NOT NULL,
    PhoneNumber TEXT NOT NULL,
    DateJoined TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    IsLoyaltyMember INTEGER NOT NULL DEFAULT 0
  );
`);

// 3. Staff table (Abhishek)
db.execute(`
  CREATE TABLE IF NOT EXISTS tblStaff (
    StaffID INTEGER PRIMARY KEY AUTOINCREMENT,
    FullName TEXT NOT NULL,
    JobRole TEXT NOT NULL,
    HireDate TEXT NOT NULL,
    Salary REAL NOT NULL DEFAULT 0,
    IsActive INTEGER NOT NULL DEFAULT 1
  );
`);

// 4. Order table (Dibash) - includes SeatNumbers for exact seat locking
db.execute(`
  CREATE TABLE IF NOT EXISTS tblOrder (
    OrderID INTEGER PRIMARY KEY AUTOINCREMENT,
    CustomerID INTEGER NOT NULL,
    ShowID INTEGER NOT NULL,
    TicketCount INTEGER NOT NULL DEFAULT 1,
    SeatNumbers TEXT DEFAULT '',
    OrderDate TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    OrderStatus TEXT NOT NULL DEFAULT 'Confirmed',
    TotalAmount REAL NOT NULL DEFAULT 0,
    IsPaid INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (CustomerID) REFERENCES tblCustomer(CustomerID) ON DELETE CASCADE,
    FOREIGN KEY (ShowID) REFERENCES tblShow(ShowID) ON DELETE CASCADE
  );
`);

// Safely add SeatNumbers column if tblOrder already existed before this update
const orderCols = [...db.query<[number, string]>("PRAGMA table_info(tblOrder)")].map((c) => c[1]);
if (!orderCols.includes("SeatNumbers")) {
  db.execute("ALTER TABLE tblOrder ADD COLUMN SeatNumbers TEXT DEFAULT '';");
}

// Seed starter test data if tables are empty
const nowStr = new Date().toISOString().slice(0, 19).replace("T", " ");

const [[customerCount]] = db.query<[number]>("SELECT COUNT(*) FROM tblCustomer");
if (customerCount === 0) {
  db.query(
    `INSERT INTO tblCustomer (FullName, EmailAddress, PhoneNumber, DateJoined, IsLoyaltyMember)
     VALUES (?, ?, ?, ?, ?)`,
    ["Sofie Lindqvist", "sofie@example.dk", "+45 20 11 22 33", nowStr, 1],
  );
  db.query(
    `INSERT INTO tblCustomer (FullName, EmailAddress, PhoneNumber, DateJoined, IsLoyaltyMember)
     VALUES (?, ?, ?, ?, ?)`,
    ["Mikkel Hansen", "mikkel@example.dk", "+45 31 44 55 66", nowStr, 0],
  );
}

const [[staffCount]] = db.query<[number]>("SELECT COUNT(*) FROM tblStaff");
if (staffCount === 0) {
  db.query(
    `INSERT INTO tblStaff (FullName, JobRole, HireDate, Salary, IsActive)
     VALUES (?, ?, ?, ?, ?)`,
    ["Boris Jensen", "General Manager", "2025-02-01", 42000, 1],
  );
  db.query(
    `INSERT INTO tblStaff (FullName, JobRole, HireDate, Salary, IsActive)
     VALUES (?, ?, ?, ?, ?)`,
    ["Freja Holm", "Box Office Lead", "2025-06-15", 31500, 1],
  );
}

export default db;