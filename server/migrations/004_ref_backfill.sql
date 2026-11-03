-- реферальные коды для уже зарегистрированных игроков
update users set ref_code = 'K' || upper(substr(md5(random()::text || id::text), 1, 6)) where ref_code is null;
