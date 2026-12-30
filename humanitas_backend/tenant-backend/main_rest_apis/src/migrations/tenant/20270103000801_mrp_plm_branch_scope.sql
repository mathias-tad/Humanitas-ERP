-- Branch-scope triggers for PLM tables
-- scope-coverage: 'mrp_eco_lines', 'mrp_bom_versions', 'mrp_process_recipes', 'mrp_recipe_parameters'

-- ECO: owned by requester
CREATE OR REPLACE FUNCTION trg_mrp_eco_set_company_branch()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.requested_by IS NOT NULL THEN
    SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id
      FROM users WHERE id = NEW.requested_by;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_set_company_branch ON mrp_eco;
CREATE TRIGGER trg_set_company_branch
  BEFORE INSERT ON mrp_eco
  FOR EACH ROW EXECUTE FUNCTION trg_mrp_eco_set_company_branch();

-- ECO lines: inherit from parent ECO
CREATE OR REPLACE FUNCTION trg_mrp_eco_lines_inherit()
RETURNS TRIGGER AS $$
BEGIN
  SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id
    FROM mrp_eco WHERE id = NEW.eco_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inherit_company_branch ON mrp_eco_lines;
CREATE TRIGGER trg_inherit_company_branch
  BEFORE INSERT ON mrp_eco_lines
  FOR EACH ROW EXECUTE FUNCTION trg_mrp_eco_lines_inherit();

-- BoM Versions: inherit from BoM (via boms table)
CREATE OR REPLACE FUNCTION trg_mrp_bom_versions_inherit()
RETURNS TRIGGER AS $$
BEGIN
  SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id
    FROM boms WHERE id = NEW.bom_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inherit_company_branch ON mrp_bom_versions;
CREATE TRIGGER trg_inherit_company_branch
  BEFORE INSERT ON mrp_bom_versions
  FOR EACH ROW EXECUTE FUNCTION trg_mrp_bom_versions_inherit();

-- Process Recipes: catalog/setup records (service sets company_id explicitly)
-- No trigger needed; set by service from scope

-- Recipe Parameters: inherit from parent recipe
CREATE OR REPLACE FUNCTION trg_mrp_recipe_params_inherit()
RETURNS TRIGGER AS $$
BEGIN
  SELECT company_id, branch_id INTO NEW.company_id, NEW.branch_id
    FROM mrp_process_recipes WHERE id = NEW.recipe_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_inherit_company_branch ON mrp_recipe_parameters;
CREATE TRIGGER trg_inherit_company_branch
  BEFORE INSERT ON mrp_recipe_parameters
  FOR EACH ROW EXECUTE FUNCTION trg_mrp_recipe_params_inherit();
