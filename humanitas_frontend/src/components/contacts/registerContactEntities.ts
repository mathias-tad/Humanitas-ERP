import { api } from '@/lib/api';
import { registerEntity } from '@/components/platform/entityRegistry';
import { contactLabel, createCustomerWhileSelling, searchContacts, type Contact } from '@/hooks/useContacts';
import { ContactForm } from './ContactForm';
import { CustomerForm } from './CustomerQuickForm';

const describe = (c: Contact) =>
  [c.code, c.contact_type === 'person' ? c.job_title : null, c.phone ?? c.mobile, c.tin ? `TIN ${c.tin}` : null].filter(Boolean).join(' · ');

/**
 * Contacts register once (featureslist §29): every module gets contact, customer and company search,
 * one-step create and "Create & edit…", and Ctrl+K finds contacts.
 */
registerEntity<Contact>({
  type: 'contact',
  label: 'contact',
  module: 'contacts',
  permissions: { view: 'view_contacts', create: 'create_contacts' },
  search: (q) => searchContacts(q),
  toOption: (c) => ({ id: c.id, label: contactLabel(c), description: describe(c) }),
  quickCreate: (name) => api.post<Contact>('/contacts', { name }),
  Form: ContactForm,
});

/**
 * Customer pickers (Sales, POS, invoices): contacts with the Customer role. Sellers create one in
 * place (create_customers_while_selling): in one step from the typed name, or with "Create and
 * edit…" beside the page with the TIN and address; editing an existing one opens the contact form.
 */
registerEntity<Contact>({
  type: 'customer',
  label: 'customer',
  module: 'contacts',
  permissions: { view: 'view_contacts', create: 'create_customers_while_selling' },
  search: (q) => searchContacts(q, { role: 'customer' }),
  toOption: (c) => ({ id: c.id, label: contactLabel(c), description: describe(c) }),
  quickCreate: (name) => createCustomerWhileSelling({ name }),
  Form: CustomerForm,
  // Customers are contacts: Ctrl+K finds them once, as contacts.
  inCommandPalette: false,
});

/**
 * Vendor pickers (Purchasing, vendor prices): contacts with the Vendor role. A buyer adds a new
 * vendor in place: in one step from the typed name (marked as a vendor), or with "Create and edit…".
 */
registerEntity<Contact>({
  type: 'vendor',
  label: 'vendor',
  module: 'contacts',
  permissions: { view: 'view_contacts', create: 'create_contacts' },
  search: (q) => searchContacts(q, { role: 'vendor' }),
  toOption: (c) => ({ id: c.id, label: contactLabel(c), description: describe(c) }),
  quickCreate: (name) => api.post<Contact>('/contacts', { name, contact_type: 'company', is_vendor: true }),
  Form: ContactForm,
  // Vendors are contacts: Ctrl+K finds them once, as contacts.
  inCommandPalette: false,
});

/** "Works at" picker for a person: companies only. */
registerEntity<Contact>({
  type: 'contact_company',
  label: 'company',
  module: 'contacts',
  permissions: { view: 'view_contacts', create: 'create_contacts' },
  search: (q) => searchContacts(q, { contact_type: 'company' }),
  toOption: (c) => ({ id: c.id, label: c.name, description: describe(c) }),
  quickCreate: (name) => api.post<Contact>('/contacts', { name, contact_type: 'company' }),
});
