import { db } from "../db.ts";
import { clsStaff } from "./clsStaff.ts";

export class clsStaffCollection {
  items: clsStaff[] = [];

  loadAll(search = "", activeOnly = false): clsStaff[] {
    const term = `%${search.trim()}%`;
    let sql = `
      SELECT StaffID, FullName, JobRole, HireDate, Salary, IsActive
      FROM tblStaff
      WHERE (FullName LIKE ? OR JobRole LIKE ?)
    `;
    if (activeOnly) {
      sql += " AND IsActive = 1";
    }
    sql += " ORDER BY IsActive DESC, StaffID ASC";

    const rows = [
      ...db.query<[number, string, string, string, number, number]>(sql, [term, term]),
    ];

    this.items = rows.map(
      ([id, name, role, hireDate, salary, active]) =>
        new clsStaff(id, name, role, hireDate, salary, active),
    );
    return this.items;
  }

  getActiveCount(): number {
    return this.items.filter((s) => s.IsActive === 1).length;
  }

  getTotalPayroll(): number {
    return this.items
      .filter((s) => s.IsActive === 1)
      .reduce((sum, s) => sum + s.Salary, 0);
  }
}