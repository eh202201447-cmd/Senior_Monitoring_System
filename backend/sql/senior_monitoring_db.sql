CREATE DATABASE IF NOT EXISTS senior_monitoring_db;
USE senior_monitoring_db;

-- 1. Seniors: The main entity
CREATE TABLE Seniors (
    SeniorID INT PRIMARY KEY AUTO_INCREMENT,
    FirstName VARCHAR(50) NOT NULL,
    LastName VARCHAR(50) NOT NULL,
    FullName VARCHAR(100) NOT NULL,
    Age INT,
    Address TEXT,
    EmergencyContact VARCHAR(50),
    Status ENUM('Stable', 'Critical', 'Monitoring') DEFAULT 'Stable'
);

-- 2. Caregivers: Staff/Family entity
CREATE TABLE Caregivers (
    CaregiverID INT PRIMARY KEY AUTO_INCREMENT,
    FirstName VARCHAR(50) NOT NULL,
    MiddleName VARCHAR(50) NULL,
    LastName VARCHAR(50) NOT NULL,
    FullName VARCHAR(100) NOT NULL,
    ContactNumber VARCHAR(20),
    Shift ENUM('Morning', 'Afternoon', 'Night')
);

-- 3. Health_Logs: Supporting Aggregation and Subqueries
CREATE TABLE Health_Logs (
    LogID INT PRIMARY KEY AUTO_INCREMENT,
    SeniorID INT,
    CaregiverID INT NULL,
    HeartRate INT,
    BloodPressure VARCHAR(20),
    Temperature DECIMAL(4,2),
    Notes TEXT,
    LogTimestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (SeniorID) REFERENCES Seniors(SeniorID) ON DELETE CASCADE,
    FOREIGN KEY (CaregiverID) REFERENCES Caregivers(CaregiverID) ON DELETE SET NULL
);

-- 4. Medications: Tracking prescriptions
CREATE TABLE Medications (
    MedID INT PRIMARY KEY AUTO_INCREMENT,
    SeniorID INT,
    MedName VARCHAR(100),
    Dosage VARCHAR(50),
    Frequency VARCHAR(50),
    PrescribedBy VARCHAR(100),
    FOREIGN KEY (SeniorID) REFERENCES Seniors(SeniorID) ON DELETE CASCADE
);

-- 5. Visits: The bridge table for 3+ Table JOINs
CREATE TABLE Visits (
    VisitID INT PRIMARY KEY AUTO_INCREMENT,
    SeniorID INT,
    CaregiverID INT,
    VisitorName VARCHAR(100),
    VisitorContactNumber VARCHAR(20) NULL,
    VisitorRelationship VARCHAR(50) NULL,
    VisitDate DATETIME DEFAULT CURRENT_TIMESTAMP,
    Remarks TEXT,
    FollowUpDate DATE NULL,
    VisitStatus ENUM('Completed', 'Pending', 'Missed') DEFAULT 'Completed',
    FOREIGN KEY (SeniorID) REFERENCES Seniors(SeniorID) ON DELETE CASCADE,
    FOREIGN KEY (CaregiverID) REFERENCES Caregivers(CaregiverID) ON DELETE SET NULL
);

-- 6. Caregiver_Assignments: Admin assignment of caregiver to seniors
CREATE TABLE Caregiver_Assignments (
    AssignmentID INT PRIMARY KEY AUTO_INCREMENT,
    SeniorID INT NOT NULL,
    CaregiverID INT NOT NULL,
    AssignedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    Notes TEXT,
    FOREIGN KEY (SeniorID) REFERENCES Seniors(SeniorID) ON DELETE CASCADE,
    FOREIGN KEY (CaregiverID) REFERENCES Caregivers(CaregiverID) ON DELETE CASCADE
);

CREATE TABLE AppUsers (
    UserID INT PRIMARY KEY AUTO_INCREMENT,
    Username VARCHAR(50) NOT NULL UNIQUE,
    PasswordHash VARCHAR(255) NOT NULL,
    Role ENUM('Admin', 'Caregiver') NOT NULL,
    CaregiverID INT NULL,
    IsActive TINYINT(1) NOT NULL DEFAULT 1,
    MustChangePassword TINYINT(1) NOT NULL DEFAULT 0,
    SessionToken VARCHAR(128) NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (CaregiverID) REFERENCES Caregivers(CaregiverID) ON DELETE SET NULL
);

CREATE TABLE Session_Logs (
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
);

CREATE TABLE Session_State (
    SessionStateID INT PRIMARY KEY,
    UserID INT NOT NULL,
    Username VARCHAR(50) NOT NULL,
    Role ENUM('Admin', 'Caregiver') NOT NULL,
    SessionToken VARCHAR(128) NOT NULL,
    UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (UserID) REFERENCES AppUsers(UserID) ON DELETE CASCADE
);

INSERT INTO Seniors (FirstName, LastName, FullName, Age, Address, EmergencyContact, Status)
VALUES
    ('Juan', 'Dela Cruz', 'Juan Dela Cruz', 78, 'Street 1, City', '09171111111', 'Stable'),
    ('Lourdes', 'Reyes', 'Lourdes Reyes', 81, 'Street 2, City', '09172222222', 'Monitoring');

INSERT INTO Health_Logs (SeniorID, HeartRate, BloodPressure, Temperature)
VALUES
    (1, 78, '120/80', 36.70),
    (2, 99, '135/88', 37.20);

INSERT INTO Medications (SeniorID, MedName, Dosage, Frequency, PrescribedBy)
VALUES
    (1, 'Amlodipine', '5mg', 'Once daily', 'Dr. Santos'),
    (1, 'Multivitamins', '1 tablet', 'Once daily', 'Dr. Santos'),
    (2, 'Metformin', '500mg', 'Twice daily', 'Dr. Reyes');

INSERT INTO Caregivers (FirstName, MiddleName, LastName, FullName, ContactNumber, Shift)
VALUES
    ('Ana', NULL, 'Ramos', 'Ana Ramos', '09173333333', 'Morning'),
    ('Carlo', NULL, 'Medina', 'Carlo Medina', '09174444444', 'Afternoon');

INSERT INTO Caregiver_Assignments (SeniorID, CaregiverID, Notes)
VALUES
    (1, 1, 'Primary caregiver assignment'),
    (2, 2, 'Primary caregiver assignment');

INSERT INTO Visits (SeniorID, CaregiverID, Remarks)
VALUES
    (1, 1, 'Regular morning visit completed.'),
    (2, 2, 'Follow-up visit scheduled.');

INSERT INTO AppUsers (Username, PasswordHash, Role, CaregiverID)
VALUES
    ('admin1', 'admin123', 'Admin', NULL),
    ('caregiver_ana', 'caregiver123', 'Caregiver', 1),
    ('caregiver_carlo', 'caregiver123', 'Caregiver', 2);