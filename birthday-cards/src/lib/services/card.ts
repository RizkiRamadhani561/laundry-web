import { CreateCardInput } from '@/lib/validators/card';
import { Card, writeCard, getCardBySlug } from '@/lib/storage/cards';

export async function createCard(cardData: CreateCardInput): Promise<Card> {
  return await writeCard(cardData);
}

export async function getCard(slug: string): Promise<Card | null> {
  return await getCardBySlug(slug);
}