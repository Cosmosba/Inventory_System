-- Make employees.employeeNumber optional.
--
-- Project decision: Employee Number is optional throughout the system. NSS
-- personnel and other staff without an official number are registered with
-- NULL. The internal UUID (employees.id) remains the permanent identifier for
-- every relationship (users, asset assignments, stock movements, history).
--
-- Existing rows are not modified: every existing employee number is preserved.

ALTER TABLE "employees" ALTER COLUMN "employeeNumber" DROP NOT NULL;

-- The existing unique index "employees_employeeNumber_key" is deliberately
-- retained. PostgreSQL treats NULLs as distinct in unique indexes, so any
-- number of employees may have no number while every non-null number remains
-- unique.

-- A missing number must be NULL, never a blank string: blank strings would
-- collide with each other under the unique index and would be matchable as
-- if they were real numbers. Applications normalise blank input to NULL;
-- this constraint is the database-level guarantee. '\S' requires at least one
-- non-whitespace character, so spaces, tabs and newlines alone are rejected
-- (btrim() would only strip spaces).
-- (If this statement fails, the table already contains blank numbers that
-- must be reviewed manually; no data is changed automatically.)
ALTER TABLE "employees"
  ADD CONSTRAINT "employees_employeeNumber_not_blank"
  CHECK ("employeeNumber" IS NULL OR "employeeNumber" ~ '\S');
