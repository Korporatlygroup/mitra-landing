-- The two existing platform super administrators may review and publish government
-- content at normal sign-in. Every other admin permission still requires AAL2.
-- Role grants, account status, organisation status and two-person review remain enforced.
create or replace function private.has_permission(p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.organisations o on o.id = m.org_id
    join public.role_permissions rp on rp.role = m.role and rp.permission = p_permission
    join auth.users u on u.id = m.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until < now())
    where m.org_id = p_org
      and m.user_id = auth.uid()
      and m.status = 'active'
      and o.status = 'active'
      and (
        not private.requires_mfa(m.role, o.type)
        or private.current_aal() = 'aal2'
        or (
          o.type = 'mitra'
          and m.role = 'admin_super'
          and p_permission in ('gov:view', 'gov:review', 'gov:publish')
        )
      )
  )
$$;
