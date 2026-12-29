-- Portal tokens store the tenant slug so the public endpoint can resolve the DB.
ALTER TABLE sales_portal_tokens ADD COLUMN IF NOT EXISTS tenant_slug VARCHAR(100);
