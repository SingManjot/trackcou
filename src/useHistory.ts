import { useCallback } from 'react'
import * as api from './api'
import { useSynced } from './useSynced'

/** Your routines' full history, for the Progress tab. */
export const useHistory = (userId: string) => useSynced(useCallback(() => api.loadHistory(userId), [userId]))
