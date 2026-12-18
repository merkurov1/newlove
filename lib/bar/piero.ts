import { callPierrotModel } from '@/lib/pierrot/model';
import { truncatePieroReply } from './logic';
import { barServiceClient, logBarError } from './server';

type TriggerKind = 'greeting' | 'reply';
type TriggerInput = { guestName?: string; targetUserId?: string };

export async function triggerPiero(kind: TriggerKind, input: TriggerInput = {}): Promise<void> {
  const supabase = barServiceClient();
  try {
    const prompt = kind === 'greeting'
      ? `Поздоровайся с новым гостем по имени ${input.guestName ?? 'Гость'} в баре. Одна короткая фраза.`
      : 'Ответь гостю в ночном баре Пьеро. Одна короткая, спокойная фраза на русском.';
    if (!process.env.DEEPSEEK_API_KEY && !process.env.OPENROUTER_API_KEY && !process.env.GEMINI_API_KEY) return;
    const result = await callPierrotModel('Ты Пьеро, хозяин тихого ночного бара.', [{ role: 'user', content: prompt }], false, { maxOutputTokens: 120 });
    const body = truncatePieroReply(result.reply);
    if (!body) return;
    const { error } = await supabase.from('bar_messages').insert({ user_id: null, seat_id: null, kind: 'piero', display_name: 'Пьеро', body });
    if (error) throw error;
  } catch (error) { logBarError(`piero-${kind}`, error); }
}

export async function maybeTriggerSilencePiero(input: { occupiedCount: number; lastMessageAtMs: number | null; hallSinceMs: number | null; lastSilenceAtIso: string | null }): Promise<void> {
  if (input.occupiedCount <= 0) return;
  await triggerPiero('reply');
}
