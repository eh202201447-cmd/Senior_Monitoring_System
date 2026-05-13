const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const nodemailer = require("nodemailer");

dotenv.config();

const pool = require("./db");

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());

function requireString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function getDbErrorMessage(error) {
  if (!error) {
    return "Unknown database error.";
  }

  return error.sqlMessage || error.message || error.code || "Unknown database error.";
}

function mapStatusBadge(status) {
  if (status === "Critical") {
    return "danger";
  }
  if (status === "Monitoring") {
    return "warning";
  }
  return "success";
}

function buildFullName(firstName, middleName, lastName) {
  return [firstName, middleName, lastName].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function buildEmergencyContact(contactName, contactNumber) {
  return [contactName, contactNumber].filter(Boolean).join(" - ").replace(/\s+/g, " ").trim();
}

function splitFullName(fullName) {
  const normalized = String(fullName || "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return { firstName: "", lastName: "" };
  }

  const parts = normalized.split(" ");
  const firstName = parts.shift() || "";
  const lastName = parts.join(" ").trim();
  return { firstName, lastName };
}

function generateTemporaryPassword(length = 10) {
  return crypto.randomBytes(length).toString("base64url").slice(0, length);
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString("hex");
}

function isGmailAddress(email) {
  return typeof email === "string" && /^[^\s@]+@gmail\.com$/i.test(email.trim());
}

function createMailTransporter() {
  const smtpUser = process.env.SMTP_USER;
  const smtpHost = process.env.SMTP_HOST || (smtpUser && /@gmail\.com$/i.test(smtpUser) ? "smtp.gmail.com" : "");
  const smtpPort = Number(process.env.SMTP_PORT || 0);
  const smtpPass = process.env.SMTP_PASS;

  if (!smtpHost || !smtpPort || !smtpUser || !smtpPass) {
    return null;
  }

  return nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: String(process.env.SMTP_SECURE || "false").toLowerCase() === "true",
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });
}

async function sendCredentialEmail(toEmail, fullName, temporaryPassword) {
  const transporter = createMailTransporter();

  if (!transporter) {
    return {
      sent: false,
      error: "SMTP is not configured. Set SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS in backend .env.",
    };
  }

  try {
    await transporter.verify();

    const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER;
    await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject: "Your Caregiver Account Credentials",
      text: `Hello ${fullName},\n\nYour caregiver account has been created.\nLogin email: ${toEmail}\nTemporary password: ${temporaryPassword}\n\nPlease change your password after first login.`,
    });

    return {
      sent: true,
      error: null,
    };
  } catch (error) {
    return {
      sent: false,
      error: error?.message || "Failed to send email.",
    };
  }
}

async function isCaregiverAssignedToSenior(caregiverId, seniorId) {
  const [rows] = await pool.query(
    "SELECT AssignmentID FROM Caregiver_Assignments WHERE CaregiverID = ? AND SeniorID = ? LIMIT 1",
    [caregiverId, seniorId]
  );

  return rows.length > 0;
}

async function ensureDatabaseSetup() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS Session_Logs (
      SessionLogID INT PRIMARY KEY AUTO_INCREMENT,
      UserID INT NOT NULL,
      Username VARCHAR(50) NOT NULL,
      Role ENUM('Admin', 'Caregiver') NOT NULL,
      LoginAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      LogoutAt DATETIME NULL,
      ClientIP VARCHAR(45) NULL,
      UserAgent VARCHAR(255) NULL,
      SessionStatus ENUM('Active', 'Ended') NOT NULL DEFAULT 'Active',
      FOREIGN KEY (UserID) REFERENCES AppUsers(UserID) ON DELETE CASCADE
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS Session_State (
      SessionStateID INT PRIMARY KEY,
      UserID INT NOT NULL,
      Username VARCHAR(50) NOT NULL,
      Role ENUM('Admin', 'Caregiver') NOT NULL,
      SessionToken VARCHAR(128) NOT NULL,
      UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (UserID) REFERENCES AppUsers(UserID) ON DELETE CASCADE
    )
  `);

  const [columns] = await pool.query(
    `
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'AppUsers'
        AND COLUMN_NAME IN ('MustChangePassword', 'SessionToken')
    `
  );

  const columnNames = columns.map((column) => column.COLUMN_NAME);

  if (!columnNames.includes("MustChangePassword")) {
    await pool.query("ALTER TABLE AppUsers ADD COLUMN MustChangePassword TINYINT(1) NOT NULL DEFAULT 0 AFTER IsActive");
  }

  if (!columnNames.includes("SessionToken")) {
    await pool.query("ALTER TABLE AppUsers ADD COLUMN SessionToken VARCHAR(128) NULL AFTER MustChangePassword");
  }
}

app.get("/api/health", async (req, res) => {
  const search = (req.query.search || "").trim();
  const status = (req.query.status || "").trim();

  const filters = [];
  const params = [];

  if (status) {
    filters.push("s.Status = ?");
    params.push(status);
  }

  if (search) {
    filters.push("(s.FullName LIKE ? OR CAST(hl.HeartRate AS CHAR) LIKE ? OR hl.BloodPressure LIKE ?)");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const whereClause = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const sql = `
    SELECT
      s.SeniorID,
      s.FullName,
      s.Age,
      s.Address,
      s.EmergencyContact,
      s.Status,
      c.CaregiverID AS CurrentCaregiverID,
      c.FullName AS CurrentCaregiverName,
      ca.AssignedAt AS CaregiverAssignedAt,
      hl.HeartRate,
      hl.BloodPressure,
      hl.LogTimestamp AS LastUpdated
    FROM Seniors s
    LEFT JOIN Caregiver_Assignments ca ON ca.AssignmentID = (
      SELECT ca2.AssignmentID
      FROM Caregiver_Assignments ca2
      WHERE ca2.SeniorID = s.SeniorID
      ORDER BY ca2.AssignedAt DESC, ca2.AssignmentID DESC
      LIMIT 1
    )
    LEFT JOIN Caregivers c ON c.CaregiverID = ca.CaregiverID
    LEFT JOIN Health_Logs hl ON hl.LogID = (
      SELECT h2.LogID
      FROM Health_Logs h2
      WHERE h2.SeniorID = s.SeniorID
      ORDER BY h2.LogTimestamp DESC, h2.LogID DESC
      LIMIT 1
    )
    ${whereClause}
    ORDER BY s.FullName ASC
  `;

  try {
    const [rows] = await pool.query(sql, params);
    const result = rows.map((row) => ({
      ...row,
      StatusBadge: mapStatusBadge(row.Status),
    }));
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch health records.", error: getDbErrorMessage(error) });
  }
});

app.post("/api/seniors", async (req, res) => {
  const rawFirstName = req.body.FirstName?.trim();
  const rawMiddleName = req.body.MiddleName?.trim() || null;
  const rawLastName = req.body.LastName?.trim();
  const fallbackFullName = req.body.FullName?.trim() || "";
  const splitName = splitFullName(fallbackFullName);

  const firstName = rawFirstName || splitName.firstName;
  const middleName = rawMiddleName || null;
  const lastName = rawLastName || splitName.lastName;
  const fullName = buildFullName(firstName, middleName, lastName);
  const emergencyContact = buildEmergencyContact(req.body.EmergencyContactName?.trim(), req.body.EmergencyContactNumber?.trim()) || req.body.EmergencyContact?.trim() || null;

  if (!firstName || !lastName || !req.body.Status) {
    return res.status(400).json({ message: "FirstName, LastName, and Status are required." });
  }

  try {
    let result;

    try {
      [result] = await pool.query(
        `
          INSERT INTO Seniors (FirstName, LastName, FullName, Age, Address, EmergencyContact, Status)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
        [firstName, lastName, fullName, req.body.Age || null, req.body.Address || null, emergencyContact, req.body.Status]
      );
    } catch (error) {
      if (error?.code !== "ER_BAD_FIELD_ERROR") {
        throw error;
      }

      [result] = await pool.query(
        `
          INSERT INTO Seniors (FullName, Age, Address, EmergencyContact, Status)
          VALUES (?, ?, ?, ?, ?)
        `,
        [fullName, req.body.Age || null, req.body.Address || null, emergencyContact, req.body.Status]
      );
    }

    res.status(201).json({ message: "Senior added successfully.", SeniorID: result.insertId });
  } catch (error) {
    res.status(500).json({ message: "Failed to add senior.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/seniors", async (_req, res) => {
  try {
    const [rows] = await pool.query("SELECT SeniorID, FullName, Status FROM Seniors ORDER BY FullName ASC");
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch seniors.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/seniors/:id", async (req, res) => {
  const seniorId = Number(req.params.id);

  if (!Number.isInteger(seniorId) || seniorId <= 0) {
    return res.status(400).json({ message: "Invalid SeniorID." });
  }

  try {
    const [rows] = await pool.query(
      "SELECT SeniorID, FullName, Status, EmergencyContact FROM Seniors WHERE SeniorID = ?",
      [seniorId]
    );

    if (!rows.length) {
      return res.status(404).json({ message: "Senior not found." });
    }

    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch senior.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/medications", async (req, res) => {
  const seniorId = req.query.seniorId ? Number(req.query.seniorId) : null;

  if (req.query.seniorId && (!Number.isInteger(seniorId) || seniorId <= 0)) {
    return res.status(400).json({ message: "Invalid seniorId." });
  }

  const filters = [];
  const params = [];

  if (seniorId) {
    filters.push("m.SeniorID = ?");
    params.push(seniorId);
  }

  const whereClause = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const sql = `
    SELECT
      m.MedID,
      m.SeniorID,
      s.FullName AS SeniorName,
      m.MedName,
      m.Dosage,
      m.Frequency,
      m.PrescribedBy
    FROM Medications m
    INNER JOIN Seniors s ON s.SeniorID = m.SeniorID
    ${whereClause}
    ORDER BY s.FullName ASC, m.MedID DESC
  `;

  try {
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch medications.", error: getDbErrorMessage(error) });
  }
});

app.post("/api/medications", async (req, res) => {
  const seniorId = Number(req.body.SeniorID);
  const medName = req.body.MedName?.trim();
  const dosage = req.body.Dosage?.trim() || null;
  const frequency = req.body.Frequency?.trim() || null;
  const prescribedBy = req.body.PrescribedBy?.trim() || null;

  if (!Number.isInteger(seniorId) || seniorId <= 0 || !medName) {
    return res.status(400).json({ message: "SeniorID and MedName are required." });
  }

  try {
    const [result] = await pool.query(
      "INSERT INTO Medications (SeniorID, MedName, Dosage, Frequency, PrescribedBy) VALUES (?, ?, ?, ?, ?)",
      [seniorId, medName, dosage, frequency, prescribedBy]
    );

    res.status(201).json({ message: "Medication added successfully.", MedID: result.insertId });
  } catch (error) {
    res.status(500).json({ message: "Failed to add medication.", error: getDbErrorMessage(error) });
  }
});

app.put("/api/medications/:id", async (req, res) => {
  const medId = Number(req.params.id);
  const seniorId = Number(req.body.SeniorID);
  const medName = req.body.MedName?.trim();
  const dosage = req.body.Dosage?.trim() || null;
  const frequency = req.body.Frequency?.trim() || null;
  const prescribedBy = req.body.PrescribedBy?.trim() || null;

  if (!Number.isInteger(medId) || medId <= 0) {
    return res.status(400).json({ message: "Invalid medication ID." });
  }

  if (!Number.isInteger(seniorId) || seniorId <= 0 || !medName) {
    return res.status(400).json({ message: "SeniorID and MedName are required." });
  }

  try {
    const [result] = await pool.query(
      "UPDATE Medications SET SeniorID = ?, MedName = ?, Dosage = ?, Frequency = ?, PrescribedBy = ? WHERE MedID = ?",
      [seniorId, medName, dosage, frequency, prescribedBy, medId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Medication not found." });
    }

    res.json({ message: "Medication updated successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to update medication.", error: getDbErrorMessage(error) });
  }
});

app.delete("/api/medications/:id", async (req, res) => {
  const medId = Number(req.params.id);

  if (!Number.isInteger(medId) || medId <= 0) {
    return res.status(400).json({ message: "Invalid medication ID." });
  }

  try {
    const [result] = await pool.query("DELETE FROM Medications WHERE MedID = ?", [medId]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Medication not found." });
    }

    res.json({ message: "Medication deleted successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete medication.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/caregivers", async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        c.CaregiverID,
        c.FullName,
        c.ContactNumber,
        c.Shift,
        u.Username AS LoginEmail
      FROM Caregivers c
      LEFT JOIN AppUsers u ON u.CaregiverID = c.CaregiverID AND u.Role = 'Caregiver' AND u.IsActive = 1
      ORDER BY c.FullName ASC
    `);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch caregivers.", error: getDbErrorMessage(error) });
  }
});

app.post("/api/caregivers", async (req, res) => {
  const firstName = req.body.FirstName?.trim();
  const middleName = req.body.MiddleName?.trim() || null;
  const lastName = req.body.LastName?.trim();
  const loginEmail = req.body.LoginEmail?.trim().toLowerCase();
  const contactNumber = req.body.ContactNumber?.trim() || null;
  const shift = req.body.Shift;

  if (!firstName || !lastName || !isGmailAddress(loginEmail)) {
    return res.status(400).json({ message: "FirstName, LastName, and a valid Gmail address are required." });
  }

  const fullName = buildFullName(firstName, middleName, lastName);

  const allowedShifts = ["Morning", "Afternoon", "Night"];
  const normalizedShift = allowedShifts.includes(shift) ? shift : null;
  const temporaryPassword = generateTemporaryPassword(10);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    let caregiverResult;

    try {
      [caregiverResult] = await connection.query(
        "INSERT INTO Caregivers (FirstName, MiddleName, LastName, FullName, ContactNumber, Shift) VALUES (?, ?, ?, ?, ?, ?)",
        [firstName, middleName, lastName, fullName, contactNumber, normalizedShift]
      );
    } catch (error) {
      if (error?.code !== "ER_BAD_FIELD_ERROR") {
        throw error;
      }

      [caregiverResult] = await connection.query(
        "INSERT INTO Caregivers (FullName, ContactNumber, Shift) VALUES (?, ?, ?)",
        [fullName, contactNumber, normalizedShift]
      );
    }

    const caregiverId = caregiverResult.insertId;

    const [existingUsers] = await connection.query(
      "SELECT UserID, Role, CaregiverID FROM AppUsers WHERE Username = ? LIMIT 1",
      [loginEmail]
    );

    if (existingUsers.length === 0) {
      await connection.query(
        "INSERT INTO AppUsers (Username, PasswordHash, Role, CaregiverID, MustChangePassword) VALUES (?, ?, 'Caregiver', ?, 1)",
        [loginEmail, temporaryPassword, caregiverId]
      );
    } else {
      const existingUser = existingUsers[0];

      if (existingUser.Role !== "Caregiver") {
        throw new Error("This email is already used by a non-caregiver account.");
      }

      if (existingUser.CaregiverID) {
        throw new Error("A caregiver account with this email already exists.");
      }

      await connection.query(
        "UPDATE AppUsers SET PasswordHash = ?, CaregiverID = ?, IsActive = 1, MustChangePassword = 1 WHERE UserID = ?",
        [temporaryPassword, caregiverId, existingUser.UserID]
      );
    }

    await connection.commit();

    const emailResult = await sendCredentialEmail(loginEmail, fullName, temporaryPassword);

    res.status(201).json({
      message: "Caregiver added successfully.",
      CaregiverID: caregiverId,
      LoginEmail: loginEmail,
      TemporaryPassword: temporaryPassword,
      EmailSent: emailResult.sent,
      EmailError: emailResult.error,
    });
  } catch (error) {
    try {
      await connection.rollback();
    } catch (_rollbackError) {
      // ignore rollback errors
    }

    res.status(500).json({ message: "Failed to add caregiver.", error: getDbErrorMessage(error) });
  } finally {
    connection.release();
  }
});

app.put("/api/caregivers/:id", async (req, res) => {
  const caregiverId = Number(req.params.id);
  const { FullName, ContactNumber, Shift } = req.body;

  if (!Number.isInteger(caregiverId) || caregiverId <= 0) {
    return res.status(400).json({ message: "Invalid caregiver ID." });
  }

  if (!FullName) {
    return res.status(400).json({ message: "FullName is required." });
  }

  const allowedShifts = ["Morning", "Afternoon", "Night"];
  const normalizedShift = Shift && allowedShifts.includes(Shift) ? Shift : null;
  const splitName = splitFullName(FullName.trim());

  try {
    let result;

    try {
      [result] = await pool.query(
        "UPDATE Caregivers SET FirstName = ?, MiddleName = NULL, LastName = ?, FullName = ?, ContactNumber = ?, Shift = ? WHERE CaregiverID = ?",
        [splitName.firstName, splitName.lastName || splitName.firstName, FullName.trim(), ContactNumber?.trim() || null, normalizedShift, caregiverId]
      );
    } catch (error) {
      if (error?.code !== "ER_BAD_FIELD_ERROR") {
        throw error;
      }

      [result] = await pool.query(
        "UPDATE Caregivers SET FullName = ?, ContactNumber = ?, Shift = ? WHERE CaregiverID = ?",
        [FullName.trim(), ContactNumber?.trim() || null, normalizedShift, caregiverId]
      );
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Caregiver not found." });
    }

    res.json({ message: "Caregiver updated successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to update caregiver.", error: getDbErrorMessage(error) });
  }
});

app.delete("/api/caregivers/:id", async (req, res) => {
  const caregiverId = Number(req.params.id);

  if (!Number.isInteger(caregiverId) || caregiverId <= 0) {
    return res.status(400).json({ message: "Invalid caregiver ID." });
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [assignedRows] = await connection.query(
      "SELECT COUNT(*) AS assignmentCount FROM Caregiver_Assignments WHERE CaregiverID = ?",
      [caregiverId]
    );

    if ((assignedRows[0]?.assignmentCount || 0) > 0) {
      await connection.rollback();
      return res.status(409).json({ message: "Unassign this caregiver from seniors before deleting." });
    }

    await connection.query("DELETE FROM Health_Logs WHERE CaregiverID = ?", [caregiverId]);
    await connection.query("DELETE FROM Visits WHERE CaregiverID = ?", [caregiverId]);

    await connection.query("DELETE FROM AppUsers WHERE CaregiverID = ?", [caregiverId]);

    const [result] = await connection.query("DELETE FROM Caregivers WHERE CaregiverID = ?", [caregiverId]);

    if (result.affectedRows === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Caregiver not found." });
    }

    await connection.commit();

    res.json({ message: "Caregiver deleted successfully." });
  } catch (error) {
    try {
      await connection.rollback();
    } catch (_rollbackError) {
      // ignore rollback failures
    }

    res.status(500).json({ message: "Failed to delete caregiver.", error: getDbErrorMessage(error) });
  } finally {
    connection.release();
  }
});

app.get("/api/assignments", async (_req, res) => {
  const sql = `
    SELECT
      a.AssignmentID,
      s.SeniorID,
      s.FullName AS SeniorName,
      s.EmergencyContact,
      c.CaregiverID,
      c.FullName AS CaregiverName,
      a.AssignedAt,
      a.Notes
    FROM Caregiver_Assignments a
    INNER JOIN Seniors s ON s.SeniorID = a.SeniorID
    INNER JOIN Caregivers c ON c.CaregiverID = a.CaregiverID
    ORDER BY a.AssignedAt DESC, a.AssignmentID DESC
  `;

  try {
    const [rows] = await pool.query(sql);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch assignments.", error: getDbErrorMessage(error) });
  }
});

app.post("/api/assignments", async (req, res) => {
  const seniorId = Number(req.body.SeniorID);
  const caregiverId = Number(req.body.CaregiverID);
  const notes = req.body.Notes?.trim() || null;

  if (!Number.isInteger(seniorId) || seniorId <= 0 || !Number.isInteger(caregiverId) || caregiverId <= 0) {
    return res.status(400).json({ message: "Valid SeniorID and CaregiverID are required." });
  }

  try {
    await pool.query("DELETE FROM Caregiver_Assignments WHERE SeniorID = ?", [seniorId]);

    const [result] = await pool.query(
      "INSERT INTO Caregiver_Assignments (SeniorID, CaregiverID, Notes) VALUES (?, ?, ?)",
      [seniorId, caregiverId, notes]
    );

    res.status(201).json({ message: "Caregiver assigned successfully.", AssignmentID: result.insertId });
  } catch (error) {
    res.status(500).json({ message: "Failed to assign caregiver.", error: getDbErrorMessage(error) });
  }
});

app.delete("/api/assignments/:id", async (req, res) => {
  const assignmentId = Number(req.params.id);

  if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
    return res.status(400).json({ message: "Invalid assignment ID." });
  }

  try {
    const [result] = await pool.query("DELETE FROM Caregiver_Assignments WHERE AssignmentID = ?", [assignmentId]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Assignment not found." });
    }

    res.json({ message: "Assignment removed successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to remove assignment.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/caregiver-dashboard", async (req, res) => {
  const caregiverId = Number(req.query.caregiverId);

  if (!Number.isInteger(caregiverId) || caregiverId <= 0) {
    return res.status(400).json({ message: "Valid caregiverId is required." });
  }

  const sql = `
    SELECT
      s.SeniorID,
      s.FullName,
      s.Age,
      s.Status,
      hl.HeartRate,
      hl.BloodPressure,
      hl.Temperature,
      hl.LogTimestamp AS LastUpdated,
      (SELECT COUNT(*) FROM Medications m WHERE m.SeniorID = s.SeniorID) AS MedicationCount,
      (SELECT COUNT(*) FROM Visits v WHERE v.SeniorID = s.SeniorID AND v.CaregiverID = ca.CaregiverID) AS VisitCount,
      (SELECT MAX(v2.VisitDate) FROM Visits v2 WHERE v2.SeniorID = s.SeniorID AND v2.CaregiverID = ca.CaregiverID) AS LastVisitAt,
      CASE
        WHEN hl.HeartRate >= 110 OR hl.Temperature >= 38.00 THEN 'Critical'
        WHEN hl.HeartRate BETWEEN 95 AND 109 THEN 'Monitoring'
        ELSE 'Stable'
      END AS AlertLevel
    FROM Caregiver_Assignments ca
    INNER JOIN Seniors s ON s.SeniorID = ca.SeniorID
    LEFT JOIN Health_Logs hl ON hl.LogID = (
      SELECT h2.LogID
      FROM Health_Logs h2
      WHERE h2.SeniorID = s.SeniorID
      ORDER BY h2.LogTimestamp DESC, h2.LogID DESC
      LIMIT 1
    )
    WHERE ca.CaregiverID = ?
    ORDER BY s.FullName ASC
  `;

  try {
    const [rows] = await pool.query(sql, [caregiverId]);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch caregiver dashboard.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/caregiver-medications", async (req, res) => {
  const seniorId = Number(req.query.seniorId);

  if (!Number.isInteger(seniorId) || seniorId <= 0) {
    return res.status(400).json({ message: "Valid seniorId is required." });
  }

  try {
    const [rows] = await pool.query(
      "SELECT MedName, Dosage, Frequency, PrescribedBy FROM Medications WHERE SeniorID = ? ORDER BY MedID DESC",
      [seniorId]
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch medications.", error: getDbErrorMessage(error) });
  }
});

app.post("/api/caregiver-health-logs", async (req, res) => {
  const caregiverId = Number(req.body.CaregiverID);
  const seniorId = Number(req.body.SeniorID);
  const heartRate = Number(req.body.HeartRate);
  const bloodPressure = (req.body.BloodPressure || "").trim();
  const temperature = Number(req.body.Temperature);
  const notes = req.body.Notes?.trim() || null;

  if (!Number.isInteger(caregiverId) || caregiverId <= 0 || !Number.isInteger(seniorId) || seniorId <= 0) {
    return res.status(400).json({ message: "Valid CaregiverID and SeniorID are required." });
  }

  if (!bloodPressure) {
    return res.status(400).json({ message: "BloodPressure is required." });
  }

  if (!(await isCaregiverAssignedToSenior(caregiverId, seniorId))) {
    return res.status(403).json({ message: "Caregiver is not assigned to this senior." });
  }

  try {
    const [result] = await pool.query(
      "INSERT INTO Health_Logs (SeniorID, CaregiverID, HeartRate, BloodPressure, Temperature, Notes) VALUES (?, ?, ?, ?, ?, ?)",
      [seniorId, caregiverId, Number.isFinite(heartRate) ? heartRate : null, bloodPressure, Number.isFinite(temperature) ? temperature : null, notes]
    );

    res.status(201).json({ message: "Health log saved successfully.", LogID: result.insertId });
  } catch (error) {
    res.status(500).json({ message: "Failed to save health log.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/caregiver-health-logs", async (req, res) => {
  const caregiverId = Number(req.query.caregiverId);

  if (!Number.isInteger(caregiverId) || caregiverId <= 0) {
    return res.status(400).json({ message: "Valid caregiverId is required." });
  }

  try {
    const sql = `
      SELECT
        hl.LogID,
        hl.SeniorID,
        s.FullName AS SeniorName,
        hl.HeartRate,
        hl.BloodPressure,
        hl.Temperature,
        hl.Notes,
        hl.LogTimestamp
      FROM Health_Logs hl
      INNER JOIN Seniors s ON s.SeniorID = hl.SeniorID
      WHERE hl.CaregiverID = ?
      ORDER BY hl.LogTimestamp DESC
    `;
    const [rows] = await pool.query(sql, [caregiverId]);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch health logs.", error: getDbErrorMessage(error) });
  }
});

app.post("/api/caregiver-visits", async (req, res) => {
  const caregiverId = Number(req.body.CaregiverID);
  const seniorId = Number(req.body.SeniorID);
  const rawVisitorName = req.body.VisitorName?.trim() || null;
  let visitorName = rawVisitorName;
  let visitorContactNumber = req.body.VisitorContactNumber?.trim() || null;
  const remarks = req.body.Remarks?.trim();
  const followUpDate = req.body.FollowUpDate || null;

  // Normalize visit status to values allowed by Visits enum.
  const statusInput = String(req.body.VisitStatus || "Completed").trim().toLowerCase();
  const visitStatusMap = {
    completed: "Completed",
    missed: "Missed",
    pending: "Pending",
    rescheduled: "Pending",
  };
  const visitStatus = visitStatusMap[statusInput] || "Completed";

  // If UI sends "Name - Contact", split and store in separate columns.
  if (visitorName && visitorName.includes(" - ")) {
    const splitIndex = visitorName.lastIndexOf(" - ");
    const parsedName = visitorName.slice(0, splitIndex).trim();
    const parsedContact = visitorName.slice(splitIndex + 3).trim();
    visitorName = parsedName || null;
    if (!visitorContactNumber) {
      visitorContactNumber = parsedContact || null;
    }
  }

  if (!Number.isInteger(caregiverId) || caregiverId <= 0 || !Number.isInteger(seniorId) || seniorId <= 0) {
    return res.status(400).json({ message: "Valid CaregiverID and SeniorID are required." });
  }

  if (!remarks) {
    return res.status(400).json({ message: "Remarks are required." });
  }

  if (!(await isCaregiverAssignedToSenior(caregiverId, seniorId))) {
    return res.status(403).json({ message: "Caregiver is not assigned to this senior." });
  }

  try {
    try {
      const [result] = await pool.query(
        "INSERT INTO Visits (SeniorID, CaregiverID, VisitorName, VisitorContactNumber, VisitDate, Remarks, FollowUpDate, VisitStatus) VALUES (?, ?, ?, ?, NOW(), ?, ?, ?)",
        [seniorId, caregiverId, visitorName, visitorContactNumber, remarks, followUpDate, visitStatus]
      );

      return res.status(201).json({ message: "Visit saved successfully.", VisitID: result.insertId });
    } catch (error) {
      if (error?.code !== "ER_BAD_FIELD_ERROR") {
        throw error;
      }

      const [result] = await pool.query(
        "INSERT INTO Visits (SeniorID, CaregiverID, VisitDate, Remarks, FollowUpDate, VisitStatus) VALUES (?, ?, NOW(), ?, ?, ?)",
        [seniorId, caregiverId, remarks, followUpDate, visitStatus]
      );

      return res.status(201).json({ message: "Visit saved successfully.", VisitID: result.insertId });
    }
  } catch (error) {
    res.status(500).json({ message: "Failed to save visit.", error: getDbErrorMessage(error) });
  }
});

app.post("/api/login", async (req, res) => {
  const { Username, Password } = req.body;

  if (!requireString(Username) || !requireString(Password)) {
    return res.status(400).json({ message: "Username and Password are required." });
  }

  try {
    const [rows] = await pool.query(
      "SELECT UserID, Username, Role, CaregiverID, MustChangePassword FROM AppUsers WHERE Username = ? AND PasswordHash = ? AND IsActive = 1 LIMIT 1",
      [Username.trim(), Password]
    );

    if (!rows.length) {
      return res.status(401).json({ message: "Invalid login credentials." });
    }

    const user = rows[0];
    const sessionToken = generateSessionToken();

    await pool.query(
      `
        INSERT INTO Session_State (SessionStateID, UserID, Username, Role, SessionToken)
        VALUES (1, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          UserID = VALUES(UserID),
          Username = VALUES(Username),
          Role = VALUES(Role),
          SessionToken = VALUES(SessionToken)
      `,
      [user.UserID, user.Username, user.Role, sessionToken]
    );

    await pool.query(
      `
        INSERT INTO Session_Logs (UserID, Username, Role, ClientIP, UserAgent)
        VALUES (?, ?, ?, ?, ?)
      `,
      [user.UserID, user.Username, user.Role, req.ip || null, req.get("user-agent") || null]
    );

    res.json({
      message: "Login successful.",
      user: {
        ...user,
        SessionToken: sessionToken,
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to login.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/session/validate", async (req, res) => {
  const userId = Number(req.query.UserID);
  const sessionToken = req.query.SessionToken?.trim();

  if (!Number.isInteger(userId) || userId <= 0 || !requireString(sessionToken)) {
    return res.status(400).json({ active: false, message: "Valid UserID and SessionToken are required." });
  }

  try {
    const [rows] = await pool.query(
      "SELECT UserID, Username, Role, CaregiverID, MustChangePassword, SessionToken FROM Session_State WHERE SessionStateID = 1 LIMIT 1"
    );

    if (!rows.length || rows[0].UserID !== userId || rows[0].SessionToken !== sessionToken) {
      return res.status(401).json({ active: false, message: "Session is no longer active." });
    }

    res.json({
      active: true,
      user: {
        UserID: rows[0].UserID,
        Username: rows[0].Username,
        Role: rows[0].Role,
        CaregiverID: rows[0].CaregiverID,
        MustChangePassword: Boolean(rows[0].MustChangePassword),
        SessionToken: rows[0].SessionToken,
      },
    });
  } catch (error) {
    res.status(500).json({ active: false, message: "Failed to validate session.", error: getDbErrorMessage(error) });
  }
});

app.post("/api/change-password", async (req, res) => {
  const userId = Number(req.body.UserID);
  const currentPassword = req.body.CurrentPassword?.trim();
  const newPassword = req.body.NewPassword?.trim();

  if (!Number.isInteger(userId) || userId <= 0 || !requireString(currentPassword) || !requireString(newPassword)) {
    return res.status(400).json({ message: "UserID, CurrentPassword, and NewPassword are required." });
  }

  if (newPassword.length < 4) {
    return res.status(400).json({ message: "New password must be at least 4 characters long." });
  }

  try {
    const [rows] = await pool.query(
      "SELECT UserID, Username, Role, CaregiverID, PasswordHash FROM AppUsers WHERE UserID = ? AND IsActive = 1 LIMIT 1",
      [userId]
    );

    if (!rows.length) {
      return res.status(404).json({ message: "User not found." });
    }

    const user = rows[0];

    if (user.PasswordHash !== currentPassword) {
      return res.status(401).json({ message: "Current password is incorrect." });
    }

    await pool.query("UPDATE AppUsers SET PasswordHash = ?, MustChangePassword = 0 WHERE UserID = ?", [newPassword, userId]);

    res.json({
      message: "Password updated successfully.",
      user: {
        UserID: user.UserID,
        Username: user.Username,
        Role: user.Role,
        CaregiverID: user.CaregiverID,
        MustChangePassword: false,
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to change password.", error: getDbErrorMessage(error) });
  }
});

app.put("/api/seniors/:id", async (req, res) => {
  const seniorId = Number(req.params.id);
  const rawFirstName = req.body.FirstName?.trim();
  const rawMiddleName = req.body.MiddleName?.trim() || null;
  const rawLastName = req.body.LastName?.trim();
  const fallbackFullName = req.body.FullName?.trim() || "";
  const splitName = splitFullName(fallbackFullName);

  const firstName = rawFirstName || splitName.firstName;
  const middleName = rawMiddleName || null;
  const lastName = rawLastName || splitName.lastName;
  const fullName = buildFullName(firstName, middleName, lastName);
  const status = req.body.Status;
  const emergencyContact = buildEmergencyContact(req.body.EmergencyContactName?.trim(), req.body.EmergencyContactNumber?.trim()) || req.body.EmergencyContact?.trim() || null;

  if (!Number.isInteger(seniorId) || seniorId <= 0) {
    return res.status(400).json({ message: "Invalid senior ID." });
  }

  if (!firstName || !lastName || !status) {
    return res.status(400).json({ message: "FirstName, LastName, and Status are required." });
  }

  try {
    let result;

    try {
      [result] = await pool.query(
        `
          UPDATE Seniors
          SET FirstName = ?,
              LastName = ?,
              FullName = ?,
              Age = ?,
              Address = ?,
              EmergencyContact = ?,
              Status = ?
          WHERE SeniorID = ?
        `,
        [
          firstName,
          lastName,
          fullName,
          req.body.Age || null,
          req.body.Address || null,
          emergencyContact,
          status,
          seniorId,
        ]
      );
    } catch (error) {
      if (error?.code !== "ER_BAD_FIELD_ERROR") {
        throw error;
      }

      [result] = await pool.query(
        `
          UPDATE Seniors
          SET FullName = ?,
              Age = ?,
              Address = ?,
              EmergencyContact = ?,
              Status = ?
          WHERE SeniorID = ?
        `,
        [
          fullName,
          req.body.Age || null,
          req.body.Address || null,
          emergencyContact,
          status,
          seniorId,
        ]
      );
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Senior not found." });
    }

    res.json({ message: "Senior updated successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to update senior.", error: getDbErrorMessage(error) });
  }
});

app.delete("/api/seniors/:id", async (req, res) => {
  const seniorId = Number(req.params.id);

  if (!Number.isInteger(seniorId) || seniorId <= 0) {
    return res.status(400).json({ message: "Invalid senior ID." });
  }

  try {
    const [result] = await pool.query("DELETE FROM Seniors WHERE SeniorID = ?", [seniorId]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Senior not found." });
    }

    res.json({ message: "Senior deleted successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete senior.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/reports/caregiver-visits/summary", async (_req, res) => {
  const sql = `
    SELECT
      (SELECT COUNT(*) FROM Seniors) AS TotalSeniors,
      (SELECT ROUND(AVG(HeartRate), 0) FROM Health_Logs) AS AverageHeartRate,
      (SELECT COUNT(*) FROM Visits) AS TotalVisits
  `;

  try {
    const [rows] = await pool.query(sql);
    res.json(rows[0]);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch summary report.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/reports/caregiver-visits/cte-summary", async (_req, res) => {
  const sql = `
    WITH caregiver_visit_totals AS (
      SELECT
        c.CaregiverID,
        c.FullName AS CaregiverName,
        COUNT(v.VisitID) AS VisitCount
      FROM Caregivers c
      LEFT JOIN Visits v ON v.CaregiverID = c.CaregiverID
      GROUP BY c.CaregiverID, c.FullName
    )
    SELECT
      CaregiverName,
      VisitCount
    FROM caregiver_visit_totals
    ORDER BY VisitCount DESC, CaregiverName ASC
    LIMIT 1
  `;

  try {
    const [rows] = await pool.query(sql);
    const result = rows[0] || { CaregiverName: "No data", VisitCount: 0 };
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch CTE summary report.", error: getDbErrorMessage(error) });
  }
});

app.get("/api/reports/caregiver-visits", async (_req, res) => {
  const sql = `
    SELECT
      s.FullName AS SeniorName,
      c.FullName AS CaregiverName,
      v.VisitorName,
      v.VisitDate,
      hl.HeartRate,
      hl.BloodPressure,
      v.Remarks
    FROM Visits v
    INNER JOIN Seniors s ON s.SeniorID = v.SeniorID
    LEFT JOIN Caregivers c ON c.CaregiverID = v.CaregiverID
    LEFT JOIN Health_Logs hl ON hl.LogID = (
      SELECT h2.LogID
      FROM Health_Logs h2
      WHERE h2.SeniorID = s.SeniorID
      ORDER BY ABS(TIMESTAMPDIFF(SECOND, h2.LogTimestamp, v.VisitDate)) ASC, h2.LogID DESC
      LIMIT 1
    )
    ORDER BY v.VisitDate DESC
  `;

  try {
    const [rows] = await pool.query(sql);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch caregiver visit report.", error: getDbErrorMessage(error) });
  }
});

const frontendPath = path.join(__dirname, "..", "..", "frontend");
app.use(express.static(frontendPath));

app.get("/", (_req, res) => {
  res.sendFile(path.join(frontendPath, "pages", "auth", "login.html"));
});

app.get("/login.html", (_req, res) => {
  res.redirect("/pages/auth/login.html");
});

ensureDatabaseSetup()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Database setup failed:", error.message || error);
    process.exit(1);
  });
