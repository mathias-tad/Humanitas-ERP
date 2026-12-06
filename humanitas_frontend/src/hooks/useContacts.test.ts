import { describe, expect, it } from 'vitest';
import { contactLabel, tinProblem } from './useContacts';
import { getEntity } from '@/components/platform/entityRegistry';
import '@/components/contacts/registerContactEntities';

describe('contacts', () => {
  it('checks an Ethiopian TIN as it is typed', () => {
    expect(tinProblem('')).toBeNull();
    expect(tinProblem('0012 345 678')).toBeNull();
    expect(tinProblem('0012-345-678')).toBeNull();
    expect(tinProblem('12345')).toBe('A TIN is 10 digits');
  });

  it('names a person with their company', () => {
    expect(contactLabel({ name: 'Sara', parent_name: 'Abebe Trading' })).toBe('Sara · Abebe Trading');
    expect(contactLabel({ name: 'Abebe Trading', parent_name: null })).toBe('Abebe Trading');
  });

  it('registers contacts, customers and companies for pickers and Ctrl+K, under the contacts module family', () => {
    for (const type of ['contact', 'customer', 'contact_company']) {
      const def = getEntity(type);
      expect(def?.module).toBe('contacts');
      // Sellers create customers in place with their own permission; other contacts need create_contacts.
      expect(def?.permissions).toEqual({ view: 'view_contacts', create: type === 'customer' ? 'create_customers_while_selling' : 'create_contacts' });
    }
    // Customers open "Create and edit…" beside the sale, but Ctrl+K lists each contact once (as a contact).
    expect(getEntity('contact')?.Form).toBeTruthy();
    expect(getEntity('customer')?.Form).toBeTruthy();
    expect(getEntity('customer')?.inCommandPalette).toBe(false);
    expect(getEntity('contact_company')?.Form).toBeUndefined();
    expect(getEntity('contact')?.toOption({ id: 'c1', name: 'Sara', parent_name: 'Abebe Trading', code: 'C000002', contact_type: 'person', job_title: 'Buyer', phone: '0911234567', tin: null } as never))
      .toEqual({ id: 'c1', label: 'Sara · Abebe Trading', description: 'C000002 · Buyer · 0911234567' });
  });
});
