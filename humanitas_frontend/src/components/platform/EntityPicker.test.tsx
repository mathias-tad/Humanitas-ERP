import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EntityPicker } from './EntityPicker';
import { RecordDrawerProvider } from './RecordDrawer';
import { registerEntity, type EntityFormProps } from './entityRegistry';

let permissions: string[] = ['view_gadgets'];
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => permissions.includes(p) }) }));
vi.mock('@/context/ModuleContext', () => ({ useERPModules: () => ({ isModuleSubscribed: () => true }) }));

function GadgetForm({ mode, id, onSaved }: EntityFormProps<{ id: string; name: string }>) {
  return (
    <div>
      <span data-testid="form">{mode}:{id}</span>
      <button onClick={() => onSaved({ id: id ?? '', name: 'Renamed gadget' })}>save gadget</button>
    </div>
  );
}
registerEntity<{ id: string; name: string }>({
  type: 'gadget', label: 'gadget', module: 'm', permissions: { view: 'view_gadgets', create: 'create_gadgets' },
  search: async () => [], toOption: (r) => ({ id: r.id, label: r.name }), Form: GadgetForm,
});

const renderPicker = (onChange = vi.fn(), value: string | null = 'g1') => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RecordDrawerProvider>
        <EntityPicker type="gadget" value={value} valueLabel="Old gadget" onChange={onChange} />
      </RecordDrawerProvider>
    </QueryClientProvider>,
  );
  return onChange;
};

describe('EntityPicker open button', () => {
  it('opens the chosen record in a drawer and shows its new name after saving', async () => {
    permissions = ['view_gadgets'];
    const onChange = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: 'Open Old gadget' }));
    expect(await screen.findByTestId('form')).toHaveTextContent('edit:g1');
    fireEvent.click(screen.getByText('save gadget'));
    await waitFor(() => expect(screen.queryByTestId('record-drawer-0')).not.toBeInTheDocument());
    expect(onChange).toHaveBeenCalledWith('g1', { id: 'g1', name: 'Renamed gadget' });
    expect(screen.getByRole('combobox')).toHaveTextContent('Renamed gadget');
  });

  it('has no open button when nothing is chosen', () => {
    permissions = ['view_gadgets'];
    renderPicker(vi.fn(), null);
    expect(screen.queryByRole('button', { name: /^Open/ })).not.toBeInTheDocument();
  });

  it('hides the open button without the view permission', () => {
    permissions = [];
    renderPicker();
    expect(screen.queryByRole('button', { name: /^Open/ })).not.toBeInTheDocument();
  });
});
