import * as JsonDecoder from 'ts.data.json';
import { Source, sourceDecoder } from '@/arkham/types/Source';
import { Target, targetDecoder } from '@/arkham/types/Target';
import { Cost, costDecoder } from '@/arkham/types/Cost';
import { Action, actionDecoder, Actions, actionsDecoder } from '@/arkham/types/Action';
import { SkillType, skillTypeDecoder } from '@/arkham/types/SkillType';

export type ServitorAbility = {
  tag: "ServitorAbility"
  action: Action
}

export const servitorAbilityDecoder = JsonDecoder.object<ServitorAbility>({
  tag: JsonDecoder.literal("ServitorAbility"),
  action: actionDecoder
}, 'ServitorAbility')

export type FastAbility = {
  tag: "FastAbility"
  cost: Cost
}

export const fastAbilityDecoder = JsonDecoder.object<FastAbility>({
  tag: JsonDecoder.literal("FastAbility'").map(() => "FastAbility"),
  cost: costDecoder
}, 'FastAbility')

export type ReactionAbility = {
  tag: "ReactionAbility"
  cost: Cost
  // window :: WindowMatcher
}

export const reactionAbilityDecoder = JsonDecoder.object<ReactionAbility>({
  tag: JsonDecoder.literal("ReactionAbility"),
  cost: costDecoder
}, 'ReactionAbility')

export type CustomizationReaction = {
  tag: "CustomizationReaction"
  label: string
  cost: Cost
  // window :: WindowMatcher
}

export const customizationReactionDecoder = JsonDecoder.object<CustomizationReaction>({
  tag: JsonDecoder.literal("CustomizationReaction"),
  label: JsonDecoder.string(),
  cost: costDecoder
}, 'CustomizationReaction')

export type ConstantReaction = {
  tag: "ConstantReaction"
  label: string
  cost: Cost
  // window :: WindowMatcher
}

export const constantReactionDecoder = JsonDecoder.object<ConstantReaction>({
  tag: JsonDecoder.literal("ConstantReaction"),
  label: JsonDecoder.string(),
  cost: costDecoder
}, 'ConstantReaction')

export type ActionAbility = {
  tag: "ActionAbility"
  actions: Actions
  skillTypes: AbilitySkills | null
  cost: Cost
}

export const abilitySkillsDecoder: JsonDecoder.Decoder<AbilitySkills> = JsonDecoder.oneOf<AbilitySkills>([
  JsonDecoder.object<{ tag: "AbilitySkill", contents: SkillType }>({
    tag: JsonDecoder.literal("AbilitySkill"),
    contents: skillTypeDecoder
  }, 'AbilitySkill'),
  JsonDecoder.object<{ tag: "AndAbilitySkills", contents: AbilitySkills[] }>({
    tag: JsonDecoder.literal("AndAbilitySkills"),
    contents: JsonDecoder.array(JsonDecoder.lazy<AbilitySkills>(() => abilitySkillsDecoder), 'AbilitySkills[]')
  }, 'AndAbilitySkills'),
  JsonDecoder.object<{ tag: "OrAbilitySkills", contents: AbilitySkills[] }>({
    tag: JsonDecoder.literal("OrAbilitySkills"),
    contents: JsonDecoder.array(JsonDecoder.lazy<AbilitySkills>(() => abilitySkillsDecoder), 'AbilitySkills[]')
  }, 'OrAbilitySkills'),
], 'AbilitySkills')

export const actionAbilityDecoder = JsonDecoder.object<ActionAbility>({
  tag: JsonDecoder.literal("ActionAbility"),
  actions: actionsDecoder,
  skillTypes: JsonDecoder.nullable(JsonDecoder.lazy<AbilitySkills>(() => abilitySkillsDecoder)),
  cost: costDecoder,
}, 'ActionAbility')

export type SilentForcedAbility = {
  tag: "SilentForcedAbility"
}

export const silentForcedAbilityDecoder = JsonDecoder.object<SilentForcedAbility>({
  tag: JsonDecoder.literal("SilentForcedAbility"),
}, 'SilentForcedAbility')

export type ForcedAbility = {
  tag: "ForcedAbility"
}

export const forcedAbilityDecoder = JsonDecoder.object<ForcedAbility>({
  tag: JsonDecoder.literal("ForcedAbility"),
}, 'ForcedAbility')

export type ForcedAbilityWithCost = {
  tag: "ForcedAbilityWithCost"
  cost: Cost
}

export const forcedAbilityWithCostDecoder = JsonDecoder.object<ForcedAbilityWithCost>({
  tag: JsonDecoder.literal("ForcedAbilityWithCost"),
  cost: costDecoder
}, 'ForcedAbilityWithCost')

export type AbilityEffect = {
  tag: "AbilityEffect"
  cost: Cost
}

export const abilityEffectDecoder = JsonDecoder.object<AbilityEffect>({
  tag: JsonDecoder.literal("AbilityEffect"),
  cost: costDecoder
}, 'AbilityEffect')

export type DelayedAbility = {
  tag: "DelayedAbility"
  abilityType: AbilityType
}

export const delayedAbilityDecoder = JsonDecoder.object<DelayedAbility>({
  tag: JsonDecoder.literal("DelayedAbility"),
  abilityType: JsonDecoder.lazy<AbilityType>(() => abilityTypeDecoder)
}, 'DelayedAbility')

export type Objective = {
  tag: "Objective"
  abilityType: AbilityType
}

export const objectiveDecoder = JsonDecoder.object<Objective>({
  tag: JsonDecoder.literal("Objective"),
  abilityType: JsonDecoder.lazy<AbilityType>(() => abilityTypeDecoder)
}, 'Objective')

export type Haunted = {
  tag: "Haunted"
}

export const hauntedDecoder = JsonDecoder.object<Haunted>({
  tag: JsonDecoder.literal("Haunted"),
}, 'Haunted')

// Haunted for a keyword the core game does not know; `keyword` is an i18n key.
export type CustomKeywordAbility = {
  tag: "CustomKeywordAbility"
  keyword: string
}

export const customKeywordAbilityDecoder = JsonDecoder.object<CustomKeywordAbility>({
  tag: JsonDecoder.literal("CustomKeywordAbility"),
  keyword: JsonDecoder.string(),
}, 'CustomKeywordAbility')


// A Before the Black Throne location's Cosmos keyword, and a scripted constant ability: tag only.
export type Cosmos = { tag: "Cosmos" }
export const cosmosDecoder = JsonDecoder.object<Cosmos>({ tag: JsonDecoder.literal("Cosmos") }, 'Cosmos')
export type ConstantAbility = { tag: "ConstantAbility" }
export const constantAbilityDecoder = JsonDecoder.object<ConstantAbility>({ tag: JsonDecoder.literal("ConstantAbility") }, 'ConstantAbility')

export type AbilityType = ServitorAbility | FastAbility | ReactionAbility | CustomizationReaction | ConstantReaction | ActionAbility | SilentForcedAbility | ForcedAbility | ForcedAbilityWithCost | AbilityEffect | Objective | Haunted | CustomKeywordAbility | DelayedAbility | Cosmos | ConstantAbility

export type ForcedWhen = {
  tag: "ForcedWhen"
  abilityType: AbilityType
}

export const forcedWhenDecoder = JsonDecoder.object<ForcedWhen>({
  tag: JsonDecoder.literal("ForcedWhen"),
  abilityType: JsonDecoder.lazy(() => abilityTypeDecoder)
}, 'Haunted')


export const abilityTypeDecoder: JsonDecoder.Decoder<AbilityType> = JsonDecoder.oneOf<AbilityType>([
  servitorAbilityDecoder,
  fastAbilityDecoder,
  reactionAbilityDecoder,
  customizationReactionDecoder,
  constantReactionDecoder,
  actionAbilityDecoder,
  silentForcedAbilityDecoder,
  forcedAbilityDecoder,
  forcedAbilityWithCostDecoder,
  abilityEffectDecoder,
  objectiveDecoder,
  delayedAbilityDecoder,
  hauntedDecoder,
  customKeywordAbilityDecoder,
  cosmosDecoder,
  constantAbilityDecoder,
  forcedWhenDecoder.map((fw: ForcedWhen) => fw.abilityType)
], 'AbilityType')

export type DisplayAs = 'DisplayAsAction' | 'DisplayAsCard'

export type AbilitySkills =
  | { tag: "AbilitySkill", contents: SkillType }
  | { tag: "AndAbilitySkills", contents: AbilitySkills[] }
  | { tag: "OrAbilitySkills", contents: AbilitySkills[] }

/* How often an ability may be used ("Limit 3 per test"). `per` is the engine's
 * AbilityLimitType tag (PerTest, PerRound, PerTurn...). */
export type AbilityLimit = { scope: string; per: string; count: number }

const abilityLimitDecoder: JsonDecoder.Decoder<AbilityLimit | null> = JsonDecoder.succeed().map((raw) => {
  const v = raw as { tag?: string; contents?: unknown } | null
  if (!v || v.tag === 'NoLimit' || !Array.isArray(v.contents)) return null
  const parts = v.contents as unknown[]
  const count = parts[parts.length - 1]
  const per = parts[parts.length - 2] as { tag?: string } | string | undefined
  const perTag = typeof per === 'string' ? per : per?.tag
  return typeof count === 'number' && perTag ? { scope: v.tag ?? '', per: perTag, count } : null
})

export type Ability = {
  limit: AbilityLimit | null
  type: AbilityType
  source: Source
  cardCode: string | null
  tooltip: string | null
  displayAs: DisplayAs | null
  index: number
  target: Target | null
  basic: boolean
}

const displayAsDecoder = JsonDecoder.oneOf<DisplayAs>([
  JsonDecoder.literal('DisplayAsAction'),
  JsonDecoder.literal('DisplayAsCard')
], 'DisplayAs')

export const abilityDecoder = JsonDecoder.object<Ability>(
  {
    type: abilityTypeDecoder,
    source: sourceDecoder,
    cardCode: JsonDecoder.optional(JsonDecoder.string()).map((v) => v ?? null),
    tooltip: JsonDecoder.nullable(JsonDecoder.string()),
    displayAs: JsonDecoder.nullable(displayAsDecoder),
    index: JsonDecoder.number(),
    target: JsonDecoder.nullable(targetDecoder),
    basic: JsonDecoder.optional(JsonDecoder.boolean()).map((v) => v ?? false),
    limit: JsonDecoder.failover(null, abilityLimitDecoder),
  }, 'Ability')

export type AbilityRef = {
  source: Source
  index: number
}

export const abilityRefDecoder = JsonDecoder.object<AbilityRef>(
  {
    source: sourceDecoder,
    index: JsonDecoder.number()
  }, 'AbilityRef')
