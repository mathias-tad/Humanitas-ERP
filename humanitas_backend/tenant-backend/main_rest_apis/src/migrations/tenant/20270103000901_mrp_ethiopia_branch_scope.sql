-- Branch-scope triggers for Ethiopia-specific manufacturing tables
-- scope-coverage: 'mrp_production_certificates', 'mrp_label_templates', 'mrp_local_units'

-- Production certificates: inherit from MO
CREATE OR REPLACE FUNCTION trg_mrp_prod_cert_inherit()
RETURNS TRIGGER AS $$
BEGIN
  SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id
    FROM manufacturing_orders WHERE id = NEW.mo_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inherit_company_branch ON mrp_production_certificates;
CREATE TRIGGER trg_inherit_company_branch
  BEFORE INSERT ON mrp_production_certificates
  FOR EACH ROW EXECUTE FUNCTION trg_mrp_prod_cert_inherit();

-- Label templates: catalog/setup (service sets company_id explicitly)
-- No trigger needed; set by service from scope

-- Local units: catalog/setup (service sets company_id explicitly)
-- No trigger needed; set by service from scope
