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
declare const generateMarkdown: (input: string, onMessage?: (message: string) => void) => Promise<string>;
declare const run: () => Promise<void>;

export { buildSectionManifest, evaluatePromatFile, generateMarkdown, hashContent, parsePromatSections, renderBadgesMarkdown, run };
export type { FileEvaluation, FileManifest, Manifest, SectionInfo, SectionManifest, SectionRecord };
