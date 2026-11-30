import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * "Unread" is a device fact here, not a server one.
 *
 * `messages` has no read flag and `conversations` only stores `last_message_at`,
 * so there is nothing in the database to count. A read receipt would need a
 * migration on a live app for the sake of a dot, so the app remembers instead
 * when this device last opened each conversation. A row is "new" when the last
 * message came from the other person after that moment — which is what a member
 * actually means by "hay algo aquí".
 *
 * Accepted consequences, both invisible rather than wrong: reading on one device
 * does not clear the dot on another, and a reinstall clears them all. It is
 * never presented as a delivery receipt.
 */
const KEY = 'nomadalingo-conversations-read';

type ReadMap = Record<string, string>;

function parseReadMap(raw: string | null): ReadMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const map: ReadMap = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === 'string') map[id] = value;
    }
    return map;
  } catch {
    return {};
  }
}

/** Records that the thread has been looked at, so the inbox can stop flagging it. */
export async function markConversationRead(conversationId: string) {
  if (!conversationId) return;
  try {
    const map = parseReadMap(await AsyncStorage.getItem(KEY));
    map[conversationId] = new Date().toISOString();
    await AsyncStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // A read marker is a convenience; losing it must never break the chat.
  }
}

/**
 * Re-read on focus: opening a thread writes the marker, then going back to the
 * inbox has to see it, or the dot stays on a conversation that was just read.
 */
export function useConversationReadState() {
  const [readAt, setReadAt] = useState<ReadMap>({});
  const load = useCallback(() => {
    let alive = true;
    void AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (alive) setReadAt(parseReadMap(raw));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => load(), [load]);
  useFocusEffect(load);
  return readAt;
}
