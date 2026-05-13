const mysql = require("mysql2/promise");

async function updateDatabase() {
	let connection;

	try {
		connection = await mysql.createConnection({
			host: "localhost",
			user: "root",
			password: "",
			database: "senior_monitoring_db",
		});

		console.log("Connected to database");

		const [visitColumns] = await connection.query(`
			SELECT COLUMN_NAME
			FROM INFORMATION_SCHEMA.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE()
				AND TABLE_NAME = 'Visits'
				AND COLUMN_NAME = 'VisitorName'
		`);

		if (visitColumns.length === 0) {
			console.log("Adding VisitorName column to Visits...");
			await connection.query("ALTER TABLE Visits ADD COLUMN VisitorName VARCHAR(100) NULL AFTER CaregiverID");
		}

		console.log("Database updated successfully!");
	} catch (error) {
		console.error("Error:", error.message);
		process.exitCode = 1;
	} finally {
		if (connection) {
			await connection.end();
		}
	}
}

updateDatabase();
