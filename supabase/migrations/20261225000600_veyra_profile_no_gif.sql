-- Restrict Veyra profile media uploads to static image formats only.
update storage.buckets
set allowed_mime_types = array['image/jpeg','image/png','image/webp']
where id = 'profile-media';
