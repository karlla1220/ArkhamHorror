import * as JsonDecoder from 'ts.data.json';
import { v2Optional } from '@/arkham/parser';
import { Placement, placementDecoder } from '@/arkham/types/Placement';
import { Target, targetDecoder } from '@/arkham/types/Target';
import { ChaosToken, TokenFace, tokenFaceDecoder } from '@/arkham/types/ChaosToken';
import { Tokens, tokensDecoder } from '@/arkham/types/Token';

export type Stability = 'Stable' | 'Unstable'

export type ScarletKey = {
  id: string
  cardId: string
  placement: Placement
  tokens: Tokens;
  stability: Stability
  meta?: Record<string, unknown>
}

/** The code of the side it shows: the back of the card is its Unstable side, always the one up on an enemy. */
export const scarletKeyFace = ({ id, stability }: Pick<ScarletKey, 'id' | 'stability'>) => (stability === 'Unstable' ? `${id}b` : id)

export const scarletKeyDecoder = JsonDecoder.object<ScarletKey>({
  id: JsonDecoder.string(),
  cardId: JsonDecoder.string(),
  placement: placementDecoder,
  tokens: tokensDecoder,
  stability: JsonDecoder.oneOf<Stability>([
    JsonDecoder.literal('Stable'),
    JsonDecoder.literal('Unstable'),
  ], 'Stability'),
  meta: v2Optional(JsonDecoder.succeed()),
}, 'ScarletKey');
