-- Products §1: add 'digital' product type for downloadable, subscription and license products.
-- Idempotent: the constraint is dropped-then-recreated; running twice is safe.

DO $$ BEGIN
  ALTER TABLE products DROP CONSTRAINT IF EXISTS products_product_type_check;
  ALTER TABLE products ADD CONSTRAINT products_product_type_check
    CHECK (product_type IN ('storable', 'consumable', 'service', 'digital'));
EXCEPTION WHEN others THEN NULL;
END $$;
