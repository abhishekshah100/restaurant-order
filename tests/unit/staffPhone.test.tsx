import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { AddStaffDialog, EditStaffDialog } from '@/components/admin/settings/staff/StaffDialogs';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch, AdminStaffMember } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Settings › Staff: the mobile number follows the branch's mobile rules, as at reservations — its
 * length and how its numbers start (Nepal: 97 or 98). A number that breaks them says so and
 * nothing is saved; editing someone keeps their number as it is.
 */

const region = testBranch('ktm-thamel');
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['staff.manage'],
} as unknown as AdminBranch;
const roles = [{ id: 'r-waiter', name: 'Waiter', scope: 'branch' as const }];
const PHONE_ERROR = 'Enter a valid mobile number.';

// The dialog watches its size; jsdom has no ResizeObserver.
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const inWorkspace = (children: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {children}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

describe('staff mobile number', () => {
  it('refuses a full-length number that does not start like a Nepal mobile', async () => {
    const onSave = vi.fn();
    const { findByLabelText, getByLabelText, getByRole, findByText, queryByText } = inWorkspace(
      <AddStaffDialog roles={roles} saving={false} onSave={onSave} onClose={() => {}} />,
    );
    fireEvent.change(await findByLabelText(/Full name/), { target: { value: 'Sita Rai' } });
    fireEvent.change(getByLabelText(/Email/), { target: { value: 'sita@example.com' } });
    fireEvent.change(getByLabelText(/Mobile number/), { target: { value: '9612345678' } });
    fireEvent.click(getByRole('button', { name: /Add staff/ }));
    expect(await findByText(PHONE_ERROR)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(getByLabelText(/Mobile number/), { target: { value: '9812345678' } });
    fireEvent.click(getByRole('button', { name: /Add staff/ }));
    // A Nepal mobile (98…) passes.
    expect(queryByText(PHONE_ERROR)).toBeNull();
  });

  it('keeps an unchanged number valid when editing', async () => {
    const onSave = vi.fn();
    const member = {
      id: 's1',
      name: 'Ram',
      email: 'ram@example.com',
      phone: '+9771234567890',
      role: { id: 'r-waiter', name: 'Waiter', scope: 'branch' },
      you: false,
    } as unknown as AdminStaffMember;
    const { findByRole, getByLabelText, queryByText } = inWorkspace(
      <EditStaffDialog
        member={member}
        roles={roles}
        saving={false}
        onSave={onSave}
        onClose={() => {}}
      />,
    );
    fireEvent.change(getByLabelText(/Full name/), { target: { value: 'Ram Thapa' } });
    fireEvent.click(await findByRole('button', { name: /Save changes/ }));
    expect(queryByText(PHONE_ERROR)).toBeNull();
    expect(onSave).toHaveBeenCalledWith({ name: 'Ram Thapa' });
  });
});

describe('stations for someone new', () => {
  const kitchen = {
    id: 'r-kitchen',
    name: 'Kitchen',
    scope: 'branch' as const,
    kitchen: true as const,
  };
  const stations = [
    { id: 'kitchen', name: 'Kitchen' },
    { id: 'bar', name: 'Bar' },
  ];

  it('offers Works at only for a kitchen role, and sends only stations picked', async () => {
    const onSave = vi.fn();
    const { findByLabelText, getByLabelText, getByRole, queryByRole } = inWorkspace(
      <AddStaffDialog
        roles={[...roles, kitchen]}
        stations={stations}
        saving={false}
        onSave={onSave}
        onClose={() => {}}
      />,
    );
    fireEvent.change(await findByLabelText(/Full name/), { target: { value: 'Sita Rai' } });
    fireEvent.change(getByLabelText(/Email/), { target: { value: 'sita@example.com' } });
    fireEvent.change(getByLabelText(/Mobile number/), { target: { value: '9812345678' } });
    const save = () => fireEvent.click(getByRole('button', { name: /Add staff/ }));
    const role = (name: string) => {
      fireEvent.click(getByRole('combobox', { name: 'Role' }));
      fireEvent.click(getByRole('option', { name }));
    };

    role('Waiter');
    expect(queryByRole('button', { name: 'Bar' })).toBeNull();
    role('Kitchen');
    expect(getByRole('button', { name: 'All stations' }).getAttribute('aria-pressed')).toBe('true');
    save();
    expect(onSave.mock.calls[0]?.[0]).not.toHaveProperty('stations');
    fireEvent.click(getByRole('button', { name: 'Bar' }));
    save();
    expect(onSave.mock.calls[1]?.[0]).toMatchObject({ roleId: 'r-kitchen', stations: ['bar'] });
    // Another role after all: the stations picked don't go with it.
    role('Waiter');
    save();
    expect(onSave.mock.calls[2]?.[0]).not.toHaveProperty('stations');
  });
});
