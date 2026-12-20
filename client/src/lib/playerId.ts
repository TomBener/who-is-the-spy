import { nanoid } from 'nanoid';

// Kept under the old key so seats from before the rename stay resumable.
const STORAGE_KEY = 'spy:playerId';

/**
 * Get-or-create this device's private seat token, stored in localStorage.
 * It survives reloads + reconnects so the server can re-bind the same seat.
 * Never shown to other players: they see only the server-issued public id.
 */
export function getSeatToken(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing) return existing;
    const token = nanoid();
    localStorage.setItem(STORAGE_KEY, token);
    return token;
  } catch {
    // localStorage unavailable (private mode etc.) — fall back to ephemeral token.
    return nanoid();
  }
}
