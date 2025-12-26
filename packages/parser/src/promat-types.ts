export type PromatSectionType =
  | 'badges'
  | 'contributors'
  | 'install'
  | 'license'
  | 'related-projects'

export type SpecEntry = Readonly<{
  kind: string
  params: Readonly<Record<string, string>>
  line: number
  original: string
}>

export type PromatErrorKind = 'spec-lex' | 'spec-parse'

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

export const PROMAT_SECTION_TYPES: ReadonlyArray<PromatSectionType> = [
  'badges',
  'contributors',
  'install',
  'license',
  'related-projects',
]

export const toSectionType = (value: string): PromatSectionType | undefined =>
  PROMAT_SECTION_TYPES.find(type => type === value)
