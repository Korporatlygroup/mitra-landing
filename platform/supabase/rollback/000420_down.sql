-- Rollback for 20260701000420_post_community.sql. Removes the community functions so nothing can be liked, followed or commented.
-- Tables, rows and the scan columns are kept, and documents stay held until scanned clean. Deploy the earlier app first.
begin;
drop function if exists public.get_post_social(uuid[]), public.get_post_comments(uuid, integer, integer),
  public.get_post_feed(text, integer, integer), public.get_business_follow(text), public.set_business_follow(text, boolean),
  public.set_post_like(uuid, boolean), public.set_post_save(uuid, boolean), public.add_post_comment(uuid, uuid, text),
  public.edit_post_comment(uuid, text), public.delete_post_comment(uuid), public.report_post_comment(uuid, public.report_reason),
  public.admin_list_post_comments(text), public.admin_moderate_post_comment(uuid, text, text);
commit;
