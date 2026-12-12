-- ==============================================================================
-- AI Knowledge Base: Manual MoR E-invoicing Sending & POS Auto-Send (featureslist §39)
-- Covers web and mobile steps and the send_einvoices permission.
-- Idempotent.
-- ==============================================================================
DO $$
BEGIN
    IF to_regclass('public.ai_knowledge_entries') IS NULL THEN
        RETURN;
    END IF;

    INSERT INTO ai_knowledge_entries (
        module_key, route_path, title, summary, content, platform, required_permissions, is_active
    )
    VALUES (
        'invoicing',
        '/invoicing/invoices',
        'Send Posted Invoices, Credit Notes & Payment Receipts to MoR',
        'Manual sending of posted invoices, credit notes, and payment receipts to the Ethiopian Ministry of Revenue (MoR) with bulk send and POS auto-send setting.',
        '{
          "purpose": "Posted ERP invoices, credit notes, and non-store-credit payment receipts wait in Ready status until an authorized user sends them to MoR. Point of Sale orders can optionally auto-send when enabled in E-invoicing Settings.",
          "permissions": ["send_einvoices", "view_invoices", "manage_einvoicing"],
          "web": [
            "Open Invoicing -> Invoices or open a posted invoice.",
            "Filter by Waiting for MoR to see posted documents in ready or refused status.",
            "Click Send to MoR on an individual invoice, or select multiple rows and click Send to MoR in bulk (stops at the first refusal).",
            "For payment receipts, click Send to MoR on each payment line once the invoice is registered (Store Credit payments never get a MoR receipt).",
            "To enable automatic sending for Point of Sale only, open E-invoicing Settings and toggle Send Point of Sale receipts and invoices to MoR automatically."
          ],
          "mobile": [
            "Open Invoicing -> Invoices on the mobile app.",
            "Tap a posted invoice with status Ready or Refused and tap Send to MoR.",
            "On a registered invoice with posted payments, tap Send to MoR next to the payment line to register its receipt."
          ]
        }',
        'both',
        ARRAY['send_einvoices', 'view_invoices'],
        true
    )
    ON CONFLICT DO NOTHING;
END $$;
