-- Allow the signup screen to read only the public boolean feature-state list.
grant execute on function public.get_veyra_public_platform_state() to anon, authenticated;
