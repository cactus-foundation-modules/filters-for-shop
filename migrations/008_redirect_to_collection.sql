-- filters-for-shop 008: "Send shoppers to the matching collection page".
--
-- A category page filtered to exactly what a published filter collection shows
-- (/shop/categories/office-chairs?colour=black next to /black-office-chairs)
-- now names the collection as its canonical. This switch goes one step further
-- and 308s the shopper there. Off by default: swatch clicks stay where they are.
-- Idempotent; this file never edits 001-007.

ALTER TABLE "flt_settings" ADD COLUMN IF NOT EXISTS "redirect_to_collection" BOOLEAN NOT NULL DEFAULT false;
