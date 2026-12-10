-- An editor who can prepare articles but cannot publish them. A new enum value must be committed before it can be used,
-- so it has its own migration.
alter type public.member_role add value if not exists 'admin_editor';
