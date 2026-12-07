-- ============================================================
--  تغيير كلمة سر الطالب من لوحة التحكم — من غير Edge Function
--  شغّله في Supabase: SQL Editor ← New query ← الزق ← Run
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

create or replace function public.admin_set_password(p_user uuid, p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'الحساب ده مش حساب مدرس';
  end if;

  if p_user is null then
    raise exception 'الطالب مش محدد';
  end if;

  if p_password is null or length(p_password) < 6 then
    raise exception 'كلمة السر 6 حروف على الأقل';
  end if;

  if length(p_password) > 72 then
    raise exception 'كلمة السر طويلة أوي، خليها أقل من 72 حرف';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'الطالب مش موجود';
  end if;

  update auth.users
     set encrypted_password = crypt(p_password, gen_salt('bf', 10)),
         updated_at         = now()
   where id = p_user;

  -- ١) نلفّ توكن الجلسة بتاعتنا: أي جهاز مفتوح هيتقفل في خلال ثواني
  update public.sessions
     set active = false,
         token  = encode(gen_random_bytes(24), 'hex')
   where user_id = p_user;

  -- ٢) ونمسح جلسات سوبابيز نفسها (توكنات الدخول والتحديث)
  --    كده مفيش جهاز يقدر يفضل داخل بكلمة السر القديمة
  begin
    delete from auth.refresh_tokens where user_id = p_user::text;
  exception when others then null;
  end;

  begin
    delete from auth.sessions where user_id = p_user;
  exception when others then null;
  end;
end;
$$;

revoke execute on function public.admin_set_password(uuid, text) from public, anon;
grant  execute on function public.admin_set_password(uuid, text) to authenticated;
