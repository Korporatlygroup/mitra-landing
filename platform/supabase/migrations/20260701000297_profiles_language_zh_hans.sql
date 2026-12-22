-- Simplified Chinese (zh-Hans) joins en/ta/ms as a profile language. Additive: widens a check constraint only; no data change.
alter table public.profiles drop constraint profiles_language_check;
alter table public.profiles add constraint profiles_language_check check (language in ('en', 'ta', 'ms', 'zh-Hans'));
