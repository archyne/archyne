/**
 * Whether the version-history dialog is open. A store of its own, so the
 * toolbar and the command palette can open it without importing the dialog —
 * which is loaded only when it is first opened.
 */
import { create } from "zustand";

export const useHistoryDialog = create<{ open: boolean }>(() => ({ open: false }));

export const openHistory = () => useHistoryDialog.setState({ open: true });
export const closeHistory = () => useHistoryDialog.setState({ open: false });
