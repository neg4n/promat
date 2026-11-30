type PromatSectionType = 'badges' | 'contributors' | 'install' | 'license' | 'related-projects';
type SpecEntry = Readonly<{
    kind: string;
    params: Readonly<Record<string, string>>;
    line: number;
    original: string;
}>;
type PromatErrorKind = 'spec-lex' | 'spec-parse';
type PromatErrorLocation = Readonly<{
    offset: number;
    line?: number;
    column?: number;
}>;
type PromatError = Readonly<{
    kind: PromatErrorKind;
    message: string;
    sectionType: PromatSectionType;
    sectionId: string;
    location?: PromatErrorLocation;
    cause?: Error;
}>;

type ParsedSpecBlock = Readonly<{
    entries: ReadonlyArray<SpecEntry>;
    errors: ReadonlyArray<PromatError>;
}>;
declare const parseSpecBlock: (specText: string, sectionType: PromatSectionType, sectionId: string) => ParsedSpecBlock;

type ParsedSpec = ReturnType<typeof parseSpecBlock>;
type PromatSectionSpec = Readonly<{
    sectionType: PromatSectionType;
    sectionId: string;
    specText: string;
    dynamic: boolean;
    entries: ParsedSpec['entries'];
    errors: ParsedSpec['errors'];
}>;

declare const DEFAULT_LICENSE_FILES: string;
declare const bumpCopyrightYears: (text: string, year: number) => string;

type RenderEnvironment = Readonly<{
    repository?: string;
    year: number;
}>;
declare const renderContributorsMarkdown: (spec: PromatSectionSpec, environment: RenderEnvironment) => string;
declare const formatYearRange: (since: number | undefined, year: number) => string;
declare const renderLicenseMarkdown: (spec: PromatSectionSpec, environment: RenderEnvironment) => string;

type SectionInfo = Readonly<{
    key: string;
    sectionType: PromatSectionType;
    sectionId: string;
    dynamic: boolean;
    specText: string;
    content: string;
}>;
type SectionManifest = Readonly<{
    dynamic: boolean;
    specHash: string;
    contentHash: string;
}>;
type SectionRecord = Readonly<{
    specHash: string;
    contentHashes: ReadonlyArray<string>;
}>;
type FileManifest = Readonly<{
    sections: Readonly<Record<string, SectionRecord>>;
}>;
type Manifest = Readonly<{
    version: number;
    generatedAt: string;
    files: Readonly<Record<string, FileManifest>>;
}>;
type FileEvaluation = Readonly<{
    currentSections: ReadonlyArray<SectionInfo>;
    currentManifest: Readonly<Record<string, SectionManifest>>;
    generatedSections: ReadonlyArray<SectionInfo>;
    generatedManifest: Readonly<Record<string, SectionManifest>>;
    dynamicChanged: boolean;
    hasChanges: boolean;
    driftMessage: string | undefined;
    record: Readonly<Record<string, SectionRecord>>;
}>;
declare const hashContent: (value: string) => string;
declare const renderBadgesMarkdown: (spec: PromatSectionSpec, reportMessage?: (message: string) => void) => string;
declare const parsePromatSections: (markdown: string) => ReadonlyArray<SectionInfo>;
declare const buildSectionManifest: (sections: ReadonlyArray<SectionInfo>) => Readonly<Record<string, SectionManifest>>;
declare const evaluatePromatFile: (args: {
    original: string;
    generated: string;
    cachedSections: Readonly<Record<string, SectionRecord>> | undefined;
}) => FileEvaluation;
type GenerateOptions = Readonly<{
    onMessage?: (message: string) => void;
    year?: number;
    repository?: string;
}>;
declare const generateMarkdown: (input: string, options?: GenerateOptions) => Promise<string>;
declare const run: () => Promise<void>;

export { DEFAULT_LICENSE_FILES, buildSectionManifest, bumpCopyrightYears, evaluatePromatFile, formatYearRange, generateMarkdown, hashContent, parsePromatSections, renderBadgesMarkdown, renderContributorsMarkdown, renderLicenseMarkdown, run };
export type { FileEvaluation, FileManifest, GenerateOptions, Manifest, RenderEnvironment, SectionInfo, SectionManifest, SectionRecord };
