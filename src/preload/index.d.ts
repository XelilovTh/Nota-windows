import type { NotaApi } from './index'
declare global {
  interface Window {
    nota: NotaApi
  }
}
