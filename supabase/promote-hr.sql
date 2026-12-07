-- ---------------------------------------------------------------------------
-- Make an existing account an HR user.
-- ---------------------------------------------------------------------------
-- HR users prepare salary slips and submit them for admin approval (the /hr
-- section). There is no self-service HR sign-up: an admin first creates the
-- person as a normal employee through the admin "Add employee" screen, then you
-- promote that account to HR by running this against the Supabase database
-- (SQL editor in the Supabase dashboard, or psql).
--
-- 1. Make sure schema.sql has been re-run so 'HR' is an allowed role and the
--    salary_slips approval columns exist.
-- 2. Replace the email below with the HR person's email, then run it.
--
-- Roles are: 'EMPLOYEE', 'ADMIN', 'TEAM_LEAD', 'HR'.

update public.profiles
set role = 'HR'
where email = 'REPLACE_WITH_HR_EMAIL@example.com';

-- Confirm it applied (should show the row with role = HR):
select id, full_name, email, role
from public.profiles
where email = 'REPLACE_WITH_HR_EMAIL@example.com';

-- To undo (demote back to a regular employee):
-- update public.profiles set role = 'EMPLOYEE'
-- where email = 'REPLACE_WITH_HR_EMAIL@example.com';
