Senior Monitoring Backend

Final Project Requirements

This project is built to satisfy the following course requirements:

1. A complete database design with the core entities for Seniors, Caregivers, Health Logs, Medications, Visits, Caregiver Assignments, App Users, Session Logs, and Session State.
2. An ERD and relational mapping that supports one-to-many relationships and bridge-table usage for visit and assignment workflows.
3. SQL features that include JOINs, 3+ table JOINs, subqueries, CTE-based reporting, and aggregation logic such as `COUNT`, `AVG`, and summary queries.
4. Full CRUD support for the main records used by the system.
5. Role-based login and session handling for Admin and Caregiver accounts.
6. Frontend pages for authentication, dashboards, senior management, caregiver workflows, and reports.
7. Database seeding and test data for demonstrating the application features during grading.

Setup

1. Make sure MySQL is running locally and create the database and tables by running `backend/sql/senior_monitoring_db.sql` in MySQL.
2. In this folder, copy `.env.example` to `.env` and update the database credentials if needed.
3. Install dependencies:
   - `npm install`
4. Start the API server in development mode:
   - `npm run dev`

If the server fails with a database connection error, double-check that MySQL is running and that the values in `.env` match your local setup.

API Endpoints

- `POST /api/seniors`
- `GET /api/health?search=&status=`
- `PUT /api/seniors/:id`
- `DELETE /api/seniors/:id`
- `GET /api/reports/caregiver-visits/summary`
- `GET /api/reports/caregiver-visits`

The server also serves static frontend files from `../frontend`.
