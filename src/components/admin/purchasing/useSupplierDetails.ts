import { useState } from 'react';
import { useRefusedFields } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useArchiveSupplier, useSaveSupplier } from '@/api/mutations';
import { useToast } from '@/context/ToastContext';
import { internationalPhone } from '@/lib/phone';
import type { Supplier, SupplierInput } from '@/types/purchasing';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/** A supplier's details being typed: what's wrong with them, saving, and archiving. */
export function useSupplierDetails({
  supplier,
  quick,
  onFailed: failed,
  onSaved,
  onClose,
}: {
  supplier: Supplier | undefined;
  /** Opened from a picker: saved, then handed back. */
  quick: boolean;
  /** `marked`: the boxes it was about already say so. */
  onFailed: (error: unknown, marked?: boolean) => void;
  onSaved: (saved: Supplier) => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region } = useAdminWorkspace();
  const { dialCode } = region.mobile;
  const { showToast } = useToast();
  const save = useSaveSupplier();
  const archive = useArchiveSupplier();
  const [form, setForm] = useState<SupplierInput>({
    name: supplier?.name ?? '',
    contactName: supplier?.contactName ?? '',
    phone: supplier?.phone ?? '',
    email: supplier?.email ?? '',
    address: supplier?.address ?? '',
    taxId: supplier?.taxId ?? '',
    notes: supplier?.notes ?? '',
    ...(supplier?.paymentTermsDays !== undefined
      ? { paymentTermsDays: supplier.paymentTermsDays }
      : {}),
  });
  const [moreDetails, setMoreDetails] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  // Save was tried (the boxes' errors show), and what the server still refused.
  const [detailsTried, setDetailsTried] = useState(false);
  const refused = useRefusedFields();

  const field = (key: keyof SupplierInput) => (event: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: event.target.value }));
    refused.clear(key);
  };
  // The phone as it is saved ("+977…": the branch's code added to a local number).
  const phone = internationalPhone(form.phone ?? '', dialCode);
  const email = (form.email ?? '').trim();
  const terms = form.paymentTermsDays;
  const wrong = {
    name: !form.name.trim(),
    phone: phone === null || refused.has('phone'),
    email: (!!email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || refused.has('email'),
    paymentTermsDays: (terms !== undefined && terms > 365) || refused.has('paymentTermsDays'),
  };
  const detailError = (key: keyof typeof wrong, message: string) =>
    (detailsTried || refused.has(key)) && wrong[key] ? message : undefined;
  const body = (): SupplierInput => ({
    name: form.name.trim(),
    ...Object.fromEntries(
      (['contactName', 'email', 'address', 'taxId', 'notes'] as const)
        .map((k) => [k, (form[k] ?? '').trim()] as const)
        .filter(([, v]) => v),
    ),
    ...(phone ? { phone } : {}),
    ...(form.paymentTermsDays !== undefined
      ? { paymentTermsDays: Number(form.paymentTermsDays) }
      : {}),
  });

  const saveDetails = () => {
    setDetailsTried(true);
    if (Object.values(wrong).some(Boolean)) {
      // Email and payment days sit under More details: open it to show their error.
      if (wrong.email || wrong.paymentTermsDays) setMoreDetails(true);
      return;
    }
    save.mutate(
      { branchId: branch.id, ...(supplier ? { id: supplier.id } : {}), body: body() },
      {
        onSuccess: (saved) => {
          if (supplier || quick) {
            // Changed details (or added from a picker): done.
            showToast(t('adminPurchasing.suppliers.saved', { name: saved.name }), {
              tone: 'success',
            });
            if (quick) onSaved(saved);
            else onClose();
            return;
          }
          // A new supplier: on to what they sell, and the words say so.
          showToast(t('adminPurchasing.suppliers.savedNext', { name: saved.name }), {
            tone: 'success',
          });
          // The phone as saved ("+977…").
          setForm((f) => ({ ...f, phone: saved.phone ?? '' }));
          onSaved(saved);
        },
        onError: (error) => {
          const fields = refused.take(error);
          if (fields.includes('email') || fields.includes('paymentTermsDays')) setMoreDetails(true);
          failed(error, fields.length > 0);
        },
      },
    );
  };

  /** Two taps: the first asks. */
  const archiveSupplier = () => {
    if (!supplier) return;
    if (!confirmArchive) return setConfirmArchive(true);
    archive.mutate(
      { branchId: branch.id, id: supplier.id },
      {
        onSuccess: () => {
          showToast(t('adminPurchasing.suppliers.archived', { name: supplier.name }), {
            tone: 'success',
          });
          onClose();
        },
        onError: (error) => failed(error),
      },
    );
  };

  return {
    form,
    setForm,
    field,
    detailError,
    clearRefused: refused.clear,
    dialCode,
    moreDetails,
    setMoreDetails,
    saveDetails,
    saving: save.isPending,
    confirmArchive,
    archiveSupplier,
    archiving: archive.isPending,
  };
}
