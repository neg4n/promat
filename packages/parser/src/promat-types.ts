export type PromatSectionType =
  | 'badges'
  | 'contributors'
  | 'install'
  | 'license'
  | 'related-projects'
  | 'script'

/** Section types whose spec body is source code instead of `kind|key=value` lines. */
export type ScriptSectionType = Extract<PromatSectionType, 'script'>
export type DslSectionType = Exclude<PromatSectionType, ScriptSectionType>

export type SpecEntry = Readonly<{
  kind: string
  params: Readonly<Record<string, string>>
  line: number
  original: string
}>

export type PromatErrorKind = 'spec-lex' | 'spec-parse' | 'spec-script'

export type PromatErrorLocation = Readonly<{
  offset: number
  line?: number
  column?: number
}>

export type PromatError = Readonly<{
  kind: PromatErrorKind
  message: string
  sectionType: PromatSectionType
  sectionId: string
  location?: PromatErrorLocation
  cause?: Error
}>

export type PromatComment =
  | Readonly<{
      kind: 'spec'
      sectionType: PromatSectionType
      sectionId: string
      specText: string
      dynamic: boolean
    }>
  | Readonly<{
      kind: 'begin' | 'end'
      sectionType: PromatSectionType
      sectionId: string
    }>

export const PROMAT_SECTION_TYPES: ReadonlyArray<PromatSectionType> = [
  'badges',
  'contributors',
  'install',
  'license',
  'related-projects',
  'script',
]

export const toSectionType = (value: string): PromatSectionType | undefined =>
  PROMAT_SECTION_TYPES.find(type => type === value)

export const makeSpecKey = (sectionType: PromatSectionType, sectionId: string): string =>
  `${sectionType}:${sectionId}`
