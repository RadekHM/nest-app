import { createContext, useContext } from 'react'

export interface ToastOptions {
  /** A button on the toast, e.g. Undo. The toast stays longer when it has one. */
  action?: { label: string; onClick: () => void }
}

export type ShowToast = (message: string, options?: ToastOptions) => void

export const ToastContext = createContext<ShowToast>(() => {})

/** Shows a short note above the bottom bar. */
export const useToast = () => useContext(ToastContext)
