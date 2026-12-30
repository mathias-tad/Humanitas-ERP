import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from './products.service';
import { companyFilter, resolveCompanyScope, type Queryable } from './products.scope';
import axios from 'axios';

export interface DescriptionResult {
  description: string;
  seo_title: string;
  seo_description: string;
}

export interface CategorySuggestion {
  id: string;
  name: string;
  parent_name: string | null;
  score: number;
}

@Injectable()
export class ProductAiHelpersService {
  private readonly logger = new Logger(ProductAiHelpersService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  async generateDescription(ctx: CatalogContext, productId: string, tone = 'professional', language = 'en'): Promise<DescriptionResult> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const [product] = await conn.query(
      `SELECT p.name, p.description, p.product_type, p.sales_price, p.cost_price,
              c.name AS category_name, u.name AS uom_name,
              p.can_be_sold, p.can_be_purchased, p.available_in_pos,
              p.has_variants, p.composition
         FROM products p
         LEFT JOIN product_categories c ON c.id = p.category_id
         LEFT JOIN units_of_measure u ON u.id = p.uom_id
        WHERE p.id = $1`,
      [productId],
    );
    if (!product) throw new NotFoundException('Product not found');

    const attrs: { name: string; value: string }[] = await conn.query(
      `SELECT a.name, pav.value FROM product_attribute_values pav
         JOIN product_attributes a ON a.id = pav.attribute_id
        WHERE pav.product_id = $1 ORDER BY a.name`,
      [productId],
    );

    const context = [
      `Product: ${product.name}`,
      product.category_name ? `Category: ${product.category_name}` : null,
      `Type: ${product.product_type}`,
      product.composition !== 'single' ? `Composition: ${product.composition}` : null,
      `Price: ${Number(product.sales_price).toFixed(2)} ETB`,
      product.uom_name ? `Unit: ${product.uom_name}` : null,
      attrs.length ? `Attributes: ${attrs.map((a) => `${a.name}: ${a.value}`).join(', ')}` : null,
    ].filter(Boolean).join('\n');

    const prompt = `You are a product copywriter for an enterprise product catalog.
Given this product information, generate:
1. A marketing description (2-3 sentences, ${tone} tone${language !== 'en' ? `, in ${language}` : ''})
2. An SEO page title (under 60 characters)
3. An SEO meta description (under 160 characters)

Product information:
${context}

Respond ONLY with valid JSON: {"description":"...","seo_title":"...","seo_description":"..."}`;

    const result = await this.complete(ctx.tenantId, prompt);
    try {
      const parsed = JSON.parse(result);
      return {
        description: String(parsed.description || ''),
        seo_title: String(parsed.seo_title || '').slice(0, 60),
        seo_description: String(parsed.seo_description || '').slice(0, 160),
      };
    } catch {
      return { description: result.trim(), seo_title: product.name.slice(0, 60), seo_description: result.slice(0, 160) };
    }
  }

  async suggestCategory(ctx: CatalogContext, name: string, description?: string): Promise<CategorySuggestion[]> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [];
    const search = `%${name.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    params.push(search);
    const where: string[] = ['c.is_active'];
    where.push(`(lower(c.name) LIKE $1 OR lower(c.description) LIKE $1)`);
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) {
      params.push(f.param);
      where.push(f.sql);
    }
    const rows: { id: string; name: string; parent_name: string | null }[] = await conn.query(
      `SELECT c.id, c.name, p.name AS parent_name
         FROM product_categories c
         LEFT JOIN product_categories p ON p.id = c.parent_id
        WHERE ${where.join(' AND ')}
        ORDER BY CASE WHEN lower(c.name) = lower($1) THEN 0 ELSE 1 END, lower(c.name) LIMIT 10`,
      params,
    );

    if (rows.length) {
      return rows.map((r, i) => ({ id: r.id, name: r.name, parent_name: r.parent_name, score: Math.max(0.5, 1 - i * 0.1) }));
    }

    params[0] = name.toLowerCase().split(/\s+/).map((w) => `%${w}%`).join('');
    const fuzzy: typeof rows = await conn.query(
      `SELECT c.id, c.name, p.name AS parent_name
         FROM product_categories c
         LEFT JOIN product_categories p ON p.id = c.parent_id
        WHERE c.is_active AND lower(c.name) LIKE $1
              ${f ? `AND ${f.sql}` : ''}
        ORDER BY lower(c.name) LIMIT 5`,
      params,
    );
    return fuzzy.map((r, i) => ({ id: r.id, name: r.name, parent_name: r.parent_name, score: Math.max(0.3, 0.7 - i * 0.1) }));
  }

  private async complete(tenantId: string, prompt: string): Promise<string> {
    const settings = await this.fetchAiSettings(tenantId);
    if (!settings.is_enabled || (!settings.api_key && settings.provider !== 'ollama')) {
      throw new BadRequestException('AI is not configured. Ask your administrator to set up an AI provider.');
    }

    const { ChatGoogleGenerativeAI } = await import('@langchain/google-genai');
    const { ChatOpenAI } = await import('@langchain/openai');
    const { ChatAnthropic } = await import('@langchain/anthropic');
    const { ChatOllama } = await import('@langchain/ollama');
    const { HumanMessage } = await import('@langchain/core/messages');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- LangChain model types vary by provider; ai.service.ts uses the same pattern
    let llm: any;
    const temp = settings.temperature ?? 0.4;
    const model = settings.model || 'gemini-1.5-flash-latest';

    if (settings.provider === 'ollama') {
      llm = new ChatOllama({ model: model || 'llama3', temperature: temp, baseUrl: settings.endpoint_url || 'http://localhost:11434' });
    } else if (settings.provider === 'openai') {
      llm = new ChatOpenAI({ model, temperature: temp, apiKey: settings.api_key, maxTokens: 500, configuration: settings.endpoint_url ? { baseURL: settings.endpoint_url } : undefined });
    } else if (settings.provider === 'anthropic') {
      llm = new ChatAnthropic({ model, temperature: temp, apiKey: settings.api_key, maxTokens: 500 });
    } else {
      llm = new ChatGoogleGenerativeAI({ model: model || 'gemini-1.5-flash-latest', temperature: temp, apiKey: settings.api_key, maxOutputTokens: 500 });
    }

    const res = await llm.invoke([new HumanMessage(prompt)]);
    return typeof res.content === 'string' ? res.content : JSON.stringify(res.content);
  }

  private settingsCache: { data: AiSettings; expiresAt: number } | null = null;

  private async fetchAiSettings(tenantId: string): Promise<AiSettings> {
    if (this.settingsCache && Date.now() < this.settingsCache.expiresAt) return this.settingsCache.data;
    const adminUrl = this.config.get<string>('ADMIN_BACKEND_URL');
    const secret = this.config.get<string>('INTERNAL_SERVICE_SECRET') || '';
    if (!adminUrl) return { provider: 'gemini', is_enabled: false };
    for (const id of [tenantId, '00000000-0000-0000-0000-000000000000']) {
      try {
        const res = await axios.get<AiSettings>(`${adminUrl}/admin/ai-settings/internal/${id}/decrypted`, {
          timeout: 5000, headers: { 'x-internal-service': 'tenant-backend', 'x-internal-service-key': secret },
        });
        if (res.data?.is_enabled && (res.data.api_key || res.data.provider === 'ollama')) {
          this.settingsCache = { data: res.data, expiresAt: Date.now() + 300_000 };
          return res.data;
        }
      } catch { continue; }
    }
    return { provider: 'gemini', is_enabled: false };
  }
}

interface AiSettings {
  provider: string;
  api_key?: string;
  model?: string;
  endpoint_url?: string;
  is_enabled: boolean;
  temperature?: number;
}
