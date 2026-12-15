import * as JsonDecoder from 'ts.data.json';
import { Card, cardDecoder, } from '@/arkham/types/Card';
import { Source, sourceDecoder } from '@/arkham/types/Source';

export type Search = {
  searchFoundCards: Record<string, Card[]>;
  // What is searching (Backpack's ability): the search's questions carry no source of their own.
  searchSource: Source | null;
}

export const searchDecoder = JsonDecoder.object<Search>({
  searchFoundCards: JsonDecoder.record<Card[]>(JsonDecoder.array(cardDecoder, 'Card[]'), 'Dict<string, Card[]>'),
  searchSource: JsonDecoder.failover(null, sourceDecoder),
}, 'Search');

