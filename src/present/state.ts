import { create } from "zustand";

/** Whether the diagrams are being presented. The presentation itself loads then. */
export const usePresenting = create<{ on: boolean }>(() => ({ on: false }));

export const present = () => usePresenting.setState({ on: true });
export const stopPresenting = () => usePresenting.setState({ on: false });
