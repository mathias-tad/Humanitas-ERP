-- AI knowledge base (AGENTS.md rule 20): Products AI helpers — description generation, category suggestion, image background cleanup.
INSERT INTO ai_knowledge_entries (
  module_key, feature_name, route_path, mobile_screen_name, mobile_nav_path, platform, page_purpose, available_actions, button_locations, required_permissions, step_by_step_instructions
) VALUES
(
  'products', 'AI Product Description', '/products', 'ProductDetailScreen', 'Products -> Product detail', 'both',
  'AI-powered description generation for products. Uses the tenant''s configured AI provider to write a marketing description, an SEO page title and an SEO meta description from the product''s name, category, type, attributes and price.',
  $kb$["generate_description", "generate_seo_title", "generate_seo_description"]$kb$::jsonb,
  $kb$[{"label": "Generate (Sparkles icon)", "location": "Product form, next to the Description label (edit_products)"}]$kb$::jsonb,
  $kb$["edit_products"]$kb$::jsonb,
  $kb${"web": ["Open a product in Products (/products) and scroll to Description.", "Click the Generate button (sparkles icon) next to the Description label.", "The AI writes a description based on the product name, category, type, attributes and price, and fills it in.", "Edit the text if needed and save the product."], "mobile": ["Open a product in the app and scroll to the AI helpers section.", "Tap Generate description; the AI fills in a text below.", "Copy and paste it into the product form, or use the web for in-place editing."]}$kb$::jsonb
),
(
  'products', 'AI Category Suggestion', '/products', 'ProductDetailScreen', 'Products -> Product detail', 'both',
  'AI-powered category suggestion for products. When creating or editing a product, suggests the best matching category from the existing categories based on the product name and description, using text similarity.',
  $kb$["suggest_category"]$kb$::jsonb,
  $kb$[{"label": "Suggest (Wand icon)", "location": "Product form, next to the Category label (view_products)"}]$kb$::jsonb,
  $kb$["view_products"]$kb$::jsonb,
  $kb${"web": ["Open or create a product in Products (/products).", "Type a product name, then click the Suggest button (wand icon) next to the Category label.", "The system finds categories that match the name and sets the best one automatically.", "Change the category if the suggestion is not right."], "mobile": ["Category suggestion is in the web product form; use the web app."]}$kb$::jsonb
),
(
  'products', 'AI Image Background Cleanup', '/products', NULL, NULL, 'web',
  'Remove or clean up product image backgrounds using AI. Planned feature that will use an AI image processing service to strip or replace the background of product gallery images for a clean, professional look on the catalog, online store and POS.',
  $kb$["remove_background"]$kb$::jsonb,
  $kb$[{"label": "Remove background", "location": "Product form, Pictures tab (coming soon)"}]$kb$::jsonb,
  $kb$["edit_products"]$kb$::jsonb,
  $kb${"web": ["This feature is coming soon. It will appear in the product Pictures tab."], "mobile": ["This feature is coming soon."]}$kb$::jsonb
)
ON CONFLICT (module_key, feature_name) DO UPDATE SET
  route_path = EXCLUDED.route_path, mobile_screen_name = EXCLUDED.mobile_screen_name, mobile_nav_path = EXCLUDED.mobile_nav_path,
  platform = EXCLUDED.platform, page_purpose = EXCLUDED.page_purpose, available_actions = EXCLUDED.available_actions,
  button_locations = EXCLUDED.button_locations, required_permissions = EXCLUDED.required_permissions,
  step_by_step_instructions = EXCLUDED.step_by_step_instructions, updated_at = CURRENT_TIMESTAMP;
