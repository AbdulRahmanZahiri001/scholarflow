-- Run every file in migrations/ first.
-- Replace the address with the login email of the intended administrator.

update public.student_profiles
set is_admin = true,
    updated_at = now()
from auth.users
where users.id = student_profiles.id
  and lower(users.email) = lower('admin@example.com');
