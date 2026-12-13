-- A buyer may delete a request that was never sent. Only drafts: a published request, or one that has any reply, conversation or
-- quotation, is kept (those are records the other side relies on). The private contact row and unsent suggestions go with the draft
-- through the existing "on delete cascade" keys.

create function public.delete_request_draft(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  r public.buyer_requests;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  select * into r from public.buyer_requests where id = p_request for update;
  -- another organisation's request answers exactly like one that does not exist
  if r.id is null or not private.has_permission(r.buyer_org_id, 'request:post') then perform private.raise_error('not_found'); end if;
  if r.status <> 'draft' or r.submitted_at is not null then perform private.raise_error('conflict', 'request_not_draft'); end if;
  if exists (select 1 from public.enquiries e where e.buyer_request_id = r.id)
     or exists (select 1 from public.request_seller_matches m where m.request_id = r.id and m.invited_at is not null)
     or exists (select 1 from public.content_reports c where c.request_id = r.id) then
    perform private.raise_error('conflict', 'request_has_activity');
  end if;
  perform private.check_rate_limit('reqdelete:' || v_user, 60, interval '1 hour');
  delete from public.buyer_requests where id = r.id;
  perform private.write_audit('request.draft_deleted', r.buyer_org_id, 'buyer_request', r.id::text, '{}'::jsonb);
end;
$$;

revoke all on function public.delete_request_draft(uuid) from public, anon, authenticated, service_role;
grant execute on function public.delete_request_draft(uuid) to authenticated;
