import { z } from 'zod';
import { route, fail } from '@/lib/server/http';
import { deleteMessage, markConversationRead, muteConversation, setTyping } from '@/lib/server/social';

export const POST = route(
  { body: z.object({ action: z.enum(['read', 'typing', 'mute', 'unmute', 'delete']), messageId: z.string().max(64).optional() }) },
  async ({ ctx, params, body }) => {
    const me = ctx!.uid;
    switch (body.action) {
      case 'read': return markConversationRead(me, params.id);
      case 'typing': return setTyping(me, params.id);
      case 'mute': return muteConversation(me, params.id, true);
      case 'unmute': return muteConversation(me, params.id, false);
      case 'delete':
        if (!body.messageId) throw fail(400, 'bad_input', 'messageId is required.');
        return deleteMessage(me, params.id, body.messageId);
    }
  },
);
