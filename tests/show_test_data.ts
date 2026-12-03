// TEST DATA for the Show Management boundary tests (Bipen Pandey)
// Each row becomes one line in the test log: test type, description, value and expected outcome.

export interface BoundaryCase {
    type: string;          // Extreme Min, Min -1, Min (Boundary) ...
    data: string;          // description shown in the test log
    value: unknown;        // value given to clsShow
    message: string;       // "" = must be accepted, otherwise text the error must contain
}

const c = (type: string, data: string, value: unknown, message = ""): BoundaryCase => ({ type, data, value, message });

const T_MIN = "at least 2 characters";
const T_MAX = "100 characters or fewer";
export const TITLE_CASES: BoundaryCase[] = [
    c("Extreme Min", "empty string", "", T_MIN),
    c("Min -1", "1 character \"A\"", "A", T_MIN),
    c("Min (Boundary)", "2 characters \"Up\"", "Up"),
    c("Min +1", "3 characters \"Cat\"", "Cat"),
    c("Max -1", "99 characters", "x".repeat(99)),
    c("Max (Boundary)", "100 characters", "x".repeat(100)),
    c("Max +1", "101 characters", "x".repeat(101), T_MAX),
    c("Mid", "typical title \"Romeo and Juliet\"", "Romeo and Juliet"),
    c("Extreme Max", "5,000 characters", "x".repeat(5000), T_MAX),
    c("Invalid data type", "number 12345 instead of text", 12345, "must be text"),
    c("Other tests", "spaces only (trims to 0)", "      ", T_MIN),
    c("Other tests", "padded \"  Up  \" (trims to 2)", "  Up  "),
    c("Other tests", "Danish letters \"Rødgrød på Scenen\"", "Rødgrød på Scenen"),
    c("Other tests", "apostrophe \"A Midsummer Night's Dream\"", "A Midsummer Night's Dream"),
];

const D_RANGE = "between 2000-01-01 and 2100-12-31";
const D_BAD = "valid Show Date";
export const DATE_CASES: BoundaryCase[] = [
    c("Extreme Min", "0001-01-01 (real date, far too early)", "0001-01-01", D_RANGE),
    c("Min -1", "1999-12-31", "1999-12-31", D_RANGE),
    c("Min (Boundary)", "2000-01-01", "2000-01-01"),
    c("Min +1", "2000-01-02", "2000-01-02"),
    c("Max -1", "2100-12-30", "2100-12-30"),
    c("Max (Boundary)", "2100-12-31", "2100-12-31"),
    c("Max +1", "2101-01-01", "2101-01-01", D_RANGE),
    c("Mid", "2026-12-25", "2026-12-25"),
    c("Extreme Max", "9999-12-31", "9999-12-31", D_RANGE),
    c("Invalid data type", "number 20261225 instead of text", 20261225, D_BAD),
    c("Other tests", "empty string", "", D_BAD),
    c("Other tests", "wrong order 25-12-2026", "25-12-2026", D_BAD),
    c("Other tests", "impossible day 2026-02-30", "2026-02-30", D_BAD),
    c("Other tests", "impossible month 2026-13-01", "2026-13-01", D_BAD),
    c("Other tests", "month zero 2026-00-10", "2026-00-10", D_BAD),
    c("Other tests", "31 April 2026-04-31", "2026-04-31", D_BAD),
    c("Other tests", "leap day 2028-02-29", "2028-02-29"),
    c("Other tests", "not a leap year 2027-02-29", "2027-02-29", D_BAD),
    c("Other tests", "no zero padding 2026-2-5", "2026-2-5", D_BAD),
    c("Other tests", "SQL text after the date", "2026-12-25'; DROP TABLE tblShow;--", D_BAD),
];

const P_RANGE = "between $0.01 and $10,000.00";
const P_NUM = "must be a number";
export const PRICE_CASES: BoundaryCase[] = [
    c("Extreme Min", "-1,000,000", -1000000, P_RANGE),
    c("Min -1", "0.00", 0, P_RANGE),
    c("Min (Boundary)", "0.01", 0.01),
    c("Min +1", "0.02", 0.02),
    c("Max -1", "9,999.99", 9999.99),
    c("Max (Boundary)", "10,000.00", 10000),
    c("Max +1", "10,000.01", 10000.01, P_RANGE),
    c("Mid", "5,000.00", 5000),
    c("Extreme Max", "1,000,000,000,000", 1000000000000, P_RANGE),
    c("Invalid data type", "not a number (NaN)", NaN, P_NUM),
    c("Invalid data type", "text \"20\" instead of a number", "20", P_NUM),
    c("Other tests", "Infinity", Infinity, P_NUM),
    c("Other tests", "3 decimal places 20.555", 20.555, "at most 2 decimal places"),
    c("Other tests", "typical price 19.99", 19.99),
];

const S_RANGE = "between 0 and 1,000";
const S_NUM = "whole number";
export const SEATS_CASES: BoundaryCase[] = [
    c("Extreme Min", "-1,000,000", -1000000, S_RANGE),
    c("Min -1", "-1", -1, S_RANGE),
    c("Min (Boundary)", "0 (sold out)", 0),
    c("Min +1", "1", 1),
    c("Max -1", "999", 999),
    c("Max (Boundary)", "1,000", 1000),
    c("Max +1", "1,001", 1001, S_RANGE),
    c("Mid", "500", 500),
    c("Extreme Max", "1,000,000,000", 1000000000, S_RANGE),
    c("Invalid data type", "not a number (NaN)", NaN, S_NUM),
    c("Invalid data type", "text \"50\" instead of a number", "50", S_NUM),
    c("Other tests", "decimal 12.5", 12.5, S_NUM),
    c("Other tests", "Infinity", Infinity, S_NUM),
];

// A Boolean has only two valid values, so Min = false and Max = true
const B_BAD = "true or false";
export const ISACTIVE_CASES: BoundaryCase[] = [
    c("Min (Boundary)", "false (cancelled show)", false),
    c("Max (Boundary)", "true (live show)", true),
    c("Invalid data type", "text \"yes\"", "yes", B_BAD),
    c("Invalid data type", "number 1", 1, B_BAD),
    c("Invalid data type", "null", null, B_BAD),
];

const PATH_BAD = "Poster path is not valid";
export const POSTER_CASES: BoundaryCase[] = [
    c("Mid", "bundled poster /posters/hamlet.svg", "/posters/hamlet.svg"),
    c("Mid", "uploaded poster /uploads/poster_123.jpg", "/uploads/poster_123.jpg"),
    c("Other tests", "path traversal /uploads/../../server.ts", "/uploads/../../server.ts", PATH_BAD),
    c("Other tests", "external web address", "http://evil.example/x.jpg", PATH_BAD),
    c("Other tests", "javascript: address", "javascript:alert(1)", PATH_BAD),
    c("Other tests", "file name with a space", "/posters/my poster.png", PATH_BAD),
    c("Invalid data type", "number 42", 42, PATH_BAD),
];
