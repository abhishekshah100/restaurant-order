import { apiGet, apiPatch, apiPost, backendBlob } from '../client';
import type {
  AddExpenseRequest,
  DrawerExpenseOptions,
  DrawerExpenseRequest,
  EditExpenseRequest,
  Expense,
  ExpenseCategoriesResponse,
  ExpenseCategory,
  ExpensesFilter,
  ExpensesResponse,
  PaymentProofRequest,
  PaymentProofResponse,
} from '../contracts';
import { bearer, searchOf, seg } from './shared';

const expenses = (branchId: string) => `admin/branches/${seg(branchId)}/expenses`;

/** Expenses: rent, electricity, salaries… */
export const expensesApi = {
  expenses: (token: string, branchId: string, filter: ExpensesFilter) =>
    apiGet<ExpensesResponse>(`${expenses(branchId)}${searchOf({ ...filter })}`, bearer(token)),
  addExpense: (token: string, branchId: string, body: AddExpenseRequest) =>
    apiPost<Expense>(expenses(branchId), body, bearer(token)),
  drawerExpenseOptions: (token: string, branchId: string) =>
    apiGet<DrawerExpenseOptions>(`${expenses(branchId)}/from-drawer`, bearer(token)),
  addDrawerExpense: (token: string, branchId: string, body: DrawerExpenseRequest) =>
    apiPost<Expense>(`${expenses(branchId)}/from-drawer`, body, bearer(token)),
  editExpense: (token: string, branchId: string, id: string, body: EditExpenseRequest) =>
    apiPatch<Expense>(`${expenses(branchId)}/${seg(id)}`, body, bearer(token)),
  cancelExpense: (token: string, branchId: string, id: string, reason: string) =>
    apiPost<Expense>(`${expenses(branchId)}/${seg(id)}/cancel`, { reason }, bearer(token)),
  expenseCategories: (token: string, branchId: string) =>
    apiGet<ExpenseCategoriesResponse>(`${expenses(branchId)}/categories`, bearer(token)),
  addExpenseCategory: (token: string, branchId: string, name: string) =>
    apiPost<ExpenseCategory>(`${expenses(branchId)}/categories`, { name }, bearer(token)),
  editExpenseCategory: (
    token: string,
    branchId: string,
    id: string,
    body: { name?: string; hidden?: boolean },
  ) =>
    apiPatch<ExpenseCategory>(`${expenses(branchId)}/categories/${seg(id)}`, body, bearer(token)),
  uploadExpenseProof: (token: string, branchId: string, body: PaymentProofRequest) =>
    apiPost<PaymentProofResponse>(`${expenses(branchId)}/proofs`, body, bearer(token)),
  /** The bill photo itself (private: read with the admin's token). */
  expenseProof: (token: string, branchId: string, key: string) =>
    backendBlob(`${expenses(branchId)}/proofs/${seg(key)}`, bearer(token)),
};
