-- Packs con descuento fijo, para cualquier zona y combinando gustos: 3 cajas 10 %, 5 cajas 15 %.
-- Usa la promo de la tienda (se edita o apaga en Ajustes → Promoción). Sin fecha de fin: queda hasta que se cambie.
update store_settings set
  promo_enabled = true,
  promo_name = 'Packs Ricordo',
  promo_theme = 'general',
  promo_message = 'Llevá 3 cajas y ahorrá 10% · llevá 5 y ahorrá 15% (podés combinar gustos)',
  promo_starts_at = '2026-11-17 00:00-03',
  promo_ends_at = '2099-12-31 00:00-03',
  promo_tiers = '[{"minBoxes":3,"pct":10,"gifts":0},{"minBoxes":5,"pct":15,"gifts":0}]';
