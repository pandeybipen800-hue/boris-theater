import { db } from "../db.ts";

export class clsStaff {
  StaffID: number;
  FullName: string;
  JobRole: string;
  HireDate: string;
  Salary: number;
  IsActive: number;

  constructor(
    staffId = 0,
    fullName = "",
    jobRole = "",
    hireDate = "",
    salary = 0,
    isActive = 1,
  ) {
    this.StaffID = staffId;
    this.FullName = fullName.trim();
    this.JobRole = jobRole.trim();
    this.HireDate = hireDate.trim();
    this.Salary = Number(salary);
    this.IsActive = isActive ? 1 : 0;
  }

  validate(): string[] {
    const errors: string[] = [];
    if (this.FullName.length < 2) {
      errors.push("Staff full name must be at least 2 characters.");
    }
    if (this.JobRole.length < 2) {
      errors.push("Job role is required.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.HireDate)) {
      errors.push("Hire date must be in YYYY-MM-DD format.");
    }
    if (Number.isNaN(this.Salary) || this.Salary < 0 || this.Salary > 500000) {
      errors.push("Salary must be between 0 and 500,000 DKK.");
    }
    return errors;
  }

  static findById(id: number): clsStaff | null {
    const rows = [
      ...db.query<[number, string, string, string, number, number]>(
        `SELECT StaffID, FullName, JobRole, HireDate, Salary, IsActive
         FROM tblStaff WHERE StaffID = ?`,
        [id],
      ),
    ];
    if (rows.length === 0) return null;
    const [sid, name, role, hireDate, salary, active] = rows[0];
    return new clsStaff(sid, name, role, hireDate, salary, active);
  }

  save(): { ok: boolean; errors?: string[]; id?: number } {
    const errors = this.validate();
    if (errors.length > 0) return { ok: false, errors };

    if (this.StaffID === 0) {
      db.query(
        `INSERT INTO tblStaff (FullName, JobRole, HireDate, Salary, IsActive)
         VALUES (?, ?, ?, ?, ?)`,
        [this.FullName, this.JobRole, this.HireDate, this.Salary, this.IsActive],
      );
      const [[newId]] = db.query<[number]>("SELECT last_insert_rowid()");
      this.StaffID = newId;
      return { ok: true, id: newId };
    } else {
      db.query(
        `UPDATE tblStaff
         SET FullName = ?, JobRole = ?, HireDate = ?, Salary = ?, IsActive = ?
         WHERE StaffID = ?`,
        [this.FullName, this.JobRole, this.HireDate, this.Salary, this.IsActive, this.StaffID],
      );
      return { ok: true, id: this.StaffID };
    }
  }

  static setActiveStatus(staffId: number, isActive: boolean): boolean {
    db.query(`UPDATE tblStaff SET IsActive = ? WHERE StaffID = ?`, [isActive ? 1 : 0, staffId]);
    return db.changes > 0;
  }

  static deleteById(staffId: number): boolean {
    db.query(`DELETE FROM tblStaff WHERE StaffID = ?`, [staffId]);
    return db.changes > 0;
  }
}