import { inject, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import { previewAnswers, type PreviewRun } from '@/arkham/api'
import type { InterpretedChoice } from '@/arkham/interpreter'
import { questionChoices as decodedQuestionChoices, type Game } from '@/arkham/types/Game'
import type { Message } from '@/arkham/types/Message'
import { questionDecoder } from '@/arkham/types/Question'

/* "Pick the enemy, then the attack."
 *
 * The engine asks the other way round: a weapon's fight ability is chosen and
 * paid for first, and only then does it ask which enemy (a FightLabel per
 * enemy). So for every fight ability that does not already name its enemy, the
 * server previews the answer on a throwaway copy (POST .../preview) and tells us
 * which enemies its target question would offer. When the player then picks
 * enemy + attack, we answer the ability and, when the target question arrives,
 * answer it with the enemy they already chose. Anything unexpected stops the
 * script and the question is shown as usual. */

export interface AttackMode {
  // Index of the option answered in the question that comes before the target one
  // (Cookie's Custom .32 "base 5" / "+2"), or null when there is none.
  optionIndex: number | null
  label: string | null
  enemyIds: Set<string>
}

export interface AttackPreview {
  choice: InterpretedChoice
  // null: the preview could not tell (amounts to pick first, a reaction, hidden info...)
  modes: AttackMode[] | null
}

export type ScriptStep = { kind: 'option'; index: number } | { kind: 'fightTarget'; enemyId: string }

interface EnemyFirstFight {
  previews: Ref<Map<number, AttackPreview>>
  loading: Ref<boolean>
  ensurePreviews: (choices: InterpretedChoice[]) => Promise<void>
  attack: (choiceIndex: number, steps: ScriptStep[]) => void
}

const key: InjectionKey<EnemyFirstFight> = Symbol('enemyFirstFight')
const MAX_OPTIONS = 4
// Questions the player may answer themselves on the way to the target one (ammo to
// spend, a mode the preview could not see, a reaction) before we stop waiting.
const MAX_QUESTIONS_BEFORE_TARGET = 4

type Json = unknown

function isObject(v: Json): v is Record<string, Json> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

// The choices of a previewed question (raw JSON from the preview endpoint), or null
// when it is not a question.
export function questionChoices(q: Json): Message[] | null {
  const decoded = questionDecoder.decode(q)
  return decoded.isOk() ? decodedQuestionChoices(decoded.value) : null
}

export function fightTargetOf(choice: Json): string | null {
  if (!isObject(choice)) return null
  // The enemy a target question offers: to fight, or (the same flow for evade) to evade.
  const ENEMY_TARGETS = ['FightLabel', 'FightLabelWithSkill', 'EvadeLabel', 'EvadeLabelWithSkill']
  if (typeof choice.tag === 'string' && ENEMY_TARGETS.includes(choice.tag) && typeof choice.enemyId === 'string') {
    return choice.enemyId
  }
  // The same flow for investigating: Local Map asks which location after it is paid for.
  const target = choice.tag === 'TargetLabel' && isObject(choice.target) ? choice.target : null
  if (target?.tag === 'LocationTarget' && typeof target.contents === 'string') return target.contents
  return null
}

function fightTargets(q: Json): Set<string> | null {
  const choices = questionChoices(q)
  if (!choices) return null
  const ids = choices.map(fightTargetOf).filter((id): id is string => id !== null)
  return ids.length > 0 && ids.length === choices.length ? new Set(ids) : null
}

// What an answer leads to: the targets its next question offers, or, when the engine
// asked nothing and started the test at once (Flashlight, a weapon with one enemy in
// reach), that test's target.
export function reachedTargets(run: PreviewRun | undefined): Set<string> | null {
  if (run?.status !== 'ok') return null
  const fromQuestion = fightTargets(run.question)
  if (fromQuestion) return fromQuestion
  const target = isObject(run.skillTest) && isObject(run.skillTest.target) ? run.skillTest.target : null
  const TEST_TARGETS = ['EnemyTarget', 'LocationTarget']
  return target && typeof target.tag === 'string' && TEST_TARGETS.includes(target.tag) && typeof target.contents === 'string'
    ? new Set([target.contents])
    : null
}

function optionLabel(choice: Json): string | null {
  if (!isObject(choice)) return null
  return typeof choice.label === 'string' ? choice.label : null
}

export function provideEnemyFirstFight(
  game: () => Game,
  playerId: () => string,
  choose: (index: number) => void,
): EnemyFirstFight {
  const previews = ref<Map<number, AttackPreview>>(new Map())
  const loading = ref(false)
  /* The steps the script answers are answered unseen (blanked as sent, as a muted pass is):
   * choose() keeps a question on screen for the round-trip, and the 선택 창 drew the mode or
   * enemy question meanwhile for ~0.2 s (a flicker; an engaged enemy is off the map, so even
   * its pick is the 선택 창's). */
  const answerUnseen = inject<((playerId: string, index: number) => void) | null>('answerUnseen', null)
  const answerStep = (index: number) => (answerUnseen ? answerUnseen(playerId(), index) : choose(index))
  let previewedFor = ''

  const answer = (choice: number, first: boolean) => ({
    tag: 'Answer',
    contents: { choice, playerId: playerId(), ...(first ? { questionVersion: game().scenarioSteps } : {}) },
  })

  async function ensurePreviews(choices: InterpretedChoice[]) {
    const g = game()
    const forKey = `${g.id}:${g.scenarioSteps}:${choices.map((c) => c.index).join(',')}`
    if (forKey === previewedFor) return
    previewedFor = forKey
    previews.value = new Map()
    if (choices.length === 0) return
    loading.value = true
    try {
      const first = await previewAnswers(g.id, choices.map((c) => [answer(c.index, true)]))
      // A question that is not the target one yet: try each of its options once more.
      const second: { choice: InterpretedChoice; option: number; label: string | null }[] = []
      const next = new Map<number, AttackPreview>()
      choices.forEach((choice, i) => {
        const run = first[i]
        const targets = reachedTargets(run)
        if (targets) {
          next.set(choice.index, { choice, modes: [{ optionIndex: null, label: null, enemyIds: targets }] })
          return
        }
        const options = run?.status === 'ok' ? questionChoices(run.question) : null
        if (options && options.length <= MAX_OPTIONS) {
          options.forEach((opt, option) => second.push({ choice, option, label: optionLabel(opt) }))
        }
        next.set(choice.index, { choice, modes: null })
      })
      if (second.length > 0) {
        const runs = await previewAnswers(g.id, second.map((s) => [answer(s.choice.index, true), answer(s.option, false)]))
        second.forEach((s, i) => {
          const targets = reachedTargets(runs[i])
          if (!targets) return
          const entry = next.get(s.choice.index)!
          entry.modes = [...(entry.modes ?? []), { optionIndex: s.option, label: s.label, enemyIds: targets }]
        })
      }
      if (previewedFor === forKey) previews.value = next
    } catch {
      // No preview: the picker still offers the attacks, they just ask for the enemy themselves.
    } finally {
      loading.value = false
    }
  }

  let script: ScriptStep[] = []
  let passedQuestions = 0

  function attack(choiceIndex: number, steps: ScriptStep[]) {
    script = steps
    passedQuestions = 0
    choose(choiceIndex)
  }

  watch(
    () => game().question?.[playerId()],
    (q) => {
      if (script.length === 0 || !q) return
      // A test open means the attack is under way: its target and mode are behind it.
      if (game().skillTest) {
        script = []
        return
      }
      const choices: Json[] = decodedQuestionChoices(q)
      const isTargetQuestion = choices.length > 0 && choices.every((c) => fightTargetOf(c) !== null)
      const step = script[0]
      if (step.kind === 'fightTarget') {
        if (!isTargetQuestion) {
          // A question before the enemy one (ammo to spend, a mode...): the player answers
          // it; we keep the enemy they already picked for when the engine asks.
          passedQuestions += 1
          if (passedQuestions > MAX_QUESTIONS_BEFORE_TARGET) script = []
          return
        }
        const index = choices.findIndex((c) => fightTargetOf(c) === step.enemyId)
        script = []
        // The engine does not offer that enemy after all: leave the choice to the player.
        if (index !== -1) answerStep(index)
        return
      }
      if (isTargetQuestion || step.index >= choices.length) {
        // Not the mode question the preview saw: hand it back to the player.
        script = []
        return
      }
      script = script.slice(1)
      answerStep(step.index)
    },
  )

  const store = { previews, loading, ensurePreviews, attack }
  provide(key, store)
  return store
}

export function useEnemyFirstFight(): EnemyFirstFight | null {
  return inject(key, null)
}

export type { PreviewRun }
