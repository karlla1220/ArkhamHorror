import type { Customization, CustomizationOption } from '@/arkham/types/Customization'

/* A customizable card's taken upgrades, as lines of its translated customization sheet
 * (ArkhamDB `customization_text`, one line per row of the engine's customization map).
 *
 * Which rows count as taken is the engine's own rule, read off what it sends: the card def's
 * required check marks per row (`CardDef.customizations`) against the marks the card holds
 * (Arkham.Customization.getCustomizations_). Row 0 of a "choose a trait / card" card is the
 * engine's ChoicePlaceholder (0 marks): shown once something is chosen. The numbers an upgrade
 * changes (cost, health, uses) are game state shown elsewhere, never worked out here.
 *
 * Returns null when the sheet text and the def don't line up, so the caller can fall back to
 * the printed sheet. */
export function takenUpgradeLines(
  sheet: string | null | undefined,
  defs: readonly (readonly [string, number])[] | undefined,
  marks: readonly Customization[] | null | undefined,
  value: (choice: CustomizationOption) => string,
): string[] | null {
  if (!sheet || !defs?.length) return null
  const lines = sheet.split('\n')
  if (lines.length !== defs.length) return null
  const out: string[] = []
  defs.forEach(([, needed], row) => {
    const [count, choices] = marks?.find(([r]) => r === row)?.[1] ?? [0, []]
    const chosen = choices.map(value).filter(Boolean).join(', ')
    if (needed === 0 ? !chosen : count < needed) return
    const line = lines[row]!.replace(/^\s*□+\s*/, '')
    out.push(!chosen ? line : /_{3,}/.test(line) ? line.replace(/_{3,}/, chosen) : `${line} ${chosen}`)
  })
  return out
}

/* A chosen value in the words of the card text: a trait or card title translated, a skill as its
 * icon token. ChosenIndex picks among options printed on the sheet and has no words of its own.
 * shortcut: ChosenIndex shows nothing; spell out the picked option if a card needs it read. */
export function upgradeChoiceText(
  choice: CustomizationOption,
  traitName: (trait: string) => string,
  cardTitle: (title: string) => string,
): string {
  switch (choice.tag) {
    case 'ChosenTrait':
      return traitName(choice.contents)
    case 'ChosenCard':
      return cardTitle(choice.contents)
    case 'ChosenSkill':
      return `[${choice.contents.replace(/^Skill/, '').toLowerCase()}]`
    case 'ChosenIndex':
      return ''
    default: {
      const never: never = choice
      return never
    }
  }
}
